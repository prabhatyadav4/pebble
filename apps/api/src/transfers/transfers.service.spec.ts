import { ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { transferInputSchema } from '@pebble/shared';
import type { AuthService } from '../auth/auth.service';
import type { LedgerService } from '../ledger/ledger.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { UsersService } from '../users/users.service';
import { TransfersService } from './transfers.service';

const sender = {
  id: 'user_sender',
  publicId: 'senderPublicId123',
  username: 'sender',
  displayName: 'Sender',
  avatar: null,
  status: 'ACTIVE' as const,
};
const recipient = {
  id: 'user_recipient',
  publicId: 'recipientPublic123',
  username: 'recipient',
  displayName: 'Recipient',
  avatar: null,
  status: 'ACTIVE' as const,
};

function makeFixture() {
  const transactionRecord = {
    id: 'txn_123',
    type: 'TRANSFER' as const,
    idempotencyKey: 'transfer:user_sender:key_1',
    referenceType: 'TRANSFER',
    referenceId: 'transfer:user_sender:key_1',
    metadata: {
      senderUserId: sender.id,
      recipientUserId: recipient.id,
      amount: '250',
      note: 'Lunch',
    },
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
  };
  const transactionClient = {
    user: {
      findMany: jest.fn().mockResolvedValue([sender, recipient]),
      findUniqueOrThrow: jest.fn().mockResolvedValue(sender),
    },
    wallet: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'wallet_sender', userId: sender.id },
        { id: 'wallet_recipient', userId: recipient.id },
      ]),
    },
    ledgerTransaction: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    ledgerEntry: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0n } }),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
  } as unknown as Prisma.TransactionClient;
  const prisma = {
    $transaction: jest.fn(
      async <T>(
        callback: (transaction: Prisma.TransactionClient) => Promise<T>,
      ) => callback(transactionClient),
    ),
  } as unknown as PrismaService;
  const authService = {
    verifyPinInTransaction: jest.fn().mockResolvedValue({ kind: 'verified' }),
    raisePinAttemptError: jest.fn(),
  } as unknown as AuthService;
  const ledgerService = {
    postInTransaction: jest.fn().mockResolvedValue(transactionRecord),
  } as unknown as LedgerService;
  const usersService = {
    resolveTarget: jest.fn().mockResolvedValue(recipient),
  } as unknown as UsersService;
  const notificationsService = {
    create: jest.fn().mockResolvedValue({}),
  } as unknown as NotificationsService;
  const config = {
    get: jest.fn().mockReturnValue(100_000),
  } as unknown as ConfigService;
  const service = new TransfersService(
    prisma,
    authService,
    ledgerService,
    usersService,
    notificationsService,
    config,
  );
  return {
    service,
    transactionClient,
    authService,
    ledgerService,
    usersService,
    notificationsService,
    transactionRecord,
  };
}

describe('TransfersService', () => {
  it('posts a balanced ledger transfer and notifies the recipient', async () => {
    const fixture = makeFixture();
    const result = await fixture.service.send(
      sender.id,
      {
        toUserId: recipient.id,
        amount: 250n,
        note: 'Lunch',
        pin: '1234',
      },
      'key_1',
    );

    expect(result).toMatchObject({
      id: 'txn_123',
      amount: '250',
      note: 'Lunch',
      status: 'COMPLETED',
      counterparty: { id: recipient.id },
    });
    expect(fixture.ledgerService.postInTransaction).toHaveBeenCalledWith(
      fixture.transactionClient,
      expect.objectContaining({
        type: 'TRANSFER',
        entries: [
          expect.objectContaining({
            walletId: 'wallet_sender',
            bucket: 'SPENDABLE',
            direction: 'DEBIT',
            amount: 250n,
          }),
          expect.objectContaining({
            walletId: 'wallet_recipient',
            bucket: 'AVAILABLE',
            direction: 'CREDIT',
            amount: 250n,
          }),
        ],
      }),
    );
    expect(fixture.notificationsService.create).toHaveBeenCalled();
  });

  it('returns an existing payment for an idempotent retry', async () => {
    const fixture = makeFixture();
    const transactionClient = fixture.transactionClient as unknown as {
      ledgerTransaction: { findUnique: jest.Mock };
    };
    transactionClient.ledgerTransaction.findUnique.mockResolvedValue(
      fixture.transactionRecord,
    );

    const result = await fixture.service.send(
      sender.id,
      {
        toUserId: recipient.id,
        amount: 250n,
        note: 'Lunch',
        pin: '1234',
      },
      'key_1',
    );

    expect(result.id).toBe('txn_123');
    expect(fixture.ledgerService.postInTransaction).not.toHaveBeenCalled();
    expect(fixture.notificationsService.create).not.toHaveBeenCalled();
  });

  it('rejects insufficient funds without reporting a posted payment', async () => {
    const fixture = makeFixture();
    (fixture.ledgerService.postInTransaction as jest.Mock).mockRejectedValue(
      new ConflictException('Insufficient Pebble balance.'),
    );

    await expect(
      fixture.service.send(
        sender.id,
        {
          toUserId: recipient.id,
          amount: 250n,
          note: undefined,
          pin: '1234',
        },
        'key_1',
      ),
    ).rejects.toThrow('Insufficient Pebble balance.');
    expect(fixture.notificationsService.create).not.toHaveBeenCalled();
  });

  it('enforces the configured UTC-day send limit before posting', async () => {
    const fixture = makeFixture();
    const transactionClient = fixture.transactionClient as unknown as {
      ledgerEntry: { aggregate: jest.Mock };
    };
    transactionClient.ledgerEntry.aggregate.mockResolvedValue({
      _sum: { amount: 99_900n },
    });

    await expect(
      fixture.service.send(
        sender.id,
        {
          toUserId: recipient.id,
          amount: 101n,
          note: undefined,
          pin: '1234',
        },
        'key_1',
      ),
    ).rejects.toThrow('Daily send limit');
    expect(fixture.ledgerService.postInTransaction).not.toHaveBeenCalled();
  });

  it('requires a transaction PIN in the transfer payload', () => {
    expect(() =>
      transferInputSchema.parse({
        toUserId: recipient.id,
        amount: '250',
      }),
    ).toThrow();
  });
});
