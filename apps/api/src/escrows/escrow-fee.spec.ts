import { calculateBuyerRefund, calculateEscrowFee } from './escrow-fee';

describe('escrow fee and split math', () => {
  it.each([
    [1n, 100, 1n, 1n],
    [100n, 100, 1n, 1n],
    [101n, 100, 1n, 2n],
    [10_000n, 100, 1n, 100n],
    [25n, 0, 3n, 3n],
    [1n, 100, 5n, 1n],
  ])(
    'calculates the configured fee for %s',
    (amount, bps, minimum, expected) => {
      expect(calculateEscrowFee(amount, bps, minimum)).toBe(expected);
    },
  );

  it('gives the seller the indivisible remainder in a split', () => {
    expect(calculateBuyerRefund(10n, 33)).toEqual({
      buyerRefund: 3n,
      sellerGross: 7n,
    });
  });
});
