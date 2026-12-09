import { EscrowMode, EscrowStatus } from '@prisma/client';
import argon2 from 'argon2';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuthService } from '../auth/auth.service';
import type { LedgerService } from '../ledger/ledger.service';
import type { UsersService } from '../users/users.service';
import type { EscrowQueueService } from './escrow-queue.service';
import type { ParsedLedgerPosting } from '../ledger/ledger-posting.schema';
import { createEscrowInputSchema } from '@pebble/shared';
import { EscrowsService } from './escrows.service';

const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

type TestEscrow = {
  id: string;
  mode: EscrowMode;
  status: EscrowStatus;
  buyerId: string;
  sellerId: string;
  amount: bigint;
  feeAmount: bigint;
  scheduledAt: Date | null;
  deliveryDeadline: Date | null;
  cancellationCutoffAt: Date | null;
  deliveredAt: Date | null;
  inspectionEndsAt: Date | null;
  terms: string;
  idempotencyKey: string;
  reserveTransactionId: string | null;
  finalTransactionId: string | null;
  resolution: null;
  buyerPercent: null;
  resolutionReason: null;
  createdAt: Date;
  updatedAt: Date;
  buyer: {
    id: string;
    publicId: string;
    username: string;
    displayName: string;
    avatar: null;
    status: 'ACTIVE';
  };
  seller: {
    id: string;
    publicId: string;
    username: string;
    displayName: string;
    avatar: null;
    status: 'ACTIVE';
  };
  events: Array<{
    id: string;
    actorId: string | null;
    actor: { id: string; displayName: string } | null;
    fromStatus: EscrowStatus | null;
    toStatus: EscrowStatus;
    reason: string;
    idempotencyKey: string | null;
    createdAt: Date;
  }>;
};

function createHarness(
  initial: Partial<TestEscrow>,
  dueEscrowIds: string[] = [],
) {
  let escrow: TestEscrow = {
    id: 'escrow-1',
    mode: EscrowMode.SCHEDULED,
    status: EscrowStatus.RESERVED,
    buyerId: 'buyer',
    sellerId: 'seller',
    amount: 100n,
    feeAmount: 1n,
    scheduledAt: new Date(Date.now() - 60_000),
    deliveryDeadline: null,
    cancellationCutoffAt: null,
    deliveredAt: null,
    inspectionEndsAt: null,
    terms: 'Test terms',
    idempotencyKey: 'escrow-create:buyer:key',
    reserveTransactionId: 'reserve-transaction',
    finalTransactionId: null,
    resolution: null,
    buyerPercent: null,
    resolutionReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    buyer: {
      id: 'buyer',
      publicId: 'buyer-public-id',
      username: 'buyer',
      displayName: 'Buyer',
      avatar: null,
      status: 'ACTIVE',
    },
    seller: {
      id: 'seller',
      publicId: 'seller-public-id',
      username: 'seller',
      displayName: 'Seller',
      avatar: null,
      status: 'ACTIVE',
    },
    events: [],
    ...initial,
  };
  let nextTransactionId = 0;
  const postings: ParsedLedgerPosting[] = [];

  const transaction = {
    $queryRaw: jest.fn(async () => [{ id: escrow.id }]),
    handoverCredential: {
      findUnique: jest.fn(async () => handoverCredential),
      create: jest.fn(async ({ data }: { data: typeof handoverCredential }) => {
        Object.assign(handoverCredential, data);
        return handoverCredential;
      }),
      update: jest.fn(
        async ({ data }: { data: Partial<typeof handoverCredential> }) => {
          Object.assign(handoverCredential, data);
          return handoverCredential;
        },
      ),
    },
    escrow: {
      findUnique: jest.fn(async () => ({ ...escrow })),
      findUniqueOrThrow: jest.fn(async () => ({ ...escrow })),
      update: jest.fn(async ({ data }: { data: Partial<TestEscrow> }) => {
        escrow = { ...escrow, ...data, updatedAt: new Date() };
        return { ...escrow };
      }),
      findMany: jest.fn(async () => []),
    },
    escrowEvent: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(
        async ({
          data,
        }: {
          data: Omit<
            TestEscrow['events'][number],
            'id' | 'actor' | 'createdAt'
          >;
        }) => {
          escrow.events.push({
            ...data,
            id: `event-${escrow.events.length + 1}`,
            actor: data.actorId
              ? { id: data.actorId, displayName: 'Actor' }
              : null,
            createdAt: new Date(),
          });
          return escrow.events[escrow.events.length - 1];
        },
      ),
    },
    escrowInspection: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'inspection-1',
        ...data,
      })),
    },
    notification: { create: jest.fn().mockResolvedValue(undefined) },
    wallet: {
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: { userId?: string; systemAccount?: string };
        }) => ({
          id: where.systemAccount
            ? `system-${where.systemAccount}`
            : `wallet-${where.userId}`,
        }),
      ),
    },
  };
  const handoverCredential = {
    escrowId: 'escrow-1',
    tokenHash: '',
    pinHash: '',
    expiresAt: new Date(Date.now() + 60 * 60_000),
    usedAt: null as Date | null,
    failedAttempts: 0,
    lockedUntil: null as Date | null,
    createdAt: new Date(),
  };
  const prismaMock = {
    $transaction: jest.fn(
      async <T>(operation: (tx: typeof transaction) => Promise<T>) =>
        operation(transaction),
    ),
    escrow: {
      findMany: jest.fn(async () => dueEscrowIds.map((id) => ({ id }))),
    },
  };
  const ledgerMock = {
    postInTransaction: jest.fn(
      async (_transaction: unknown, posting: ParsedLedgerPosting) => {
        postings.push(posting);
        nextTransactionId += 1;
        return { id: `final-transaction-${nextTransactionId}` };
      },
    ),
  };
  const configMock = {
    get: jest.fn((_key: string, fallback: number) => fallback),
  };
  const escrowQueueMock = {
    scheduleEscrow: jest.fn().mockResolvedValue(undefined),
  };
  const service = new EscrowsService(
    prismaMock as unknown as PrismaService,
    {} as AuthService,
    ledgerMock as unknown as LedgerService,
    {} as UsersService,
    escrowQueueMock as unknown as EscrowQueueService,
    configMock as unknown as ConfigService,
  );

  return {
    current: () => escrow,
    handoverCredential,
    ledgerMock,
    postings,
    prismaMock,
    service,
    transaction,
    escrowQueueMock,
  };
}

