import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerBucket,
  LedgerDirection,
  Prisma,
  type LedgerEntry,
  type Wallet,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ledgerPostingSchema,
  type ParsedLedgerPosting,
} from './ledger-posting.schema';

type PostedTransaction = Prisma.LedgerTransactionGetPayload<{
  include: { entries: true };
}>;

type WalletLine = Extract<
  ParsedLedgerPosting['entries'][number],
  { walletId: string }
>;
type CounterAccountLine = Extract<
  ParsedLedgerPosting['entries'][number],
  { counterAccount: string }
>;
type PostingLine = WalletLine | CounterAccountLine;

type WalletBalances = Pick<
  Wallet,
  'availableBalance' | 'bonusBalance' | 'reservedBalance'
>;

type PersistedEntry = Pick<
  LedgerEntry,
  | 'walletId'
  | 'counterAccount'
  | 'bucket'
  | 'direction'
  | 'amount'
  | 'balanceAfter'
>;

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async post(input: ParsedLedgerPosting): Promise<PostedTransaction> {
    const posting = this.parsePosting(input);
    const prior = await this.prisma.ledgerTransaction.findUnique({
      where: { idempotencyKey: posting.idempotencyKey },
      include: { entries: true },
    });
    if (prior) {
      return prior;
    }

    try {
      return await this.prisma.$transaction((transaction) =>
        this.postInTransaction(transaction, posting),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const concurrentResult = await this.prisma.ledgerTransaction.findUnique(
          {
            where: { idempotencyKey: posting.idempotencyKey },
            include: { entries: true },
          },
        );
        if (concurrentResult) {
          return concurrentResult;
        }
      }
      throw error;
    }
  }

  async postInTransaction(
    transaction: Prisma.TransactionClient,
    input: ParsedLedgerPosting,
  ): Promise<PostedTransaction> {
    const posting = this.parsePosting(input);
    const prior = await transaction.ledgerTransaction.findUnique({
      where: { idempotencyKey: posting.idempotencyKey },
      include: { entries: true },
    });
    if (prior) {
      return prior;
    }

    const debits = this.sumDirection(posting.entries, LedgerDirection.DEBIT);
    const credits = this.sumDirection(posting.entries, LedgerDirection.CREDIT);
    if (debits !== credits) {
      throw new BadRequestException('Ledger debits and credits must balance.');
    }

    const walletIds = [
      ...new Set(
        posting.entries.flatMap((entry) =>
          'walletId' in entry ? [entry.walletId] : [],
        ),
      ),
    ].sort();

    if (walletIds.length > 0) {
      await transaction.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "Wallet" WHERE "id" IN (${Prisma.join(walletIds)}) ORDER BY "id" FOR UPDATE`,
      );
    }

    const wallets = await transaction.wallet.findMany({
      where: { id: { in: walletIds } },
      select: {
        id: true,
        availableBalance: true,
        bonusBalance: true,
        reservedBalance: true,
      },
    });
    const balances = new Map<string, WalletBalances>(
      wallets.map((wallet) => [
        wallet.id,
        {
          availableBalance: wallet.availableBalance,
          bonusBalance: wallet.bonusBalance,
          reservedBalance: wallet.reservedBalance,
        },
      ]),
    );
    if (balances.size !== walletIds.length) {
      throw new NotFoundException('One or more ledger wallets do not exist.');
    }

    const entries: PersistedEntry[] = [];
    for (const line of posting.entries) {
      if ('counterAccount' in line) {
        entries.push({
          walletId: null,
          counterAccount: line.counterAccount,
          bucket: null,
          direction: line.direction,
          amount: line.amount,
          balanceAfter: null,
        });
        continue;
      }

      const current = balances.get(line.walletId);
      if (!current) {
        throw new NotFoundException('A ledger wallet does not exist.');
      }
      if (line.bucket === 'SPENDABLE') {
        if (line.direction !== LedgerDirection.DEBIT) {
          throw new BadRequestException(
            'SPENDABLE is only valid for wallet debits.',
          );
        }
        entries.push(...this.spendFromSpendable(line, current));
        continue;
      }

      entries.push(this.applyWalletLine(line, current));
    }

    for (const [walletId, walletBalances] of balances) {
      await transaction.wallet.update({
        where: { id: walletId },
        data: {
          ...walletBalances,
          version: { increment: 1 },
        },
      });
    }

    const data: Prisma.LedgerTransactionCreateInput = {
      type: posting.type,
      idempotencyKey: posting.idempotencyKey,
      referenceType: posting.referenceType,
      referenceId: posting.referenceId,
      entries: { create: entries },
    };
    const metadata = posting.metadata;
    if (metadata !== undefined) {
      if (!this.isJsonObject(metadata)) {
        throw new BadRequestException('Ledger metadata must be a JSON object.');
      }
      data.metadata = metadata;
    }

    return transaction.ledgerTransaction.create({
      data,
      include: { entries: true },
    });
  }

  private parsePosting(input: ParsedLedgerPosting): ParsedLedgerPosting {
    const parsed = ledgerPostingSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.message);
    }
    const posting = parsed.data;
    if (
      posting.metadata !== undefined &&
      !this.isJsonObject(posting.metadata)
    ) {
      throw new BadRequestException('Ledger metadata must be a JSON object.');
    }
    if (
      ['TRANSFER', 'ESCROW_RESERVE'].includes(posting.type) &&
      posting.entries.some(
        (entry) =>
          'walletId' in entry &&
          entry.direction === LedgerDirection.DEBIT &&
          entry.bucket !== 'SPENDABLE',
      )
    ) {
      throw new BadRequestException(
        'Transfer and escrow-reserve debits must use SPENDABLE.',
      );
    }
    const debits = this.sumDirection(posting.entries, LedgerDirection.DEBIT);
    const credits = this.sumDirection(posting.entries, LedgerDirection.CREDIT);
    if (debits !== credits) {
      throw new BadRequestException('Ledger debits and credits must balance.');
    }
    return posting;
  }

  private sumDirection(
    entries: PostingLine[],
    direction: LedgerDirection,
  ): bigint {
    return entries.reduce(
      (sum, entry) =>
        entry.direction === direction ? sum + entry.amount : sum,
      0n,
    );
  }

  private applyWalletLine(
    line: Exclude<WalletLine, { bucket: 'SPENDABLE' }>,
    balances: WalletBalances,
  ): PersistedEntry {
    const currentBalance = balances[this.balanceField(line.bucket)];
    const nextBalance =
      line.direction === LedgerDirection.CREDIT
        ? currentBalance + line.amount
        : currentBalance - line.amount;
    if (nextBalance < 0n) {
      throw new ConflictException('Insufficient Pebble balance.');
    }

    balances[this.balanceField(line.bucket)] = nextBalance;
    return {
      walletId: line.walletId,
      counterAccount: null,
      bucket: line.bucket,
      direction: line.direction,
      amount: line.amount,
      balanceAfter: nextBalance,
    };
  }

  private spendFromSpendable(
    line: Extract<WalletLine, { bucket: 'SPENDABLE' }>,
    balances: WalletBalances,
  ): PersistedEntry[] {
    // Bonus Pebbles are spent first and are never withdrawable.
    const bonusDebit =
      balances.bonusBalance < line.amount ? balances.bonusBalance : line.amount;
    const availableDebit = line.amount - bonusDebit;
    if (availableDebit > balances.availableBalance) {
      throw new ConflictException('Insufficient Pebble balance.');
    }

    const entries: PersistedEntry[] = [];
    if (bonusDebit > 0n) {
      entries.push(
        this.applyWalletLine(
          {
            ...line,
            bucket: LedgerBucket.BONUS,
            amount: bonusDebit,
          },
          balances,
        ),
      );
    }
    if (availableDebit > 0n) {
      entries.push(
        this.applyWalletLine(
          {
            ...line,
            bucket: LedgerBucket.AVAILABLE,
            amount: availableDebit,
          },
          balances,
        ),
      );
    }
    return entries;
  }

  private balanceField(bucket: LedgerBucket): keyof WalletBalances {
    switch (bucket) {
      case LedgerBucket.AVAILABLE:
        return 'availableBalance';
      case LedgerBucket.BONUS:
        return 'bonusBalance';
      case LedgerBucket.RESERVED:
        return 'reservedBalance';
    }
  }

  private isJsonObject(value: unknown): value is Prisma.InputJsonObject {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false;
    }
    return Object.values(value).every((item) => this.isJsonValue(item));
  }

  private isJsonValue(value: unknown): boolean {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    ) {
      return true;
    }
    if (Array.isArray(value)) {
      return value.every((item) => this.isJsonValue(item));
    }
    if (typeof value === 'object') {
      return this.isJsonObject(value);
    }
    return false;
  }
}
