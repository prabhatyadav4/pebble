import { z } from 'zod';
import { profileSchema } from './phase3.js';

const pebbleCountSchema = z.string().regex(/^\d+$/);
const positivePebbleAmountSchema = z.string().regex(/^[1-9]\d*$/);
const featureIdSchema = z.string().min(1).max(128);

export const rewardGameIdSchema = z.enum([
  'MEMORY_MATCH',
  'PEBBLE_CATCH',
  'PATTERN_TAP',
  'PEBBLE_SORT',
]);

const gameSymbolSchema = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
const gameCategorySchema = z.enum(['SMALL', 'MEDIUM', 'LARGE']);

const memoryMatchChallengeSchema = z.object({
  gameId: z.literal('MEMORY_MATCH'),
  deck: z
    .array(
      z.object({
        index: z.number().int().min(0).max(15),
        symbol: gameSymbolSchema,
      }),
    )
    .length(16),
});

const pebbleCatchChallengeSchema = z.object({
  gameId: z.literal('PEBBLE_CATCH'),
  durationSeconds: z.literal(20),
  targetCatches: z.literal(10),
});

const patternTapChallengeSchema = z.object({
  gameId: z.literal('PATTERN_TAP'),
  sequence: z.array(z.enum(['A', 'B', 'C', 'D'])).length(6),
});

const pebbleSortChallengeSchema = z.object({
  gameId: z.literal('PEBBLE_SORT'),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(32),
        size: z.number().int().min(1).max(3),
      }),
    )
    .length(9),
});

export const rewardGameChallengeSchema = z.discriminatedUnion('gameId', [
  memoryMatchChallengeSchema,
  pebbleCatchChallengeSchema,
  patternTapChallengeSchema,
  pebbleSortChallengeSchema,
]);

export const rewardGameRunSchema = z.object({
  runId: featureIdSchema,
  expiresAt: z.string().datetime(),
  minDurationSeconds: z.number().int().min(1).max(300),
  challenge: rewardGameChallengeSchema,
});

export const rewardGameResultSchema = z.discriminatedUnion('gameId', [
  z.object({
    gameId: z.literal('MEMORY_MATCH'),
    moves: z.array(z.number().int().min(0).max(15)).min(2).max(200),
  }),
  z.object({
    gameId: z.literal('PEBBLE_CATCH'),
    catches: z.number().int().min(0).max(100),
  }),
  z.object({
    gameId: z.literal('PATTERN_TAP'),
    sequence: z
      .array(z.enum(['A', 'B', 'C', 'D']))
      .min(1)
      .max(8),
  }),
  z.object({
    gameId: z.literal('PEBBLE_SORT'),
    placements: z
      .array(
        z.object({
          itemId: z.string().min(1).max(32),
          category: gameCategorySchema,
        }),
      )
      .min(1)
      .max(16),
  }),
]);

export const rewardGameClaimInputSchema = z.object({
  runId: featureIdSchema,
  result: rewardGameResultSchema,
});

export const rewardActivitySchema = z.object({
  id: rewardGameIdSchema,
  kind: z.literal('GAME'),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  rewardAmount: positivePebbleAmountSchema,
  status: z.enum(['AVAILABLE', 'DAILY_LIMIT_REACHED']),
});

export const rewardSummarySchema = z.object({
  totalEarned: pebbleCountSchema,
  dailyEarned: pebbleCountSchema,
  dailyLimit: positivePebbleAmountSchema,
  activities: z.array(rewardActivitySchema),
});

export const rewardClaimResultSchema = z.object({
  activity: rewardActivitySchema,
  balance: pebbleCountSchema,
  dailyEarned: pebbleCountSchema,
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
export type RewardGameChallenge = z.infer<typeof rewardGameChallengeSchema>;
export type RewardGameClaimInput = z.infer<typeof rewardGameClaimInputSchema>;
export type RewardGameId = z.infer<typeof rewardGameIdSchema>;
export type RewardGameResult = z.infer<typeof rewardGameResultSchema>;
export type RewardGameRun = z.infer<typeof rewardGameRunSchema>;
export type RewardSummary = z.infer<typeof rewardSummarySchema>;
