import {
  transactionPageSchema,
  transactionQuerySchema,
  type LedgerTransactionType,
  type TransactionPage,
} from '@pebble/shared';
import { request } from './phase3-http';

type TransactionQueryPayload = {
  cursor?: string;
  limit?: number;
  type?: LedgerTransactionType;
  status?: 'COMPLETED';
  from?: string;
  to?: string;
  counterparty?: string;
};

export async function getTransactions(
  accessToken: string,
  input: TransactionQueryPayload = {},
): Promise<TransactionPage> {
  const query = transactionQuerySchema.parse(input);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, String(value));
    }
  }
  return transactionPageSchema.parse(
    await request(`transactions?${params.toString()}`, accessToken),
  );
}
