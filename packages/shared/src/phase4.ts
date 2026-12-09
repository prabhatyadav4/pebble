import { z } from 'zod';
import { profileSchema } from './phase3.js';

const escrowAmountSchema = z
  .string()
  .regex(/^[1-9]\d{0,18}$/, 'Amount must be a positive whole number.')
  .transform((amount) => BigInt(amount))
  .refine(
    (amount) => amount <= 9_223_372_036_854_775_807n,
    'Amount exceeds the supported balance range.',
  );

const escrowParticipantFields = {
  toUserId: z.string().min(1).optional(),
  publicId: z
    .string()
    .min(12)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
};

export const escrowModeSchema = z.enum(['SCHEDULED', 'HANDOVER', 'INSPECTION']);

export const escrowStatusSchema = z.enum([
  'CREATED',
  'RESERVED',
  'DELIVERED',
  'DISPUTED',
  'RESOLVED',
  'RELEASED',
  'REFUNDED',
  'EXPIRED',
]);

export const escrowResolutionSchema = z.enum(['REFUND', 'RELEASE', 'SPLIT']);

export const createEscrowInputSchema = z
  .object({
    ...escrowParticipantFields,
    mode: escrowModeSchema,
    amount: escrowAmountSchema,
    scheduledAt: z.string().datetime().optional(),
    deliveryDeadline: z.string().datetime().optional(),
    terms: z.string().trim().min(1).max(2000),
    pin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
  })
  .refine(
    (input) =>
      Number(input.toUserId !== undefined) +
        Number(input.publicId !== undefined) ===
      1,
    'Provide exactly one of toUserId or publicId.',
  )
  .refine(
    (input) =>
      input.mode === 'SCHEDULED'
        ? input.scheduledAt !== undefined &&
          input.deliveryDeadline === undefined
        : input.scheduledAt === undefined &&
          input.deliveryDeadline !== undefined,
    'Provide a scheduled date for SCHEDULED or a delivery deadline for HANDOVER and INSPECTION.',
  );

export const escrowIdSchema = z.string().min(1).max(128);

export const escrowPinInputSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
});

export const escrowEventSchema = z.object({
  id: z.string().min(1),
  actorId: z.string().nullable(),
  actorName: z.string().nullable(),
  fromStatus: escrowStatusSchema.nullable(),
  toStatus: escrowStatusSchema,
  reason: z.string(),
  createdAt: z.string().datetime(),
});

export const escrowSchema = z.object({
  id: z.string().min(1),
  buyerId: z.string().min(1),
  sellerId: z.string().min(1),
  buyer: profileSchema,
  seller: profileSchema,
  mode: escrowModeSchema,
  amount: z.string().regex(/^\d+$/),
  feeAmount: z.string().regex(/^\d+$/),
  status: escrowStatusSchema,
  scheduledAt: z.string().datetime().nullable(),
  deliveryDeadline: z.string().datetime().nullable(),
  cancellationCutoffAt: z.string().datetime().nullable(),
  deliveredAt: z.string().datetime().nullable(),
  inspectionEndsAt: z.string().datetime().nullable(),
  terms: z.string(),
  resolution: escrowResolutionSchema.nullable(),
  buyerPercent: z.number().int().min(0).max(100).nullable(),
  resolutionReason: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  events: z.array(escrowEventSchema),
});

export const handoverCredentialsSchema = z.object({
  token: z.string().min(32),
  pin: z.string().regex(/^\d{6}$/),
  expiresAt: z.string().datetime(),
});

export const escrowCreateResponseSchema = escrowSchema.extend({
  handoverCredentials: handoverCredentialsSchema.nullable(),
});

export const handoverVerificationInputSchema = z.object({
  code: z.string().min(6).max(64),
});

export const escrowListSchema = z.array(escrowSchema);

export type CreateEscrowInput = z.infer<typeof createEscrowInputSchema>;
export type EscrowCreateResponse = z.infer<typeof escrowCreateResponseSchema>;
export type Escrow = z.infer<typeof escrowSchema>;
export type EscrowEvent = z.infer<typeof escrowEventSchema>;
export type HandoverCredentials = z.infer<typeof handoverCredentialsSchema>;
export type EscrowMode = z.infer<typeof escrowModeSchema>;
export type EscrowResolution = z.infer<typeof escrowResolutionSchema>;
export type EscrowStatus = z.infer<typeof escrowStatusSchema>;
