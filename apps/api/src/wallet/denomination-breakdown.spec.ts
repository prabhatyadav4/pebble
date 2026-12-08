import { denominationBreakdown } from './denomination-breakdown';

describe('denominationBreakdown', () => {
  it.each([
    [0n, []],
    [1n, [{ coin: 1, count: 1 }]],
    [
      999n,
      [
        { coin: 500, count: 1 },
        { coin: 100, count: 4 },
        { coin: 50, count: 1 },
        { coin: 10, count: 4 },
        { coin: 5, count: 1 },
        { coin: 1, count: 4 },
      ],
    ],
    [1000n, [{ coin: 1000, count: 1 }]],
    [
      1999n,
      [
        { coin: 1000, count: 1 },
        { coin: 500, count: 1 },
        { coin: 100, count: 4 },
        { coin: 50, count: 1 },
        { coin: 10, count: 4 },
        { coin: 5, count: 1 },
        { coin: 1, count: 4 },
      ],
    ],
  ])('greedily breaks down %s Pebbles', (amount, expected) => {
    expect(denominationBreakdown(amount)).toEqual(expected);
  });
});
