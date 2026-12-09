import {
  inspectionCodeInputSchema,
  inspectionViewSchema,
  type InspectionView,
} from '@pebble/shared';
import { createIdempotencyKey, request, uploadFile } from './phase3-http';

type ProofResult = { id: string; contentType: string };

export const inspectionClient = {
  async get(
    accessToken: string,
    escrowId: string,
    token?: string,
  ): Promise<InspectionView> {
    const query = token ? `?token=${encodeURIComponent(token)}` : '';
    return inspectionViewSchema.parse(
      await request(
        `escrows/${encodeURIComponent(escrowId)}/inspection${query}`,
        accessToken,
      ),
    );
  },

  async createLink(accessToken: string, escrowId: string): Promise<string> {
    const result = await request(
      `escrows/${encodeURIComponent(escrowId)}/inspection/link`,
      accessToken,
      { method: 'POST' },
    );
    if (typeof result !== 'string') {
      throw new Error('The API returned an invalid inspection link.');
    }
    return result;
  },

  async uploadProof(
    accessToken: string,
    escrowId: string,
    file: File,
  ): Promise<ProofResult> {
    const result = await uploadFile(
      `escrows/${encodeURIComponent(escrowId)}/inspection/proofs`,
      accessToken,
      file,
    );
    if (
      typeof result !== 'object' ||
      result === null ||
      !('id' in result) ||
      !('contentType' in result) ||
      typeof result.id !== 'string' ||
      typeof result.contentType !== 'string'
    ) {
      throw new Error('The API returned an invalid proof.');
    }
    return { id: result.id, contentType: result.contentType };
  },

  async setCode(
    accessToken: string,
    escrowId: string,
    code: string,
  ): Promise<void> {
    const body = inspectionCodeInputSchema.parse({ code });
    await request(
      `escrows/${encodeURIComponent(escrowId)}/inspection/code`,
      accessToken,
      {
        method: 'POST',
        body,
      },
    );
  },

  async verifyCode(
    accessToken: string,
    escrowId: string,
    code: string,
  ): Promise<void> {
    const body = inspectionCodeInputSchema.parse({ code });
    await request(
      `escrows/${encodeURIComponent(escrowId)}/inspection/verify-code`,
      accessToken,
      { method: 'POST', body },
    );
  },

  async approve(
    accessToken: string,
    escrowId: string,
    pin: string,
  ): Promise<void> {
    await request(
      `escrows/${encodeURIComponent(escrowId)}/inspection/approve`,
      accessToken,
      {
        method: 'POST',
        body: { pin },
        idempotencyKey: createIdempotencyKey(),
      },
    );
  },

  async reject(
    accessToken: string,
    escrowId: string,
    reason: string,
  ): Promise<void> {
    await request(
      `escrows/${encodeURIComponent(escrowId)}/inspection/reject`,
      accessToken,
      { method: 'POST', body: { reason } },
    );
  },
};