describe('EscrowsService timer processing', () => {
  it('auto-releases a due scheduled escrow once', async () => {
    const harness = createHarness({
      mode: EscrowMode.SCHEDULED,
      status: EscrowStatus.RESERVED,
      scheduledAt: new Date(Date.now() - 1_000),
    });

    await harness.service.processDueEscrow('escrow-1');
    await harness.service.processDueEscrow('escrow-1');

    expect(harness.current().status).toBe(EscrowStatus.RELEASED);
    expect(harness.current().finalTransactionId).toBe('final-transaction-1');
    expect(harness.ledgerMock.postInTransaction).toHaveBeenCalledTimes(1);
    expect(harness.postings[0]).toMatchObject({
      type: 'ESCROW_RELEASE',
      idempotencyKey: 'escrow:release:escrow-1',
    });
    expect(harness.current().events).toHaveLength(1);
  });

  it('auto-refunds a missed delivery deadline once', async () => {
    const harness = createHarness({
      mode: EscrowMode.HANDOVER,
      status: EscrowStatus.RESERVED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() - 1_000),
    });

    await harness.service.processDueEscrow('escrow-1');
    await harness.service.processDueEscrow('escrow-1');

    expect(harness.current().status).toBe(EscrowStatus.REFUNDED);
    expect(harness.ledgerMock.postInTransaction).toHaveBeenCalledTimes(1);
    expect(harness.postings[0]).toMatchObject({
      type: 'ESCROW_REFUND',
      idempotencyKey: 'escrow:refund:escrow-1',
    });
    expect(harness.current().events).toHaveLength(1);
  });

  it('auto-releases an inspection escrow when its window ends', async () => {
    const harness = createHarness({
      mode: EscrowMode.INSPECTION,
      status: EscrowStatus.DELIVERED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() + 60_000),
      deliveredAt: new Date(Date.now() - 60_000),
      inspectionEndsAt: new Date(Date.now() - 1_000),
    });

    await harness.service.processDueEscrow('escrow-1');
    await harness.service.processDueEscrow('escrow-1');

    expect(harness.current().status).toBe(EscrowStatus.RELEASED);
    expect(harness.ledgerMock.postInTransaction).toHaveBeenCalledTimes(1);
    expect(harness.current().events).toHaveLength(1);
  });

  it('does nothing when the timer fires before the deadline', async () => {
    const harness = createHarness({
      mode: EscrowMode.SCHEDULED,
      status: EscrowStatus.RESERVED,
      scheduledAt: new Date(Date.now() + 60_000),
    });

    await harness.service.processDueEscrow('escrow-1');

    expect(harness.current().status).toBe(EscrowStatus.RESERVED);
    expect(harness.ledgerMock.postInTransaction).not.toHaveBeenCalled();
    expect(harness.current().events).toHaveLength(0);
  });

  it('sweeps and processes due escrows missed by their delayed job', async () => {
    const harness = createHarness(
      {
        mode: EscrowMode.HANDOVER,
        status: EscrowStatus.RESERVED,
        scheduledAt: null,
        deliveryDeadline: new Date(Date.now() - 1_000),
      },
      ['escrow-1'],
    );

    await harness.service.sweepDueEscrows();

    expect(harness.current().status).toBe(EscrowStatus.REFUNDED);
    expect(harness.ledgerMock.postInTransaction).toHaveBeenCalledTimes(1);
  });
});

