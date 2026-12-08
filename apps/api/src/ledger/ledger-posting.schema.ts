import {
  LedgerBucket,
  LedgerDirection,
  LedgerTransactionType,
} from '@prisma/client';
import { z } from 'zod';

const walletBucketLineSchema = z.object({
  walletId: z.string().min(1),
  bucket: z.nativeEnum(LedgerBucket),
  direction: z.nativeEnum(LedgerDirection),
  amount: z.bigint().positive(),
});

const spendableLineSchema = z.object({
  walletId: z.string().min(1),
  bucket: z.literal('SPENDABLE'),
  direction: z.nativeEnum(LedgerDirection),
  amount: z.bigint().positive(),
});

const counterAccountLineSchema = z.object({
  counterAccount: z.literal('ISSUANCE_EQUITY'),
  direction: z.nativeEnum(LedgerDirection),
  amount: z.bigint().positive(),
});

export const ledgerPostingSchema = z.object({
  type: z.nativeEnum(LedgerTransactionType),
  idempotencyKey: z.string().trim().min(1).max(255),
  referenceType: z.string().max(100).optional(),
  referenceId: z.string().max(255).optional(),
  metadata: z.record(z.unknown()).optional(),
  entries: z
    .array(
      z.union([
        walletBucketLineSchema,
        spendableLineSchema,
        counterAccountLineSchema,
      ]),
    )
    .min(2),
});

export type ParsedLedgerPosting = z.infer<typeof ledgerPostingSchema>;
