import { PrismaService } from '../prisma/prisma.service';

async function seedSystemAccounts(): Promise<void> {
  const prisma = new PrismaService();
  await prisma.$connect();

  try {
    for (const systemAccount of [
      'TREASURY',
      'ESCROW_POOL',
      'FEE_BURN',
    ] as const) {
      await prisma.wallet.upsert({
        where: { systemAccount },
        update: {},
        create: { systemAccount },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

seedSystemAccounts().catch((error: unknown) => {
  console.error('System account seeding failed.', error);
  process.exitCode = 1;
});
