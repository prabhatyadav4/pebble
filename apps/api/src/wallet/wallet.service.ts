import { Injectable, NotFoundException } from '@nestjs/common';
import type { WalletSummary } from '@pebble/shared';
import { PrismaService } from '../prisma/prisma.service';
import { denominationBreakdown } from './denomination-breakdown';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getWallet(userId: string): Promise<WalletSummary> {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      select: {
        availableBalance: true,
        bonusBalance: true,
        reservedBalance: true,
      },
    });
    if (!wallet) {
      throw new NotFoundException('Wallet not found.');
    }

    return {
      availableBalance: wallet.availableBalance.toString(),
      bonusBalance: wallet.bonusBalance.toString(),
      reservedBalance: wallet.reservedBalance.toString(),
      breakdown: denominationBreakdown(
        wallet.availableBalance + wallet.bonusBalance,
      ),
    };
  }
}
