import {
  adminDisputeResolutionInputSchema,
  disputeMessageInputSchema,
  disputeProposalInputSchema,
  disputeProposalResponseInputSchema,
  disputeSchema,
  publicCardSchema,
  rewardClaimResultSchema,
  rewardGameClaimInputSchema,
  rewardGameRunSchema,
  type RewardGameClaimInput,
  type RewardGameId,
  type RewardGameRun,
  rewardSummarySchema,
  type AdminDisputeResolutionInput,
  type Dispute,
  type DisputeProposalInput,
  type DisputeStatus,
  type PublicCard,
  type RewardSummary,
} from '@pebble/shared';
import { parseArray, request, requestPublic } from './phase3-http';

export const futureFeaturesClient = {
  rewards: {
    async getSummary(accessToken: string): Promise<RewardSummary> {
      return rewardSummarySchema.parse(await request('rewards', accessToken));
    },

    async startGame(
      accessToken: string,
      gameId: RewardGameId,
    ): Promise<RewardGameRun> {
      return rewardGameRunSchema.parse(
        await request(
          `rewards/activities/${encodeURIComponent(gameId)}/start`,
          accessToken,
          { method: 'POST' },
        ),
      );
    },

    async claim(
      accessToken: string,
      activityId: RewardGameId,
      input: RewardGameClaimInput,
      idempotencyKey: string,
    ) {
      return rewardClaimResultSchema.parse(
        await request(
          `rewards/activities/${encodeURIComponent(activityId)}/claim`,
          accessToken,
          {
            method: 'POST',
            idempotencyKey,
            body: rewardGameClaimInputSchema.parse(input),
          },
        ),
      );
    },
  },

  cards: {
    async getPublic(username: string): Promise<PublicCard> {
      return publicCardSchema.parse(
        await requestPublic(`public/cards/${encodeURIComponent(username)}`),
      );
    },
  },

  disputes: {
    async listMine(accessToken: string): Promise<Dispute[]> {
      return parseArray(await request('disputes', accessToken), (item) =>
        disputeSchema.parse(item),
      );
    },

    async getMine(accessToken: string, disputeId: string): Promise<Dispute> {
      return disputeSchema.parse(
        await request(`disputes/${encodeURIComponent(disputeId)}`, accessToken),
      );
    },

    async sendMessage(
      accessToken: string,
      disputeId: string,
      body: string,
    ): Promise<Dispute> {
      const input = disputeMessageInputSchema.parse({ body });
      return disputeSchema.parse(
        await request(
          `disputes/${encodeURIComponent(disputeId)}/messages`,
          accessToken,
          { method: 'POST', body: input },
        ),
      );
    },

    async propose(
      accessToken: string,
      disputeId: string,
      input: DisputeProposalInput,
    ): Promise<Dispute> {
      const body = disputeProposalInputSchema.parse(input);
      return disputeSchema.parse(
        await request(
          `disputes/${encodeURIComponent(disputeId)}/proposals`,
          accessToken,
          { method: 'POST', body },
        ),
      );
    },

    async respondToProposal(
      accessToken: string,
      disputeId: string,
      proposalId: string,
      decision: 'ACCEPT' | 'REJECT',
      idempotencyKey: string,
    ): Promise<Dispute> {
      const body = disputeProposalResponseInputSchema.parse({ decision });
      return disputeSchema.parse(
        await request(
          `disputes/${encodeURIComponent(disputeId)}/proposals/${encodeURIComponent(proposalId)}/respond`,
          accessToken,
          { method: 'POST', body, idempotencyKey },
        ),
      );
    },
  },

  adminDisputes: {
    async list(
      accessToken: string,
      status?: DisputeStatus,
    ): Promise<Dispute[]> {
      const query = status ? `?status=${encodeURIComponent(status)}` : '';
      return parseArray(
        await request(`admin/disputes${query}`, accessToken),
        (item) => disputeSchema.parse(item),
      );
    },

    async get(accessToken: string, disputeId: string): Promise<Dispute> {
      return disputeSchema.parse(
        await request(
          `admin/disputes/${encodeURIComponent(disputeId)}`,
          accessToken,
        ),
      );
    },

    async resolve(
      accessToken: string,
      disputeId: string,
      input: AdminDisputeResolutionInput,
      idempotencyKey: string,
    ): Promise<Dispute> {
      const body = adminDisputeResolutionInputSchema.parse(input);
      return disputeSchema.parse(
        await request(
          `admin/disputes/${encodeURIComponent(disputeId)}/resolve`,
          accessToken,
          { method: 'POST', body, idempotencyKey },
        ),
      );
    },
  },
};

export function unavailableFeatureMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    error.status === 404
  ) {
    return 'This feature’s API is not available yet. The screen is ready for its backend phase.';
  }
  if (error instanceof TypeError) {
    return 'The Pebble API could not be reached. This feature is waiting for its backend phase.';
  }
  return error instanceof Error
    ? error.message
    : 'We could not load this feature. Please try again.';
}
