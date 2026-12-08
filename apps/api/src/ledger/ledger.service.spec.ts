import { BadRequestException, ConflictException } from '@nestjs/common';
import { LedgerDirection, type LedgerEntry } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from './ledger.service';

type TestWallet = {
  id: string;
  availableBalance: bigint;
  bonusBalance: bigint;
  reservedBalance: bigint;
  version: number;
};

function createHarness(initialWallets: TestWallet[]) {
  let wallets = new Map(
    initialWallets.map((wallet) => [wallet.id, { ...wallet }]),
  );
  let transactions: Array<{
    id: string;
    idempotencyKey: string;
    entries: LedgerEntry[];
  }> = [];
  let entries: LedgerEntry[] = [];
  let nextId = 0;
  let failNextLedgerCreate = false;
  let queue = Promise.resolve();

  const createTransactionClient = () => ({
    $queryRaw: jest.fn(async () => []),
    wallet: {
      findMany: jest.fn(
        async ({ where }: { where: { id: { in: string[] } } }) =>
          where.id.in.flatMap((id) => {
            const wallet = wallets.get(id);
            return wallet ? [{ ...wallet }] : [];
          }),
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Omit<TestWallet, 'id' | 'version'> & {
            version: { increment: number };
          };
        }) => {
          const wallet = wallets.get(where.id);
          if (!wallet) {
            throw new Error('test wallet not found');
          }
          const updated = {
            ...wallet,
            availableBalance: data.availableBalance,
            bonusBalance: data.bonusBalance,
            reservedBalance: data.reservedBalance,
            version: wallet.version + data.version.increment,
          };
          wallets.set(where.id, updated);
          return updated;
        },
      ),
    },
    ledgerTransaction: {
      findUnique: jest.fn(
        async ({ where }: { where: { idempotencyKey: string } }) =>
          transactions.find(
            (transaction) =>
              transaction.idempotencyKey === where.idempotencyKey,
          ) ?? null,
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            idempotencyKey: string;
            entries: {
              create: Array<
                Omit<LedgerEntry, 'id' | 'transactionId' | 'createdAt'>
              >;
            };
          };
        }) => {
          if (failNextLedgerCreate) {
            failNextLedgerCreate = false;
            throw new Error('simulated ledger insert failure');
          }
          const id = `transaction-${++nextId}`;
          const createdEntries = data.entries.create.map(
            (entry): LedgerEntry => ({
              ...entry,
              id: `entry-${++nextId}`,
              transactionId: id,
              createdAt: new Date('2026-01-01T00:00:00.000Z'),
            }),
          );
          const created = {
            id,
            idempotencyKey: data.idempotencyKey,
            entries: createdEntries,
          };
          transactions.push(created);
          entries = [...entries, ...createdEntries];
          return created;
        },
      ),
    },
  });

  const prismaMock = {
    ledgerTransaction: {
      findUnique: jest.fn(
        async ({ where }: { where: { idempotencyKey: string } }) =>
          transactions.find(
            (transaction) =>
              transaction.idempotencyKey === where.idempotencyKey,
          ) ?? null,
      ),
    },
    $transaction: jest.fn(
      async (
        operation: (
          tx: ReturnType<typeof createTransactionClient>,
        ) => Promise<unknown>,
      ) => {
        const previous = queue;
        let release = (): void => {};
        queue = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;

        const originalWallets = new Map(
          [...wallets].map(([id, wallet]) => [id, { ...wallet }]),
        );
        const originalTransactions = [...transactions];
        const originalEntries = [...entries];
        const originalNextId = nextId;
        try {
          return await operation(createTransactionClient());
        } catch (error) {
          wallets = originalWallets;
          transactions = originalTransactions;
          entries = originalEntries;
          nextId = originalNextId;
          throw error;
        } finally {
          release();
        }
      },
    ),
  };
  const service = new LedgerService(prismaMock as unknown as PrismaService);

  return {
    entries: () => entries,
    failNextLedgerCreate: () => {
      failNextLedgerCreate = true;
    },
    prismaMock,
    service,
    transactions: () => transactions,
    wallets: () => wallets,
  };
}

function transfer(
  idempotencyKey: string,
  amount: bigint,
  source = 'source',
  destination = 'destination',
) {
  return {
    type: 'TRANSFER' as const,
    idempotencyKey,
    entries: [
      {
        walletId: source,
        bucket: 'SPENDABLE' as const,
        direction: 'DEBIT' as const,
        amount,
      },
      {
        walletId: destination,
        bucket: 'AVAILABLE' as const,
        direction: 'CREDIT' as const,
        amount,
      },
    ],
  };
}