describe('EscrowsService.create', () => {
  it('accepts the BigInt amount produced by request validation', async () => {
    const now = new Date();
    const buyer = {
      id: 'buyer',
      publicId: 'buyer-public-id',
      username: 'buyer',
      displayName: 'Buyer',
      avatar: null,
      status: 'ACTIVE' as const,
    };
    const seller = {
      id: 'seller',
      publicId: 'seller-public-id',
      username: 'seller',
      displayName: 'Seller',
      avatar: null,
      status: 'ACTIVE' as const,
    };
    let escrow: TestEscrow = {
      id: 'escrow-created',
      mode: EscrowMode.HANDOVER,
      status: EscrowStatus.CREATED,
      buyerId: buyer.id,
      sellerId: seller.id,
      amount: 40n,
      feeAmount: 1n,
      scheduledAt: null,
      deliveryDeadline: new Date(now.getTime() + 60_000),
      cancellationCutoffAt: null,
      deliveredAt: null,
      inspectionEndsAt: null,
      terms: 'Test terms',
      idempotencyKey: '',
      reserveTransactionId: null,
      finalTransactionId: null,
      resolution: null,
      buyerPercent: null,
      resolutionReason: null,
      createdAt: now,
      updatedAt: now,
      buyer,
      seller,
      events: [],
    };
    const transaction = {
      handoverCredential: {
        create: jest.fn().mockResolvedValue(undefined),
      },
      escrow: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: { data: Partial<TestEscrow> }) => {
          escrow = { ...escrow, ...data };
          return escrow;
        }),
        update: jest.fn(async ({ data }: { data: Partial<TestEscrow> }) => {
          escrow = { ...escrow, ...data };
          return escrow;
        }),
        findUniqueOrThrow: jest.fn(async () => escrow),
      },
      escrowEvent: { create: jest.fn() },
      wallet: {
        findUnique: jest.fn(
          async ({
            where,
          }: {
            where: { userId?: string; systemAccount?: string };
          }) => ({
            id: where.systemAccount
              ? `system-${where.systemAccount}`
              : `wallet-${where.userId}`,
          }),
        ),
      },
    };
    const prismaMock = {
      $transaction: jest.fn(
        async <T>(operation: (tx: typeof transaction) => Promise<T>) =>
          operation(transaction),
      ),
    };
    const ledgerMock = {
      postInTransaction: jest.fn().mockResolvedValue({ id: 'reserve-entry' }),
    };
    const authMock = {
      verifyPinInTransaction: jest.fn().mockResolvedValue({ kind: 'verified' }),
    };
    const usersMock = {
      resolveTarget: jest.fn().mockResolvedValue(seller),
    };
    const escrowQueueMock = {
      scheduleEscrow: jest.fn().mockResolvedValue(undefined),
    };
    const configMock = {
      get: jest.fn((_key: string, fallback: number) => fallback),
    };
    const service = new EscrowsService(
      prismaMock as unknown as PrismaService,
      authMock as unknown as AuthService,
      ledgerMock as unknown as LedgerService,
      usersMock as unknown as UsersService,
      escrowQueueMock as unknown as EscrowQueueService,
      configMock as unknown as ConfigService,
    );
    const input = createEscrowInputSchema.parse({
      toUserId: seller.id,
      mode: 'HANDOVER',
      amount: '40',
      deliveryDeadline: new Date(now.getTime() + 60_000).toISOString(),
      terms: 'Test terms',
      pin: '1234',
    });

    const result = await service.create(buyer.id, input, 'client-key');

    expect(input.amount).toBe(40n);
    expect(transaction.escrow.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ amount: 40n }),
      }),
    );
    expect(result.status).toBe(EscrowStatus.RESERVED);
    expect(result.handoverCredentials?.pin).toMatch(/^\d{6}$/);
    expect(result.handoverCredentials?.token).toHaveLength(43);
  });
});

