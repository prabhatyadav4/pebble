import { BadRequestException } from '@nestjs/common';
import type {
  RewardGameChallenge,
  RewardGameId,
  RewardGameResult,
} from '@pebble/shared';
import type { PrismaService } from '../prisma/prisma.service';
import type { LedgerService } from '../ledger/ledger.service';
import { RewardsService } from './rewards.service';

const patternResult: RewardGameResult = {
  gameId: 'PATTERN_TAP',
  sequence: ['A', 'B', 'C', 'D', 'A', 'B'],
};

function createHarness(
  initialDailyEarned = 0n,
  gameId: RewardGameId = 'PATTERN_TAP',
  challenge: RewardGameChallenge = {
    gameId: 'PATTERN_TAP',
    sequence: ['A', 'B', 'C', 'D', 'A', 'B'],
  },
  ageMs = 60_000,
) {
  const wallets = [
    {
      id: 'wallet-user',
      userId: 'user-1',
      systemAccount: null,
      availableBalance: 100n,
      bonusBalance: 0n,
    },
    {
      id: 'system_treasury',
      userId: null,
      systemAccount: 'TREASURY',
      availableBalance: 0n,
      bonusBalance: 0n,
    },
  ];
  const run = {
    id: 'run-1',
    userId: 'user-1',
    gameId,
    challenge,
    startedAt: new Date(Date.now() - ageMs),
    expiresAt: new Date(Date.now() + 60_000),
    claimedAt: null as Date | null,
  };
  const claims: Array<{
    userId: string;
    runId: string;
    ledgerTransactionId: string;
    idempotencyKey: string;
    amount: bigint;
  }> = [];
  const lockedQueries: unknown[] = [];

  const transaction = {
    $queryRaw: jest.fn(async (query: unknown) => {
      lockedQueries.push(query);
      return [];
    }),
    wallet: {
      findMany: jest.fn(async () => wallets),
      findUnique: jest.fn(async () => ({
        availableBalance: wallets[0].availableBalance,
        bonusBalance: wallets[0].bonusBalance,
      })),
    },
    rewardGameRun: {
      findUnique: jest.fn(async () => run),
      update: jest.fn(async ({ data }: { data: { claimedAt: Date } }) => {
        run.claimedAt = data.claimedAt;
        return run;
      }),
    },
    rewardGameClaim: {
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: { idempotencyKey?: string; runId?: string };
        }) =>
          claims.find(
            (claim) =>
              (where.idempotencyKey !== undefined &&
                claim.idempotencyKey === where.idempotencyKey) ||
              (where.runId !== undefined && claim.runId === where.runId),
          ) ?? null,
      ),
      aggregate: jest.fn(async () => ({
        _sum: {
          amount:
            initialDailyEarned +
            claims.reduce((sum, claim) => sum + claim.amount, 0n),
        },
      })),
      create: jest.fn(async ({ data }: { data: (typeof claims)[number] }) => {
        claims.push(data);
        return data;
      }),
    },
  };
  const prisma = {
    $transaction: jest.fn(
      async <Result>(operation: (tx: typeof transaction) => Promise<Result>) =>
        operation(transaction),
    ),
  };
  const ledgerService = {
    postInTransaction: jest.fn(
      async (_tx: unknown, posting: { entries: Array<{ amount: bigint }> }) => {
        wallets[0].bonusBalance += posting.entries[3].amount;
        return { id: 'ledger-1' };
      },
    ),
  };
  const service = new RewardsService(
    prisma as unknown as PrismaService,
    ledgerService as unknown as LedgerService,
  );

  return {
    claims,
    ledgerService,
    lockedQueries,
    run,
    service,
    transaction,
    wallets,
  };
}

