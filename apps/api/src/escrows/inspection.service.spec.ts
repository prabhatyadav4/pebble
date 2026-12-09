import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import argon2 from 'argon2';
import sharp from 'sharp';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import { InspectionService } from './inspection.service';

function createHarness(
  overrides: {
    buyerId?: string;
    sellerId?: string;
    expiresAt?: Date;
    proofs?: Array<{ id: string; objectKey: string; contentType: string }>;
  } = {},
) {
  const inspection = {
    id: 'inspection-1',
    escrowId: 'escrow-1',
    buyerId: overrides.buyerId ?? 'buyer',
    expiresAt: overrides.expiresAt ?? new Date(Date.now() + 60_000),
    linkTokenHash: null,
    linkUsedAt: null,
    verificationCodeHash: null as string | null,
    codeFailedAttempts: 0,
    codeLockedUntil: null,
    createdAt: new Date(),
    escrow: {
      buyerId: overrides.buyerId ?? 'buyer',
      sellerId: overrides.sellerId ?? 'seller',
      status: 'DELIVERED',
    },
    proofs: overrides.proofs ?? [],
  };
  const transaction = {
    $queryRaw: jest.fn(async () => [{ id: inspection.id }]),
    escrow: {
      findUniqueOrThrow: jest.fn(async () => inspection.escrow),
    },
    escrowInspection: {
      findUniqueOrThrow: jest.fn(async () => inspection),
      update: jest.fn(
        async ({ data }: { data: Partial<typeof inspection> }) => {
          Object.assign(inspection, data);
          return inspection;
        },
      ),
    },
  };
  const prismaMock = {
    escrowInspection: {
      findUnique: jest.fn(async () => inspection),
      update: jest.fn(
        async ({ data }: { data: Partial<typeof inspection> }) => {
          Object.assign(inspection, data);
          return inspection;
        },
      ),
    },
    $transaction: jest.fn(
      async <T>(operation: (tx: typeof transaction) => Promise<T>) =>
        operation(transaction),
    ),
  };
  const configMock = {
    getOrThrow: (name: string) =>
      ({
        MINIO_ENDPOINT: 'http://localhost:9000',
        MINIO_BUCKET: 'pebble-private',
        MINIO_ACCESS_KEY: 'pebble',
        MINIO_SECRET_KEY: 'pebble_dev_password',
        PUBLIC_APP_URL: 'https://pebble.example',
      })[name],
  };
  const service = new InspectionService(
    prismaMock as unknown as PrismaService,
    configMock as unknown as ConfigService,
  );
  return { inspection, prismaMock, service };
}

describe('InspectionService access and uploads', () => {
  it('does not disclose an inspection link to a non-buyer', async () => {
    const { service } = createHarness();

    await expect(
      service.createAccessLink('other-user', 'escrow-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects expired inspection links', async () => {
    const { service } = createHarness({
      expiresAt: new Date(Date.now() - 1_000),
    });

    await expect(
      service.createAccessLink('buyer', 'escrow-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('hashes an issued link and permits it only once', async () => {
    const { inspection, service } = createHarness();
    const url = await service.createAccessLink('buyer', 'escrow-1');
    const token = new URL(url).searchParams.get('token');

    expect(token).toBeTruthy();
    expect(inspection.linkTokenHash).not.toBe(token);
    await service.getInspection('buyer', 'escrow-1', token ?? undefined);
    expect(inspection.linkUsedAt).toBeInstanceOf(Date);
    await expect(
      service.getInspection('buyer', 'escrow-1', token ?? undefined),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('reports unavailable storage when an inspection proof cannot be accessed', async () => {
    const { service } = createHarness({
      proofs: [
        {
          id: 'proof-1',
          objectKey: 'inspection-1/proof.jpg',
          contentType: 'image/jpeg',
        },
      ],
    });
    const storage = service as unknown as { s3: { send: jest.Mock } };
    storage.s3.send = jest.fn().mockRejectedValue(new Error('MinIO offline'));

    await expect(
      service.getInspection('seller', 'escrow-1'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects oversized uploads before storage', async () => {
    const { service } = createHarness();

    await expect(
      service.uploadProof('seller', 'escrow-1', {
        buffer: Buffer.from('ignored'),
        size: 5 * 1024 * 1024 + 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a disguised non-image upload', async () => {
    const { service } = createHarness();

    await expect(
      service.uploadProof('seller', 'escrow-1', {
        buffer: Buffer.from('not an image'),
        size: 12,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('strips image metadata while normalizing proof uploads', async () => {
    const { service } = createHarness();
    const input = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: 'white',
      },
    })
      .jpeg()
      .withMetadata()
      .toBuffer();
    const inspector = service as unknown as {
      normalizeImage: (
        buffer: Buffer,
      ) => Promise<{ buffer: Buffer; contentType: string; extension: string }>;
    };

    const normalized = await inspector.normalizeImage(input);

    expect(normalized.contentType).toBe('image/jpeg');
    expect((await sharp(normalized.buffer).metadata()).exif).toBeUndefined();
  });

  it('does not let another user upload proof', async () => {
    const { service } = createHarness();

    await expect(
      service.uploadProof('other-user', 'escrow-1', {
        buffer: Buffer.from('not an image'),
        size: 12,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('locks offline code verification after five failures', async () => {
    const { inspection, service } = createHarness();
    inspection.verificationCodeHash = await argon2.hash('VALIDCODE');

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(
        service.verifyCode('buyer', 'escrow-1', 'WRONGCODE'),
      ).rejects.toMatchObject({ status: 401 });
    }
    await expect(
      service.verifyCode('buyer', 'escrow-1', 'WRONGCODE'),
    ).rejects.toMatchObject({ status: 429 });
    expect(inspection.codeFailedAttempts).toBe(5);
  });
});
