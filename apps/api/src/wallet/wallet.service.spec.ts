import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { WalletService } from './wallet.service';

function createService(options: { walletExists?: boolean; reserved?: bigint }) {
  const transaction = {
    wallet: {
      findUnique: jest.fn(async () =>
        options.walletExists === false
          ? null
          : { availableBalance: 120n, bonusBalance: 30n },
      ),
    },
    escrow: {
      aggregate: jest.fn(async () => ({
        _sum: { amount: options.reserved ?? 0n },
      })),
    },
  };
  const prismaMock = {
    $transaction: jest.fn(
      async <T>(operation: (tx: typeof transaction) => Promise<T>) =>
        operation(transaction),
    ),
  };
  return new WalletService(prismaMock as unknown as PrismaService);
}

describe('WalletService', () => {
  it('derives reserved Pebbles from the active escrows', async () => {
    const service = createService({ reserved: 85n });

    await expect(service.getWallet('buyer')).resolves.toMatchObject({
      availableBalance: '120',
      bonusBalance: '30',
      reservedBalance: '85',
    });
  });

  it('reports a missing wallet instead of returning empty balances', async () => {
    const service = createService({ walletExists: false });

    await expect(service.getWallet('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
