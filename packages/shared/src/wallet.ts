import { z } from 'zod';

export const walletSummarySchema = z.object({
  availableBalance: z.string().regex(/^\d+$/),
  bonusBalance: z.string().regex(/^\d+$/),
  reservedBalance: z.string().regex(/^\d+$/),
  breakdown: z.array(
    z.object({
      coin: z.number().int().positive(),
      count: z.number().int().positive().safe(),
    }),
  ),
});

export type WalletSummary = z.infer<typeof walletSummarySchema>;
