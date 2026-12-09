import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { WalletSummary } from '@pebble/shared';
import { PrismaService } from '../prisma/prisma.service';
import { denominationBreakdown } from './denomination-breakdown';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getWallet(userId: string): Promise<WalletSummary> {
    const balances = await this.prisma.$transaction(
      async (transaction) => {
        const [wallet, reservedEscrows] = await Promise.all([
          transaction.wallet.findUnique({
            where: { userId },
            select: {
              availableBalance: true,
              bonusBalance: true,
            },
          }),
          transaction.escrow.aggregate({
            where: {
              buyerId: userId,
              status: { in: ['RESERVED', 'DELIVERED', 'DISPUTED'] },
            },
            _sum: { amount: true },
          }),
        ]);
        if (!wallet) {
          throw new NotFoundException('Wallet not found.');
        }
        return {
          ...wallet,
          reservedBalance: reservedEscrows._sum.amount ?? 0n,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      availableBalance: balances.availableBalance.toString(),
      bonusBalance: balances.bonusBalance.toString(),
      reservedBalance: balances.reservedBalance.toString(),
      breakdown: denominationBreakdown(
        balances.availableBalance + balances.bonusBalance,
      ),
    };
  }
}
