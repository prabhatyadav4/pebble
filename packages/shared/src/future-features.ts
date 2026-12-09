import { z } from 'zod';
import { profileSchema } from './phase3.js';

const pebbleCountSchema = z.string().regex(/^\d+$/);
const positivePebbleAmountSchema = z.string().regex(/^[1-9]\d*$/);
const featureIdSchema = z.string().min(1).max(128);

export const rewardActivitySchema = z.object({
  id: featureIdSchema,
  kind: z.enum(['INVITE', 'GAME', 'SHARE']),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  rewardAmount: positivePebbleAmountSchema,
  status: z.enum(['AVAILABLE', 'COMPLETED']),
});

export const rewardSummarySchema = z.object({
  inviteCode: z.string().min(1).max(64),
  invitedCount: z.number().int().nonnegative(),
  totalEarned: pebbleCountSchema,
  activities: z.array(rewardActivitySchema),
});

export const rewardClaimResultSchema = z.object({
  activity: rewardActivitySchema,
  balance: pebbleCountSchema,
});

export const disputeStatusSchema = z.enum([
  'OPEN',
  'NEGOTIATING',
  'UNDER_REVIEW',
  'RESOLVED',
]);

export const disputeResolutionSchema = z.enum(['REFUND', 'RELEASE', 'SPLIT']);

export const disputeMessageSchema = z.object({
  id: featureIdSchema,
  authorId: featureIdSchema,
  authorName: z.string().min(1).max(60),
  body: z.string().min(1).max(2000),
  createdAt: z.string().datetime(),
});

export const disputeProposalSchema = z.object({
  id: featureIdSchema,
  authorId: featureIdSchema,
  resolution: disputeResolutionSchema,
  buyerPercent: z.number().int().min(0).max(100).nullable(),
  reason: z.string().min(1).max(2000),
  status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED']),
  createdAt: z.string().datetime(),
});

export const disputeSchema = z.object({
  id: featureIdSchema,
  escrowId: featureIdSchema,
  amount: positivePebbleAmountSchema,
  status: disputeStatusSchema,
  reason: z.string().min(1).max(2000),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  buyer: profileSchema,
  seller: profileSchema,
  currentUserRole: z.enum(['BUYER', 'SELLER']).optional(),
  messages: z.array(disputeMessageSchema),
  proposals: z.array(disputeProposalSchema),
});

export const disputeMessageInputSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const disputeProposalInputSchema = z
  .object({
    resolution: disputeResolutionSchema,
    buyerPercent: z.number().int().min(0).max(100).optional(),
    reason: z.string().trim().min(1).max(2000),
  })
  .refine(
    (input) =>
      input.resolution === 'SPLIT'
        ? input.buyerPercent !== undefined
        : input.buyerPercent === undefined,
    'Only split proposals accept a buyer percentage.',
  );

export const disputeProposalResponseInputSchema = z.object({
  decision: z.enum(['ACCEPT', 'REJECT']),
});

export const adminDisputeResolutionInputSchema = z
  .object({
    resolution: disputeResolutionSchema,
    buyerPercent: z.number().int().min(0).max(100).optional(),
    reason: z.string().trim().min(1).max(2000),
  })
  .refine(
    (input) =>
      input.resolution === 'SPLIT'
        ? input.buyerPercent !== undefined
        : input.buyerPercent === undefined,
    'Only split resolutions accept a buyer percentage.',
  );

export const publicCardSchema = profileSchema;

export type AdminDisputeResolutionInput = z.infer<
  typeof adminDisputeResolutionInputSchema
>;
export type Dispute = z.infer<typeof disputeSchema>;
export type DisputeMessage = z.infer<typeof disputeMessageSchema>;
export type DisputeProposal = z.infer<typeof disputeProposalSchema>;
export type DisputeProposalInput = z.infer<typeof disputeProposalInputSchema>;
export type DisputeStatus = z.infer<typeof disputeStatusSchema>;
export type PublicCard = z.infer<typeof publicCardSchema>;
export type RewardActivity = z.infer<typeof rewardActivitySchema>;
export type RewardSummary = z.infer<typeof rewardSummarySchema>;