describe('EscrowsService.confirm', () => {
  it('does not let buyers release scheduled escrows early', async () => {
    const harness = createHarness({
      mode: EscrowMode.SCHEDULED,
      status: EscrowStatus.RESERVED,
      scheduledAt: new Date(Date.now() + 60_000),
    });

    await expect(
      harness.service.confirm('buyer', 'escrow-1', '1234', 'confirm-key'),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        message:
          'Scheduled escrows release automatically at the scheduled time.',
      },
    });

    expect(harness.ledgerMock.postInTransaction).not.toHaveBeenCalled();
  });

  it('requires seller handover verification instead of buyer-only release', async () => {
    const harness = createHarness({
      mode: EscrowMode.HANDOVER,
      status: EscrowStatus.DELIVERED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() + 60_000),
    });

    await expect(
      harness.service.confirm('buyer', 'escrow-1', '1234', 'confirm-key'),
    ).rejects.toMatchObject({ status: 409 });
    expect(harness.ledgerMock.postInTransaction).not.toHaveBeenCalled();
  });
});

describe('EscrowsService inspection delivery', () => {
  it('creates a buyer notification when inspection starts', async () => {
    const harness = createHarness({
      mode: EscrowMode.INSPECTION,
      status: EscrowStatus.RESERVED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() + 60_000),
    });

    await harness.service.deliver('seller', 'escrow-1', 'deliver-key');

    expect(harness.current().status).toBe(EscrowStatus.DELIVERED);
    expect(harness.transaction.escrowInspection.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        escrowId: 'escrow-1',
        buyerId: 'buyer',
      }),
    });
    expect(harness.transaction.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'buyer',
        type: 'ESCROW_INSPECTION_LINK',
      }),
    });
  });
});

describe('EscrowsService.verifyHandover', () => {
  it('rejects expired codes and users other than the seller', async () => {
    const harness = createHarness({
      mode: EscrowMode.HANDOVER,
      status: EscrowStatus.RESERVED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() + 60_000),
    });
    harness.handoverCredential.expiresAt = new Date(Date.now() - 1_000);
    await expect(
      harness.service.verifyHandover(
        'seller',
        'escrow-1',
        'some-token',
        'expired-key',
      ),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      harness.service.verifyHandover(
        'not-seller',
        'escrow-1',
        'some-token',
        'wrong-user-key',
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(harness.ledgerMock.postInTransaction).not.toHaveBeenCalled();
  });

  it('releases once after a valid token and rejects token reuse', async () => {
    const harness = createHarness({
      mode: EscrowMode.HANDOVER,
      status: EscrowStatus.RESERVED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() + 60_000),
    });
    harness.handoverCredential.tokenHash = await argon2.hash(
      'one-time-handover-token',
      ARGON_OPTIONS,
    );
    harness.handoverCredential.pinHash = await argon2.hash(
      '123456',
      ARGON_OPTIONS,
    );

    await harness.service.verifyHandover(
      'seller',
      'escrow-1',
      'one-time-handover-token',
      'handover-key',
    );

    expect(harness.current().status).toBe(EscrowStatus.RELEASED);
    expect(harness.handoverCredential.usedAt).toBeInstanceOf(Date);
    expect(harness.ledgerMock.postInTransaction).toHaveBeenCalledTimes(1);
    await expect(
      harness.service.verifyHandover(
        'seller',
        'escrow-1',
        'one-time-handover-token',
        'different-key',
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('locks the handover code after five failed attempts', async () => {
    const harness = createHarness({
      mode: EscrowMode.HANDOVER,
      status: EscrowStatus.RESERVED,
      scheduledAt: null,
      deliveryDeadline: new Date(Date.now() + 60_000),
    });
    harness.handoverCredential.tokenHash = await argon2.hash(
      'one-time-handover-token',
      ARGON_OPTIONS,
    );
    harness.handoverCredential.pinHash = await argon2.hash(
      '123456',
      ARGON_OPTIONS,
    );

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(
        harness.service.verifyHandover(
          'seller',
          'escrow-1',
          'incorrect-code',
          `failed-${attempt}`,
        ),
      ).rejects.toMatchObject({ status: 401 });
    }
    await expect(
      harness.service.verifyHandover(
        'seller',
        'escrow-1',
        'incorrect-code',
        'failed-final',
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(harness.handoverCredential.failedAttempts).toBe(5);
  });
});
