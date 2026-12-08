import {
  idempotencyKeySchema,
  paymentRequestAcceptInputSchema,
  paymentRequestInputSchema,
  paymentRequestSchema,
  transferInputSchema,
  transferResultSchema,
  type PaymentRequest,
  type TransferResult,
} from '@pebble/shared';
import { createIdempotencyKey, parseArray, request } from './phase3-http';

export const paymentsClient = {
  async sendTransfer(
    accessToken: string,
    input: {
      toUserId?: string;
      publicId?: string;
      amount: string;
      note?: string;
      pin: string;
    },
    idempotencyKey = createIdempotencyKey(),
  ): Promise<TransferResult> {
    const parsedInput = transferInputSchema.parse(input);
    const key = idempotencyKeySchema.parse(idempotencyKey);
    return transferResultSchema.parse(
      await request('transfers', accessToken, {
        method: 'POST',
        body: { ...parsedInput, amount: parsedInput.amount.toString() },
        idempotencyKey: key,
      }),
    );
  },

  async createPaymentRequest(
    accessToken: string,
    input: {
      toUserId?: string;
      publicId?: string;
      amount: string;
      note?: string;
    },
    idempotencyKey = createIdempotencyKey(),
  ): Promise<PaymentRequest> {
    const parsedInput = paymentRequestInputSchema.parse(input);
    const key = idempotencyKeySchema.parse(idempotencyKey);
    return paymentRequestSchema.parse(
      await request('payment-requests', accessToken, {
        method: 'POST',
        body: { ...parsedInput, amount: parsedInput.amount.toString() },
        idempotencyKey: key,
      }),
    );
  },

  async listPaymentRequests(
    accessToken: string,
    direction?: 'INCOMING' | 'OUTGOING',
  ): Promise<PaymentRequest[]> {
    const params = new URLSearchParams();
    if (direction) {
      params.set('direction', direction);
    }
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const response = await request(`payment-requests${suffix}`, accessToken);
    return parseArray(response, (item) => paymentRequestSchema.parse(item));
  },

  async acceptPaymentRequest(
    accessToken: string,
    requestId: string,
    pin: string,
    idempotencyKey = createIdempotencyKey(),
  ): Promise<PaymentRequest> {
    const parsedInput = paymentRequestAcceptInputSchema.parse({ pin });
    const key = idempotencyKeySchema.parse(idempotencyKey);
    return paymentRequestSchema.parse(
      await request(
        `payment-requests/${encodeURIComponent(requestId)}/accept`,
        accessToken,
        { method: 'POST', body: parsedInput, idempotencyKey: key },
      ),
    );
  },

  async declinePaymentRequest(
    accessToken: string,
    requestId: string,
  ): Promise<PaymentRequest> {
    return paymentRequestSchema.parse(
      await request(
        `payment-requests/${encodeURIComponent(requestId)}/decline`,
        accessToken,
        { method: 'POST' },
      ),
    );
  },
};
