import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Prisma } from '@prisma/client';
import argon2 from 'argon2';
import { randomBytes, randomUUID } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import { PrismaService } from '../prisma/prisma.service';

const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PROOFS = 5;

export type InspectionUpload = {
  buffer: Buffer;
  size: number;
};

type InspectionRecord = Prisma.EscrowInspectionGetPayload<{
  include: {
    escrow: { select: { buyerId: true; sellerId: true; status: true } };
    proofs: true;
  };
}>;

@Injectable()
export class InspectionService implements OnModuleDestroy {
  private readonly bucket: string;
  private readonly publicAppUrl: string;
  private readonly s3: S3Client;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const endpoint = new URL(config.getOrThrow<string>('MINIO_ENDPOINT'));
    this.bucket = config.getOrThrow<string>('MINIO_BUCKET');
    this.publicAppUrl = config.getOrThrow<string>('PUBLIC_APP_URL');
    this.s3 = new S3Client({
      endpoint: endpoint.origin,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('MINIO_ACCESS_KEY'),
        secretAccessKey: config.getOrThrow<string>('MINIO_SECRET_KEY'),
      },
    });
  }

  private async ensureBucket(): Promise<void> {
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (
        error instanceof S3ServiceException &&
        error.$metadata.httpStatusCode === 404
      ) {
        try {
          await this.s3.send(new CreateBucketCommand({ Bucket: this.bucket }));
        } catch (createError) {
          if (!(
            createError instanceof S3ServiceException &&
            createError.name === 'BucketAlreadyOwnedByYou'
          )) {
            throw new ServiceUnavailableException(
              'Inspection storage is unavailable.',
            );
          }
        }
        return;
      }
      throw new ServiceUnavailableException(
        'Inspection storage is unavailable.',
      );
    }
  }

  onModuleDestroy(): void {
    this.s3.destroy();
  }

  async createAccessLink(userId: string, escrowId: string): Promise<string> {
    const inspection = await this.getInspectionRecord(escrowId);
    if (inspection.buyerId !== userId) {
      throw new NotFoundException('Inspection not found.');
    }
    if (inspection.escrow.status !== 'DELIVERED') {
      throw new ConflictException('This inspection is no longer active.');
    }
    if (inspection.expiresAt <= new Date()) {
      throw new ConflictException('This inspection link has expired.');
    }
    const token = randomBytes(32).toString('base64url');
    await this.prisma.escrowInspection.update({
      where: { id: inspection.id },
      data: {
        linkTokenHash: await argon2.hash(token, ARGON_OPTIONS),
        linkUsedAt: null,
      },
    });
    return `${this.publicAppUrl}/inspection/${encodeURIComponent(escrowId)}?token=${encodeURIComponent(token)}`;
  }

  async requireBuyer(userId: string, escrowId: string): Promise<void> {
    const inspection = await this.getInspectionRecord(escrowId);
    if (inspection.buyerId !== userId) {
      throw new NotFoundException('Inspection not found.');
    }
  }

  async getInspection(
    userId: string,
    escrowId: string,
    token?: string,
  ): Promise<{
    inspectionId: string;
    expiresAt: string;
    proofs: Array<{ id: string; url: string; contentType: string }>;
  }> {
    const inspection = await this.getInspectionRecord(escrowId);
    this.assertParticipant(userId, inspection);
    if (inspection.expiresAt <= new Date()) {
      throw new ConflictException('This inspection has expired.');
    }
    if (inspection.proofs.length > 0) {
      await this.ensureBucket();
    }
    if (userId === inspection.buyerId && token) {
      const consumed = await this.prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "EscrowInspection" WHERE "id" = ${inspection.id} FOR UPDATE`,
        );
        const current = await transaction.escrowInspection.findUniqueOrThrow({
          where: { id: inspection.id },
        });
        if (
          current.linkUsedAt ||
          !current.linkTokenHash ||
          current.expiresAt <= new Date() ||
          !(await argon2.verify(current.linkTokenHash, token))
        ) {
          return false;
        }
        await transaction.escrowInspection.update({
          where: { id: inspection.id },
          data: { linkUsedAt: new Date() },
        });
        return true;
      });
      if (!consumed) {
        throw new UnauthorizedException('A valid inspection link is required.');
      }
    } else if (userId === inspection.buyerId && !inspection.linkUsedAt) {
      throw new UnauthorizedException('A valid inspection link is required.');
    }

    const proofs = await Promise.all(
      inspection.proofs.map(async (proof) => {
        await this.prisma.inspectionView.create({
          data: {
            inspectionId: inspection.id,
            proofId: proof.id,
            userId,
          },
        });
        const url = await getSignedUrl(
          this.s3,
          new GetObjectCommand({
            Bucket: this.bucket,
            Key: proof.objectKey,
          }),
          { expiresIn: 120 },
        );
        return { id: proof.id, url, contentType: proof.contentType };
      }),
    );
    return {
      inspectionId: inspection.id,
      expiresAt: inspection.expiresAt.toISOString(),
      proofs,
    };
  }

  async uploadProof(
    sellerId: string,
    escrowId: string,
    file: InspectionUpload,
  ): Promise<{ id: string; contentType: string }> {
    if (!file || file.size < 1 || file.size > MAX_FILE_BYTES) {
      throw new BadRequestException('Choose an image up to 5 MB.');
    }
    const inspection = await this.getInspectionRecord(escrowId);
    if (inspection.escrow.sellerId !== sellerId) {
      throw new NotFoundException('Inspection not found.');
    }
    if (
      inspection.escrow.status !== 'DELIVERED' ||
      inspection.expiresAt <= new Date()
    ) {
      throw new ConflictException('This inspection is not accepting evidence.');
    }
    const image = await this.normalizeImage(file.buffer);
    await this.ensureBucket();
    const objectKey = `${inspection.id}/${randomUUID()}.${image.extension}`;
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
          Body: image.buffer,
          ContentType: image.contentType,
        }),
      );
    } catch {
      throw new ServiceUnavailableException(
        'Inspection storage is unavailable.',
      );
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "Escrow" WHERE "id" = ${escrowId} FOR UPDATE`,
        );
        await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "EscrowInspection" WHERE "id" = ${inspection.id} FOR UPDATE`,
        );
        const currentEscrow = await transaction.escrow.findUniqueOrThrow({
          where: { id: escrowId },
          select: { status: true },
        });
        if (
          currentEscrow.status !== 'DELIVERED' ||
          inspection.expiresAt <= new Date()
        ) {
          throw new ConflictException(
            'This inspection is not accepting evidence.',
          );
        }
        const existingCount = await transaction.inspectionProof.count({
          where: { inspectionId: inspection.id },
        });
        if (existingCount >= MAX_PROOFS) {
          throw new ConflictException(
            'An inspection can have at most 5 images.',
          );
        }
        const proof = await transaction.inspectionProof.create({
          data: {
            inspectionId: inspection.id,
            uploadedById: sellerId,
            objectKey,
            contentType: image.contentType,
          },
        });
        return { id: proof.id, contentType: proof.contentType };
      });
    } catch (error) {
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      throw error;
    }
  }

  async setVerificationCode(
    sellerId: string,
    escrowId: string,
    code: string,
  ): Promise<{ success: true }> {
    const inspection = await this.getInspectionRecord(escrowId);
    if (inspection.escrow.sellerId !== sellerId) {
      throw new NotFoundException('Inspection not found.');
    }
    if (inspection.escrow.status !== 'DELIVERED') {
      throw new ConflictException('Mark the escrow delivered first.');
    }
    await this.prisma.escrowInspection.update({
      where: { id: inspection.id },
      data: { verificationCodeHash: await argon2.hash(code, ARGON_OPTIONS) },
    });
    return { success: true };
  }

  async verifyCode(
    buyerId: string,
    escrowId: string,
    code: string,
  ): Promise<{ verified: true }> {
    const inspection = await this.getInspectionRecord(escrowId);
    if (inspection.buyerId !== buyerId) {
      throw new NotFoundException('Inspection not found.');
    }
    if (inspection.escrow.status !== 'DELIVERED') {
      throw new ConflictException('This inspection is no longer active.');
    }
    if (inspection.expiresAt <= new Date()) {
      throw new ConflictException('This inspection has expired.');
    }
    const result = await this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "EscrowInspection" WHERE "id" = ${inspection.id} FOR UPDATE`,
      );
      const current = await transaction.escrowInspection.findUniqueOrThrow({
        where: { id: inspection.id },
      });
      if (current.codeLockedUntil && current.codeLockedUntil > new Date()) {
        return 'locked' as const;
      }
      if (
        !current.verificationCodeHash ||
        !(await argon2.verify(current.verificationCodeHash, code))
      ) {
        const failedBefore = current.codeLockedUntil
          ? 0
          : current.codeFailedAttempts;
        const failedAttempts = failedBefore + 1;
        await transaction.escrowInspection.update({
          where: { id: inspection.id },
          data: {
            codeFailedAttempts: failedAttempts,
            codeLockedUntil:
              failedAttempts >= 5 ? new Date(Date.now() + 15 * 60_000) : null,
          },
        });
        return failedAttempts >= 5 ? ('locked' as const) : ('invalid' as const);
      }
      await transaction.escrowInspection.update({
        where: { id: inspection.id },
        data: { codeFailedAttempts: 0, codeLockedUntil: null },
      });
      return 'verified' as const;
    });
    if (result === 'locked') {
      throw new HttpException(
        'Inspection code verification is locked for 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (result === 'invalid') {
      throw new UnauthorizedException('The inspection code is incorrect.');
    }
    return { verified: true };
  }

  private async getInspectionRecord(
    escrowId: string,
  ): Promise<InspectionRecord> {
    const inspection = await this.prisma.escrowInspection.findUnique({
      where: { escrowId },
      include: {
        escrow: {
          select: { buyerId: true, sellerId: true, status: true },
        },
        proofs: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }
    return inspection;
  }

  private assertParticipant(
    userId: string,
    inspection: InspectionRecord,
  ): void {
    if (
      userId !== inspection.buyerId &&
      userId !== inspection.escrow.sellerId
    ) {
      throw new NotFoundException('Inspection not found.');
    }
  }

  private async normalizeImage(
    buffer: Buffer,
  ): Promise<{ buffer: Buffer; contentType: string; extension: string }> {
    let metadata: Metadata;
    try {
      metadata = await sharp(buffer, {
        limitInputPixels: 40_000_000,
      }).metadata();
    } catch {
      throw new BadRequestException(
        'The uploaded file is not a supported image.',
      );
    }
    if (
      metadata.format !== 'jpeg' &&
      metadata.format !== 'png' &&
      metadata.format !== 'webp'
    ) {
      throw new BadRequestException(
        'Only JPEG, PNG, or WebP images are allowed.',
      );
    }
    const contentType = `image/${metadata.format === 'jpeg' ? 'jpeg' : metadata.format}`;
    let normalized: Buffer;
    try {
      normalized = await sharp(buffer, {
        limitInputPixels: 40_000_000,
      })
        .rotate()
        .toFormat(metadata.format)
        .toBuffer();
    } catch {
      throw new BadRequestException('The uploaded image could not be decoded.');
    }
    return {
      buffer: normalized,
      contentType,
      extension: metadata.format,
    };
  }
}
