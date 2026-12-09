import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  rewardGameChallengeSchema,
  rewardGameResultSchema,
  type RewardActivity,
  type RewardGameChallenge,
  type RewardGameId,
  type RewardGameResult,
  type RewardGameRun,
  type RewardSummary,
} from '@pebble/shared';
import { randomInt } from 'node:crypto';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';

const REWARD_AMOUNT = 10n;
const DAILY_REWARD_LIMIT = 500n;
const GAME_RUN_TTL_MS = 15 * 60 * 1000;
const GAME_SYMBOLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
const PATTERN_SYMBOLS = ['A', 'B', 'C', 'D'] as const;

const GAME_DETAILS: Record<
  RewardGameId,
  { title: string; description: string; minDurationSeconds: number }
> = {
  MEMORY_MATCH: {
    title: 'Memory Match',
    description: 'Find all eight matching pairs.',
    minDurationSeconds: 10,
  },
  PEBBLE_CATCH: {
    title: 'Pebble Catch',
    description: 'Catch at least ten pebbles before time runs out.',
    minDurationSeconds: 20,
  },
  PATTERN_TAP: {
    title: 'Pattern Tap',
    description: 'Remember and repeat the six-symbol pattern.',
    minDurationSeconds: 5,
  },
  PEBBLE_SORT: {
    title: 'Pebble Sort',
    description: 'Sort nine pebbles into their size groups.',
    minDurationSeconds: 8,
  },
};

type WalletRows = {
  userWallet: { id: string };
  treasuryWallet: { id: string };
};

