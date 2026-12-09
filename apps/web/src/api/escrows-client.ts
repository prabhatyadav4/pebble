import {
  createEscrowInputSchema,
  escrowCreateResponseSchema,
  escrowIdSchema,
  escrowPinInputSchema,
  handoverVerificationInputSchema,
  escrowSchema,
  idempotencyKeySchema,
  type Escrow,
  type EscrowCreateResponse,
} from '@pebble/shared';
import { createIdempotencyKey, parseArray, request } from './phase3-http';

type CreateEscrowRequest = {
  toUserId?: string;
  publicId?: string;
  mode: 'SCHEDULED' | 'HANDOVER' | 'INSPECTION';
  amount: string;
  scheduledAt?: string;
  deliveryDeadline?: string;
  terms: string;
  pin: string;
};

export const escrowsClient = {
  async list(accessToken: string): Promise<Escrow[]> {
    const response = await request('escrows', accessToken);
    return parseArray(response, (item) => escrowSchema.parse(item));
  },

  async get(accessToken: string, escrowId: string): Promise<Escrow> {
    const id = escrowIdSchema.parse(escrowId);
    return escrowSchema.parse(
      await request(`escrows/${encodeURIComponent(id)}`, accessToken),
    );
  },

  async create(
    accessToken: string,
    input: CreateEscrowRequest,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<EscrowCreateResponse> {
    const parsedInput = createEscrowInputSchema.parse(input);
    const key = idempotencyKeySchema.parse(idempotencyKey);
    return escrowCreateResponseSchema.parse(
      await request('escrows', accessToken, {
        method: 'POST',
        body: { ...parsedInput, amount: parsedInput.amount.toString() },
        idempotencyKey: key,
      }),
    );
  },

  async cancel(
    accessToken: string,
    escrowId: string,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<Escrow> {
    return escrowAction(accessToken, escrowId, 'cancel', idempotencyKey);
  },

  async deliver(
    accessToken: string,
    escrowId: string,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<Escrow> {
    return escrowAction(accessToken, escrowId, 'deliver', idempotencyKey);
  },

  async confirm(
    accessToken: string,
    escrowId: string,
    pin: string,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<Escrow> {
    const id = escrowIdSchema.parse(escrowId);
    const parsedInput = escrowPinInputSchema.parse({ pin });
    const key = idempotencyKeySchema.parse(idempotencyKey);
    return escrowSchema.parse(
      await request(`escrows/${encodeURIComponent(id)}/confirm`, accessToken, {
        method: 'POST',
        body: parsedInput,
        idempotencyKey: key,
      }),
    );
  },

  async verifyHandover(
    accessToken: string,
    escrowId: string,
    code: string,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<Escrow> {
    const id = escrowIdSchema.parse(escrowId);
    const body = handoverVerificationInputSchema.parse({ code });
    const key = idempotencyKeySchema.parse(idempotencyKey);
    return escrowSchema.parse(
      await request(
        `escrows/${encodeURIComponent(id)}/handover/verify`,
        accessToken,
        { method: 'POST', body, idempotencyKey: key },
      ),
    );
  },
};

async function escrowAction(
  accessToken: string,
  escrowId: string,
  action: 'cancel' | 'deliver',
  idempotencyKey = createIdempotencyKey(),
): Promise<Escrow> {
  const id = escrowIdSchema.parse(escrowId);
  const key = idempotencyKeySchema.parse(idempotencyKey);
  return escrowSchema.parse(
    await request(`escrows/${encodeURIComponent(id)}/${action}`, accessToken, {
      method: 'POST',
      idempotencyKey: key,
    }),
  );
}
