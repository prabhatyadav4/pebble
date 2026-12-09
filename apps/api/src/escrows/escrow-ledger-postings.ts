import type { ParsedLedgerPosting } from '../ledger/ledger-posting.schema';

type WalletPosting = Extract<
  ParsedLedgerPosting['entries'][number],
  { walletId: string }
>;

export function escrowReservePosting(input: {
  escrowId: string;
  buyerUserId: string;
  sellerUserId: string;
  buyerWalletId: string;
  poolWalletId: string;
  amount: bigint;
}): ParsedLedgerPosting {
  return {
    type: 'ESCROW_RESERVE',
    idempotencyKey: `escrow:reserve:${input.escrowId}`,
    referenceType: 'ESCROW',
    referenceId: input.escrowId,
    metadata: {
      senderUserId: input.buyerUserId,
      recipientUserId: input.sellerUserId,
      amount: input.amount.toString(),
    },
    entries: [
      {
        walletId: input.buyerWalletId,
        bucket: 'SPENDABLE',
        direction: 'DEBIT',
        amount: input.amount,
      },
      {
        walletId: input.poolWalletId,
        bucket: 'RESERVED',
        direction: 'CREDIT',
        amount: input.amount,
      },
    ],
  };
}

export function escrowRefundPosting(input: {
  escrowId: string;
  buyerUserId: string;
  sellerUserId: string;
  buyerWalletId: string;
  poolWalletId: string;
  amount: bigint;
}): ParsedLedgerPosting {
  return {
    type: 'ESCROW_REFUND',
    idempotencyKey: `escrow:refund:${input.escrowId}`,
    referenceType: 'ESCROW',
    referenceId: input.escrowId,
    metadata: {
      senderUserId: input.buyerUserId,
      recipientUserId: input.sellerUserId,
      amount: input.amount.toString(),
    },
    entries: [
      {
        walletId: input.poolWalletId,
        bucket: 'RESERVED',
        direction: 'DEBIT',
        amount: input.amount,
      },
      {
        walletId: input.buyerWalletId,
        bucket: 'AVAILABLE',
        direction: 'CREDIT',
        amount: input.amount,
      },
    ],
  };
}

export function escrowReleasePosting(input: {
  escrowId: string;
  buyerUserId: string;
  sellerUserId: string;
  buyerWalletId: string;
  sellerWalletId: string;
  poolWalletId: string;
  feeWalletId: string;
  principal: bigint;
  buyerRefund: bigint;
  sellerGross: bigint;
  fee: bigint;
  idempotencyKey?: string;
}): ParsedLedgerPosting {
  const entries: WalletPosting[] = [
    {
      walletId: input.poolWalletId,
      bucket: 'RESERVED',
      direction: 'DEBIT',
      amount: input.principal,
    },
  ];
  const sellerNet = input.sellerGross - input.fee;

  if (input.buyerRefund > 0n) {
    entries.push({
      walletId: input.buyerWalletId,
      bucket: 'AVAILABLE',
      direction: 'CREDIT',
      amount: input.buyerRefund,
    });
  }
  if (sellerNet > 0n) {
    entries.push({
      walletId: input.sellerWalletId,
      bucket: 'AVAILABLE',
      direction: 'CREDIT',
      amount: sellerNet,
    });
  }
  if (input.fee > 0n) {
    entries.push({
      walletId: input.feeWalletId,
      bucket: 'AVAILABLE',
      direction: 'CREDIT',
      amount: input.fee,
    });
  }

  return {
    type: 'ESCROW_RELEASE',
    idempotencyKey: input.idempotencyKey ?? `escrow:release:${input.escrowId}`,
    referenceType: 'ESCROW',
    referenceId: input.escrowId,
    metadata: {
      senderUserId: input.buyerUserId,
      recipientUserId: input.sellerUserId,
      principal: input.principal.toString(),
      buyerRefund: input.buyerRefund.toString(),
      sellerGross: input.sellerGross.toString(),
      sellerNet: sellerNet.toString(),
      fee: input.fee.toString(),
    },
    entries,
  };
}
