export function calculateEscrowFee(
  amount: bigint,
  feeBasisPoints: number,
  minimumFee: bigint,
): bigint {
  if (amount <= 0n) {
    throw new RangeError('Escrow amount must be positive.');
  }
  if (
    !Number.isInteger(feeBasisPoints) ||
    feeBasisPoints < 0 ||
    feeBasisPoints > 10_000
  ) {
    throw new RangeError(
      'Escrow fee basis points must be between 0 and 10000.',
    );
  }
  if (minimumFee < 0n) {
    throw new RangeError('Minimum escrow fee cannot be negative.');
  }

  const rateFee = (amount * BigInt(feeBasisPoints) + 9_999n) / 10_000n;
  const fee = rateFee > minimumFee ? rateFee : minimumFee;
  return fee > amount ? amount : fee;
}

export function calculateBuyerRefund(
  amount: bigint,
  buyerPercent: number,
): { buyerRefund: bigint; sellerGross: bigint } {
  if (
    !Number.isInteger(buyerPercent) ||
    buyerPercent < 0 ||
    buyerPercent > 100
  ) {
    throw new RangeError('Buyer split percentage must be between 0 and 100.');
  }
  const buyerRefund = (amount * BigInt(buyerPercent)) / 100n;
  return { buyerRefund, sellerGross: amount - buyerRefund };
}