describe('RewardsService', () => {
  it('credits a completed round through a balanced EARN ledger posting', async () => {
    const harness = createHarness();

    await expect(
      harness.service.claimGame(
        'user-1',
        'PATTERN_TAP',
        { runId: 'run-1', result: patternResult },
        'stable-key',
      ),
    ).resolves.toMatchObject({
      activity: { id: 'PATTERN_TAP', rewardAmount: '10' },
      balance: '110',
      dailyEarned: '10',
    });

    expect(harness.lockedQueries).toHaveLength(2);
    expect(harness.ledgerService.postInTransaction).toHaveBeenCalledWith(
      harness.transaction,
      expect.objectContaining({
        type: 'EARN',
        idempotencyKey: 'game-reward:user-1:stable-key',
        entries: [
          {
            counterAccount: 'ISSUANCE_EQUITY',
            direction: 'DEBIT',
            amount: 10n,
          },
          {
            walletId: 'system_treasury',
            bucket: 'AVAILABLE',
            direction: 'CREDIT',
            amount: 10n,
          },
          {
            walletId: 'system_treasury',
            bucket: 'AVAILABLE',
            direction: 'DEBIT',
            amount: 10n,
          },
          {
            walletId: 'wallet-user',
            bucket: 'BONUS',
            direction: 'CREDIT',
            amount: 10n,
          },
        ],
      }),
    );
    expect(harness.claims).toHaveLength(1);
    expect(harness.run.claimedAt).toBeInstanceOf(Date);
  });

  it('returns an idempotent retry without posting another reward', async () => {
    const harness = createHarness();
    const input = {
      runId: 'run-1',
      result: patternResult,
    };

    await harness.service.claimGame('user-1', 'PATTERN_TAP', input, 'same-key');
    await expect(
      harness.service.claimGame('user-1', 'PATTERN_TAP', input, 'same-key'),
    ).resolves.toMatchObject({ dailyEarned: '10', balance: '110' });

    expect(harness.ledgerService.postInTransaction).toHaveBeenCalledTimes(1);
    expect(harness.claims).toHaveLength(1);
  });

  it('validates completed Memory Match, Pebble Catch, and Pebble Sort rounds', async () => {
    const symbols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
    const memoryChallenge: RewardGameChallenge = {
      gameId: 'MEMORY_MATCH',
      deck: Array.from({ length: 16 }, (_, index) => ({
        index,
        symbol: symbols[Math.floor(index / 2)],
      })),
    };
    const memory = createHarness(0n, 'MEMORY_MATCH', memoryChallenge);
    await expect(
      memory.service.claimGame(
        'user-1',
        'MEMORY_MATCH',
        {
          runId: 'run-1',
          result: {
            gameId: 'MEMORY_MATCH',
            moves: Array.from({ length: 16 }, (_, index) => index),
          },
        },
        'memory-key',
      ),
    ).resolves.toMatchObject({ dailyEarned: '10' });

    const catchChallenge: RewardGameChallenge = {
      gameId: 'PEBBLE_CATCH',
      durationSeconds: 20,
      targetCatches: 10,
    };
    const catchGame = createHarness(0n, 'PEBBLE_CATCH', catchChallenge);
    await expect(
      catchGame.service.claimGame(
        'user-1',
        'PEBBLE_CATCH',
        {
          runId: 'run-1',
          result: { gameId: 'PEBBLE_CATCH', catches: 10 },
        },
        'catch-key',
      ),
    ).resolves.toMatchObject({ dailyEarned: '10' });

    const sortChallenge: RewardGameChallenge = {
      gameId: 'PEBBLE_SORT',
      items: Array.from({ length: 9 }, (_, index) => ({
        id: `pebble-${index + 1}`,
        size: (Math.floor(index / 3) + 1) as 1 | 2 | 3,
      })),
    };
    const sortGame = createHarness(0n, 'PEBBLE_SORT', sortChallenge);
    await expect(
      sortGame.service.claimGame(
        'user-1',
        'PEBBLE_SORT',
        {
          runId: 'run-1',
          result: {
            gameId: 'PEBBLE_SORT',
            placements: sortChallenge.items.map((item) => ({
              itemId: item.id,
              category:
                item.size === 1
                  ? 'SMALL'
                  : item.size === 2
                    ? 'MEDIUM'
                    : 'LARGE',
            })),
          },
        },
        'sort-key',
      ),
    ).resolves.toMatchObject({ dailyEarned: '10' });
  });

  it('allows the last reward that brings UTC-day earnings to the cap', async () => {
    const harness = createHarness(490n);

    await expect(
      harness.service.claimGame(
        'user-1',
        'PATTERN_TAP',
        { runId: 'run-1', result: patternResult },
        'cap-key',
      ),
    ).resolves.toMatchObject({ dailyEarned: '500' });

    expect(harness.ledgerService.postInTransaction).toHaveBeenCalledTimes(1);
    expect(harness.claims).toHaveLength(1);
  });

  it('rejects a claim after the UTC-day reward cap is reached', async () => {
    const harness = createHarness(500n);

    await expect(
      harness.service.claimGame(
        'user-1',
        'PATTERN_TAP',
        { runId: 'run-1', result: patternResult },
        'cap-key',
      ),
    ).rejects.toMatchObject({ status: 429 });

    expect(harness.ledgerService.postInTransaction).not.toHaveBeenCalled();
    expect(harness.claims).toHaveLength(0);
  });

  it('rejects an incorrect game result without moving Pebbles', async () => {
    const harness = createHarness();

    await expect(
      harness.service.claimGame(
        'user-1',
        'PATTERN_TAP',
        {
          runId: 'run-1',
          result: {
            gameId: 'PATTERN_TAP',
            sequence: ['A', 'A', 'A', 'A', 'A', 'A'],
          },
        },
        'invalid-key',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(harness.ledgerService.postInTransaction).not.toHaveBeenCalled();
    expect(harness.claims).toHaveLength(0);
  });

  it('requires the minimum round duration before awarding Pebbles', async () => {
    const harness = createHarness(
      0n,
      'PATTERN_TAP',
      {
        gameId: 'PATTERN_TAP',
        sequence: ['A', 'B', 'C', 'D', 'A', 'B'],
      },
      0,
    );

    await expect(
      harness.service.claimGame(
        'user-1',
        'PATTERN_TAP',
        { runId: 'run-1', result: patternResult },
        'too-fast-key',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(harness.ledgerService.postInTransaction).not.toHaveBeenCalled();
  });
});
