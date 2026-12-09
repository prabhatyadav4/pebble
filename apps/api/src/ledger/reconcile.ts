import { LedgerDirection, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type WalletBucket = 'availableBalance' | 'bonusBalance' | 'reservedBalance';

const bucketBalanceField: Record<string, WalletBucket> = {
  AVAILABLE: 'availableBalance',
  BONUS: 'bonusBalance',
  RESERVED: 'reservedBalance',
};

async function reconcile(): Promise<void> {
  const prisma = new PrismaService();
  await prisma.$connect();

  try {
    const report = await prisma.$transaction(
      async (transaction) => {
        const [wallets, entries, transactions] = await Promise.all([
          transaction.wallet.findMany({
            select: {
              id: true,
              availableBalance: true,
              bonusBalance: true,
              reservedBalance: true,
            },
          }),
          transaction.ledgerEntry.findMany({
            select: {
              walletId: true,
              counterAccount: true,
              bucket: true,
              direction: true,
              amount: true,
            },
          }),
          transaction.ledgerTransaction.findMany({
            select: {
              id: true,
              entries: { select: { direction: true, amount: true } },
            },
          }),
        ]);

        const expected = new Map<string, Record<WalletBucket, bigint>>();
        for (const wallet of wallets) {
          expected.set(wallet.id, {
            availableBalance: 0n,
            bonusBalance: 0n,
            reservedBalance: 0n,
          });
        }
        for (const entry of entries) {
          if (!entry.walletId || !entry.bucket) {
            continue;
          }
          const walletBalances = expected.get(entry.walletId);
          if (!walletBalances) {
            continue;
          }
          const field = bucketBalanceField[entry.bucket];
          const delta =
            entry.direction === LedgerDirection.CREDIT
              ? entry.amount
              : -entry.amount;
          walletBalances[field] += delta;
        }

        const walletMismatches: Array<{
          walletId: string;
          bucket: WalletBucket;
          stored: string;
          computed: string;
        }> = [];
        for (const wallet of wallets) {
          const computed = expected.get(wallet.id);
          if (!computed) {
            continue;
          }
          for (const field of Object.keys(computed) as WalletBucket[]) {
            if (wallet[field] !== computed[field]) {
              walletMismatches.push({
                walletId: wallet.id,
                bucket: field,
                stored: wallet[field].toString(),
                computed: computed[field].toString(),
              });
            }
          }
        }

        const issuedPebbles = entries
          .filter(
            (entry) =>
              entry.counterAccount === 'ISSUANCE_EQUITY' &&
              entry.direction === LedgerDirection.DEBIT,
          )
          .reduce((sum, entry) => sum + entry.amount, 0n);
        const systemPebbles = wallets.reduce(
          (sum, wallet) =>
            sum +
            wallet.availableBalance +
            wallet.bonusBalance +
            wallet.reservedBalance,
          0n,
        );

        const unbalancedTransactions = transactions
          .filter((ledgerTransaction) => {
            const debits = ledgerTransaction.entries
              .filter((entry) => entry.direction === LedgerDirection.DEBIT)
              .reduce((sum, entry) => sum + entry.amount, 0n);
            const credits = ledgerTransaction.entries
              .filter((entry) => entry.direction === LedgerDirection.CREDIT)
              .reduce((sum, entry) => sum + entry.amount, 0n);
            return debits !== credits;
          })
          .map((ledgerTransaction) => ledgerTransaction.id);

        return {
          walletCount: wallets.length,
          ledgerTransactionCount: transactions.length,
          issuedPebbles: issuedPebbles.toString(),
          systemPebbles: systemPebbles.toString(),
          supplyMismatch: issuedPebbles !== systemPebbles,
          walletMismatches,
          unbalancedTransactions,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    console.log(JSON.stringify(report, null, 2));
    if (
      report.supplyMismatch ||
      report.walletMismatches.length > 0 ||
      report.unbalancedTransactions.length > 0
    ) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

reconcile().catch((error: unknown) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    console.error('Ledger reconciliation failed.', error.message);
  } else {
    console.error('Ledger reconciliation failed.', error);
  }
  process.exitCode = 1;
});