@Injectable()
export class RewardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LedgerService,
  ) {}

  async getSummary(userId: string): Promise<RewardSummary> {
    const utcDayStart = getUtcDayStart();
    const [total, daily] = await Promise.all([
      this.prisma.rewardGameClaim.aggregate({
        where: { userId },
        _sum: { amount: true },
      }),
      this.prisma.rewardGameClaim.aggregate({
        where: { userId, createdAt: { gte: utcDayStart } },
        _sum: { amount: true },
      }),
    ]);
    const dailyEarned = daily._sum.amount ?? 0n;

    return {
      totalEarned: (total._sum.amount ?? 0n).toString(),
      dailyEarned: dailyEarned.toString(),
      dailyLimit: DAILY_REWARD_LIMIT.toString(),
      activities: (Object.keys(GAME_DETAILS) as RewardGameId[]).map((gameId) =>
        this.activity(gameId, dailyEarned),
      ),
    };
  }

  async startGame(
    userId: string,
    gameId: RewardGameId,
  ): Promise<RewardGameRun> {
    const challenge = createChallenge(gameId);
    const expiresAt = new Date(Date.now() + GAME_RUN_TTL_MS);
    const run = await this.prisma.rewardGameRun.create({
      data: {
        userId,
        gameId,
        challenge,
        expiresAt,
      },
    });

    return {
      runId: run.id,
      expiresAt: run.expiresAt.toISOString(),
      minDurationSeconds: GAME_DETAILS[gameId].minDurationSeconds,
      challenge,
    };
  }

  async claimGame(
    userId: string,
    gameId: RewardGameId,
    input: { runId: string; result: RewardGameResult },
    idempotencyKey: string,
  ) {
    const rewardIdempotencyKey = `game-reward:${userId}:${idempotencyKey}`;

    return this.prisma.$transaction(async (transaction) => {
      const wallets = await this.findRewardWallets(transaction, userId);
      const walletIds = [
        wallets.userWallet.id,
        wallets.treasuryWallet.id,
      ].sort();

      await transaction.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Wallet" WHERE "id" IN (${Prisma.join(walletIds)}) ORDER BY "id" FOR UPDATE`,
      );
      await transaction.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "RewardGameRun" WHERE "id" = ${input.runId} FOR UPDATE`,
      );

      const run = await transaction.rewardGameRun.findUnique({
        where: { id: input.runId },
      });
      if (!run || run.userId !== userId) {
        throw new NotFoundException('That game round is unavailable.');
      }
      if (run.gameId !== gameId) {
        throw new BadRequestException('The game does not match this round.');
      }

      const priorByKey = await transaction.rewardGameClaim.findUnique({
        where: { idempotencyKey: rewardIdempotencyKey },
      });
      if (priorByKey) {
        if (priorByKey.userId !== userId || priorByKey.runId !== input.runId) {
          throw new ConflictException(
            'That Idempotency-Key was already used for another game round.',
          );
        }
        return this.claimResult(transaction, userId, gameId);
      }

      const priorForRun = await transaction.rewardGameClaim.findUnique({
        where: { runId: input.runId },
      });
      if (priorForRun) {
        return this.claimResult(transaction, userId, gameId);
      }
      if (run.claimedAt) {
        throw new ConflictException(
          'This game round has already been claimed.',
        );
      }

      const now = new Date();
      if (now > run.expiresAt) {
        throw new BadRequestException('This game round has expired.');
      }
      const details = GAME_DETAILS[gameId];
      if (
        now.getTime() - run.startedAt.getTime() <
        details.minDurationSeconds * 1000
      ) {
        throw new BadRequestException(
          'Finish the game before claiming its reward.',
        );
      }

      const challengeResult = rewardGameChallengeSchema.safeParse(
        run.challenge,
      );
      const gameResult = rewardGameResultSchema.safeParse(input.result);
      if (
        !challengeResult.success ||
        !gameResult.success ||
        challengeResult.data.gameId !== gameId ||
        gameResult.data.gameId !== gameId ||
        !isCompletedGame(challengeResult.data, gameResult.data)
      ) {
        throw new BadRequestException(
          'The game round is not complete. Please finish it and try again.',
        );
      }

      const utcDayStart = getUtcDayStart(now);
      const daily = await transaction.rewardGameClaim.aggregate({
        where: { userId, createdAt: { gte: utcDayStart } },
        _sum: { amount: true },
      });
      const dailyEarned = daily._sum.amount ?? 0n;
      if (dailyEarned + REWARD_AMOUNT > DAILY_REWARD_LIMIT) {
        throw new HttpException(
          'You have reached today’s 500-Pebble game reward limit.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // The sorted wallet locks serialize the UTC-day cap check with the ledger credit.
      const ledgerTransaction = await this.ledgerService.postInTransaction(
        transaction,
        {
          type: 'EARN',
          idempotencyKey: rewardIdempotencyKey,
          referenceType: 'GAME_REWARD',
          referenceId: run.id,
          metadata: {
            userId,
            gameId,
            runId: run.id,
            amount: REWARD_AMOUNT.toString(),
          },
          entries: [
            {
              counterAccount: 'ISSUANCE_EQUITY',
              direction: 'DEBIT',
              amount: REWARD_AMOUNT,
            },
            {
              walletId: wallets.treasuryWallet.id,
              bucket: 'AVAILABLE',
              direction: 'CREDIT',
              amount: REWARD_AMOUNT,
            },
            {
              walletId: wallets.treasuryWallet.id,
              bucket: 'AVAILABLE',
              direction: 'DEBIT',
              amount: REWARD_AMOUNT,
            },
            {
              walletId: wallets.userWallet.id,
              bucket: 'BONUS',
              direction: 'CREDIT',
              amount: REWARD_AMOUNT,
            },
          ],
        },
      );

      await transaction.rewardGameClaim.create({
        data: {
          userId,
          runId: run.id,
          ledgerTransactionId: ledgerTransaction.id,
          idempotencyKey: rewardIdempotencyKey,
          amount: REWARD_AMOUNT,
        },
      });
      await transaction.rewardGameRun.update({
        where: { id: run.id },
        data: { claimedAt: now },
      });

      return this.claimResult(
        transaction,
        userId,
        gameId,
        dailyEarned + REWARD_AMOUNT,
      );
    });
  }

  private async findRewardWallets(
    transaction: Prisma.TransactionClient,
    userId: string,
  ): Promise<WalletRows> {
    const wallets = await transaction.wallet.findMany({
      where: {
        OR: [{ userId }, { systemAccount: 'TREASURY' }],
      },
      select: { id: true, userId: true, systemAccount: true },
    });
    const userWallet = wallets.find((wallet) => wallet.userId === userId);
    const treasuryWallet = wallets.find(
      (wallet) => wallet.systemAccount === 'TREASURY',
    );
    if (!userWallet || !treasuryWallet) {
      throw new NotFoundException(
        'A reward wallet is unavailable. Please contact support.',
      );
    }
    return { userWallet, treasuryWallet };
  }

  private async claimResult(
    transaction: Prisma.TransactionClient,
    userId: string,
    gameId: RewardGameId,
    knownDailyEarned?: bigint,
  ) {
    const [wallet, daily] = await Promise.all([
      transaction.wallet.findUnique({
        where: { userId },
        select: { availableBalance: true, bonusBalance: true },
      }),
      knownDailyEarned === undefined
        ? transaction.rewardGameClaim.aggregate({
            where: { userId, createdAt: { gte: getUtcDayStart() } },
            _sum: { amount: true },
          })
        : Promise.resolve({ _sum: { amount: knownDailyEarned } }),
    ]);
    if (!wallet) {
      throw new NotFoundException('Your Pebble wallet is unavailable.');
    }
    const dailyEarned = daily._sum.amount ?? 0n;
    return {
      activity: this.activity(gameId, dailyEarned),
      balance: (wallet.availableBalance + wallet.bonusBalance).toString(),
      dailyEarned: dailyEarned.toString(),
    };
  }

  private activity(gameId: RewardGameId, dailyEarned: bigint): RewardActivity {
    const details = GAME_DETAILS[gameId];
    return {
      id: gameId,
      kind: 'GAME',
      title: details.title,
      description: details.description,
      rewardAmount: REWARD_AMOUNT.toString(),
      status:
        dailyEarned >= DAILY_REWARD_LIMIT ? 'DAILY_LIMIT_REACHED' : 'AVAILABLE',
    };
  }
}

function getUtcDayStart(date = new Date()): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function createChallenge(gameId: RewardGameId): RewardGameChallenge {
  switch (gameId) {
    case 'MEMORY_MATCH': {
      const symbols = shuffle([...GAME_SYMBOLS, ...GAME_SYMBOLS]);
      return {
        gameId,
        deck: shuffle(symbols).map((symbol, index) => ({ index, symbol })),
      };
    }
    case 'PEBBLE_CATCH':
      return { gameId, durationSeconds: 20, targetCatches: 10 };
    case 'PATTERN_TAP':
      return {
        gameId,
        sequence: Array.from(
          { length: 6 },
          () => PATTERN_SYMBOLS[randomInt(PATTERN_SYMBOLS.length)],
        ),
      };
    case 'PEBBLE_SORT':
      return {
        gameId,
        items: shuffle(
          Array.from({ length: 9 }, (_, index) => ({
            id: `pebble-${index + 1}`,
            size: (Math.floor(index / 3) + 1) as 1 | 2 | 3,
          })),
        ),
      };
  }
}

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const otherIndex = randomInt(index + 1);
    [shuffled[index], shuffled[otherIndex]] = [
      shuffled[otherIndex],
      shuffled[index],
    ];
  }
  return shuffled;
}

function isCompletedGame(
  challenge: RewardGameChallenge,
  result: RewardGameResult,
): boolean {
  if (challenge.gameId !== result.gameId) return false;

  switch (challenge.gameId) {
    case 'MEMORY_MATCH': {
      if (result.gameId !== 'MEMORY_MATCH' || result.moves.length % 2 !== 0) {
        return false;
      }
      const matched = new Set<number>();
      for (let index = 0; index < result.moves.length; index += 2) {
        const first = result.moves[index];
        const second = result.moves[index + 1];
        const firstCard = challenge.deck[first];
        const secondCard = challenge.deck[second];
        if (
          !firstCard ||
          !secondCard ||
          first === second ||
          matched.has(first) ||
          matched.has(second)
        ) {
          return false;
        }
        if (firstCard.symbol === secondCard.symbol) {
          matched.add(first);
          matched.add(second);
        }
      }
      return matched.size === challenge.deck.length;
    }
    case 'PEBBLE_CATCH':
      return result.gameId === 'PEBBLE_CATCH' && result.catches >= 10;
    case 'PATTERN_TAP':
      return (
        result.gameId === 'PATTERN_TAP' &&
        result.sequence.length === challenge.sequence.length &&
        result.sequence.every(
          (symbol, index) => symbol === challenge.sequence[index],
        )
      );
    case 'PEBBLE_SORT': {
      if (
        result.gameId !== 'PEBBLE_SORT' ||
        result.placements.length !== challenge.items.length
      ) {
        return false;
      }
      const placements = new Map(
        result.placements.map(({ itemId, category }) => [itemId, category]),
      );
      if (placements.size !== challenge.items.length) return false;
      return challenge.items.every(
        ({ id, size }) =>
          placements.get(id) ===
          (size === 1 ? 'SMALL' : size === 2 ? 'MEDIUM' : 'LARGE'),
      );
    }
  }
  return false;
}