describe('LedgerService', () => {
  it('prevents concurrent transfers from overdrawing one wallet', async () => {
    const harness = createHarness([
      {
        id: 'source',
        availableBalance: 1000n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination-1',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination-2',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
    ]);

    const results = await Promise.allSettled([
      harness.service.post(
        transfer('concurrent-transfer-1', 700n, 'source', 'destination-1'),
      ),
      harness.service.post(
        transfer('concurrent-transfer-2', 700n, 'source', 'destination-2'),
      ),
    ]);

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(harness.wallets().get('source')?.availableBalance).toBe(300n);
    expect(
      harness.wallets().get('source')?.availableBalance,
    ).toBeGreaterThanOrEqual(0n);
  });

  it('returns the original transaction for a repeated idempotency key', async () => {
    const harness = createHarness([
      {
        id: 'source',
        availableBalance: 900n,
        bonusBalance: 100n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
    ]);
    const posting = transfer('retry-transfer', 200n);

    const first = await harness.service.post(posting);
    const retry = await harness.service.post(posting);

    expect(retry).toEqual(first);
    expect(harness.transactions()).toHaveLength(1);
    expect(harness.wallets().get('source')).toMatchObject({
      availableBalance: 800n,
      bonusBalance: 0n,
    });
  });

  it('leaves no entries or balance changes after a failed debit', async () => {
    const harness = createHarness([
      {
        id: 'source',
        availableBalance: 50n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
    ]);

    await expect(
      harness.service.post(transfer('too-large', 51n)),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(harness.entries()).toHaveLength(0);
    expect(harness.transactions()).toHaveLength(0);
    expect(harness.wallets().get('source')?.availableBalance).toBe(50n);
    expect(harness.wallets().get('destination')?.availableBalance).toBe(0n);
  });

  it('requires transfer debits to use the spend-order allocation', async () => {
    const harness = createHarness([
      {
        id: 'source',
        availableBalance: 100n,
        bonusBalance: 50n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
    ]);

    await expect(
      harness.service.post({
        type: 'TRANSFER',
        idempotencyKey: 'must-use-spendable',
        entries: [
          {
            walletId: 'source',
            bucket: 'AVAILABLE',
            direction: 'DEBIT',
            amount: 10n,
          },
          {
            walletId: 'destination',
            bucket: 'AVAILABLE',
            direction: 'CREDIT',
            amount: 10n,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(harness.entries()).toHaveLength(0);
  });

  it('rolls back wallet updates if ledger entry persistence fails', async () => {
    const harness = createHarness([
      {
        id: 'source',
        availableBalance: 100n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
    ]);
    harness.failNextLedgerCreate();

    await expect(
      harness.service.post(transfer('ledger-write-fails', 50n)),
    ).rejects.toThrow('simulated ledger insert failure');
    expect(harness.entries()).toHaveLength(0);
    expect(harness.transactions()).toHaveLength(0);
    expect(harness.wallets().get('source')?.availableBalance).toBe(100n);
    expect(harness.wallets().get('destination')?.availableBalance).toBe(0n);
  });

  it('records equal total debits and credits and spends bonus before available', async () => {
    const harness = createHarness([
      {
        id: 'source',
        availableBalance: 500n,
        bonusBalance: 400n,
        reservedBalance: 0n,
        version: 0,
      },
      {
        id: 'destination',
        availableBalance: 0n,
        bonusBalance: 0n,
        reservedBalance: 0n,
        version: 0,
      },
    ]);

    const transaction = await harness.service.post(
      transfer('split-spend', 600n),
    );
    const debits = transaction.entries
      .filter((entry) => entry.direction === LedgerDirection.DEBIT)
      .reduce((sum, entry) => sum + entry.amount, 0n);
    const credits = transaction.entries
      .filter((entry) => entry.direction === LedgerDirection.CREDIT)
      .reduce((sum, entry) => sum + entry.amount, 0n);

    expect(debits).toBe(credits);
    expect(transaction.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bucket: 'BONUS', amount: 400n }),
        expect.objectContaining({ bucket: 'AVAILABLE', amount: 200n }),
      ]),
    );
    expect(harness.wallets().get('source')).toMatchObject({
      availableBalance: 300n,
      bonusBalance: 0n,
    });
  });
});
