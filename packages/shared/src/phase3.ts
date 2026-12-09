import { z } from 'zod';

export const profileSchema = z.object({
  id: z.string().min(1),
  publicId: z
    .string()
    .min(12)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/),
  username: z.string().min(3).max(32),
  displayName: z.string().min(1).max(60),
  avatar: z.string().url().nullable(),
});

export const receiveLinkSchema = z.object({
  url: z.string().url(),
});

export const profileUpdateInputSchema = z
  .object({
    displayName: z.string().trim().min(1).max(60).optional(),
    avatar: z.string().trim().url().max(2048).nullable().optional(),
  })
  .refine(
    (input) => input.displayName !== undefined || input.avatar !== undefined,
    'Provide a display name or avatar to update.',
  );

export const userSearchQuerySchema = z.object({
  username: z.string().trim().min(3).max(32),
});

const pebbleAmountSchema = z
  .string()
  .regex(/^[1-9]\d{0,18}$/, 'Amount must be a positive whole number.')
  .transform((amount) => BigInt(amount))
  .refine(
    (amount) => amount <= 9_223_372_036_854_775_807n,
    'Amount exceeds the supported balance range.',
  );

const paymentNoteSchema = z.string().trim().max(280).optional();

const recipientFields = {
  toUserId: z.string().min(1).optional(),
  publicId: z
    .string()
    .min(12)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
};

function withRecipient<T extends z.ZodRawShape>(fields: T) {
  return z
    .object({ ...recipientFields, ...fields })
    .refine(
      (recipient) =>
        Number(recipient.toUserId !== undefined) +
          Number(recipient.publicId !== undefined) ===
        1,
      'Provide exactly one of toUserId or publicId.',
    );
}

export const idempotencyKeySchema = z.string().trim().min(1).max(128);

export const transferInputSchema = withRecipient({
  amount: pebbleAmountSchema,
  note: paymentNoteSchema,
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
});

export const transferResultSchema = z.object({
  id: z.string().min(1),
  amount: z.string().regex(/^\d+$/),
  note: z.string().nullable(),
  status: z.literal('COMPLETED'),
  createdAt: z.string().datetime(),
  counterparty: profileSchema,
});

export const paymentRequestInputSchema = withRecipient({
  amount: pebbleAmountSchema,
  note: paymentNoteSchema,
});

export const paymentRequestAcceptInputSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must contain 4 to 6 digits.'),
});

export const contactCreateInputSchema = withRecipient({
  nickname: z.string().trim().max(60).optional(),
});

export const contactUpdateInputSchema = z
  .object({
    nickname: z.string().trim().max(60).nullable().optional(),
    favorite: z.boolean().optional(),
  })
  .refine(
    (input) => input.nickname !== undefined || input.favorite !== undefined,
    'Provide a nickname or favorite value to update.',
  );

export const contactSchema = z.object({
  id: z.string().min(1),
  nickname: z.string().nullable(),
  favorite: z.boolean(),
  createdAt: z.string().datetime(),
  user: profileSchema,
});

export const paymentRequestStatusSchema = z.enum([
  'PENDING',
  'ACCEPTED',
  'DECLINED',
]);

export const paymentRequestSchema = z.object({
  id: z.string().min(1),
  amount: z.string().regex(/^\d+$/),
  note: z.string().nullable(),
  status: paymentRequestStatusSchema,
  createdAt: z.string().datetime(),
  direction: z.enum(['INCOMING', 'OUTGOING']),
  counterparty: profileSchema,
});

export const notificationTypeSchema = z.enum([
  'PAYMENT_RECEIVED',
  'PAYMENT_REQUEST_RECEIVED',
  'PAYMENT_REQUEST_ACCEPTED',
  'PAYMENT_REQUEST_DECLINED',
  'ESCROW_INSPECTION_LINK',
]);

export const notificationSchema = z.object({
  id: z.string().min(1),
  type: notificationTypeSchema,
  title: z.string(),
  body: z.string(),
  data: z.record(z.unknown()).nullable(),
  readAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export const ledgerTransactionTypeSchema = z.enum([
  'SIGNUP_GRANT',
  'TRANSFER',
  'ESCROW_RESERVE',
  'ESCROW_RELEASE',
  'ESCROW_REFUND',
  'EARN',
  'FEE_BURN',
  'ADMIN_ADJUST',
]);

export const transactionQuerySchema = z
  .object({
    cursor: z.string().min(1).max(128).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    type: ledgerTransactionTypeSchema.optional(),
    status: z.literal('COMPLETED').optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    counterparty: z.string().min(12).max(24).optional(),
  })
  .refine(
    (query) =>
      query.from === undefined ||
      query.to === undefined ||
      new Date(query.from) <= new Date(query.to),
    'The start date must be before the end date.',
  );

export const transactionItemSchema = z.object({
  id: z.string().min(1),
  type: ledgerTransactionTypeSchema,
  status: z.literal('COMPLETED'),
  direction: z.enum(['INCOMING', 'OUTGOING']),
  amount: z.string().regex(/^\d+$/),
  label: z.string(),
  note: z.string().nullable(),
  createdAt: z.string().datetime(),
  counterparty: profileSchema.nullable(),
});

export const transactionPageSchema = z.object({
  items: z.array(transactionItemSchema),
  nextCursor: z.string().nullable(),
});

export type Profile = z.infer<typeof profileSchema>;
export type ReceiveLink = z.infer<typeof receiveLinkSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateInputSchema>;
export type UserSearchQuery = z.infer<typeof userSearchQuerySchema>;
export type TransferInput = z.infer<typeof transferInputSchema>;
export type TransferResult = z.infer<typeof transferResultSchema>;
export type PaymentRequestInput = z.infer<typeof paymentRequestInputSchema>;
export type PaymentRequestAcceptInput = z.infer<
  typeof paymentRequestAcceptInputSchema
>;
export type ContactCreateInput = z.infer<typeof contactCreateInputSchema>;
export type ContactUpdateInput = z.infer<typeof contactUpdateInputSchema>;
export type Contact = z.infer<typeof contactSchema>;
export type PaymentRequest = z.infer<typeof paymentRequestSchema>;
export type PebbleNotification = z.infer<typeof notificationSchema>;
export type TransactionQuery = z.infer<typeof transactionQuerySchema>;
export type TransactionItem = z.infer<typeof transactionItemSchema>;
export type TransactionPage = z.infer<typeof transactionPageSchema>;
export type LedgerTransactionType = z.infer<typeof ledgerTransactionTypeSchema>;
