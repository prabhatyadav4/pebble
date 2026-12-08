const DENOMINATIONS = [1000n, 500n, 100n, 50n, 10n, 5n, 1n] as const;

export type DenominationCount = {
  coin: number;
  count: number;
};

export function denominationBreakdown(amount: bigint): DenominationCount[] {
  if (amount < 0n) {
    throw new RangeError('Pebble amount cannot be negative.');
  }

  let remainder = amount;
  const breakdown: DenominationCount[] = [];
  for (const denomination of DENOMINATIONS) {
    const count = remainder / denomination;
    remainder %= denomination;
    if (count === 0n) {
      continue;
    }
    if (count > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new RangeError(
        'Denomination count exceeds the safe integer range.',
      );
    }
    breakdown.push({ coin: Number(denomination), count: Number(count) });
  }
  return breakdown;
}
