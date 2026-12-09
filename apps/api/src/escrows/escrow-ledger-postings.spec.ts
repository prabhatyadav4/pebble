import {
  escrowRefundPosting,
  escrowReleasePosting,
  escrowReservePosting,
} from './escrow-ledger-postings';

function expectBalanced(
  posting: ReturnType<typeof escrowReservePosting>,
): void {
  const debits = posting.entries
    .filter((entry) => entry.direction === 'DEBIT')
    .reduce((sum, entry) => sum + entry.amount, 0n);
  const credits = posting.entries
    .filter((entry) => entry.direction === 'CREDIT')
    .reduce((sum, entry) => sum + entry.amount, 0n);
  expect(debits).toBe(credits);
}

describe('escrow ledger postings', () => {
  it('balances a reservation from spendable funds into escrow custody', () => {
    const posting = escrowReservePosting({
      escrowId: 'escrow-1',
      buyerUserId: 'buyer',
      sellerUserId: 'seller',
      buyerWalletId: 'buyer',
      poolWalletId: 'pool',
      amount: 101n,
    });

    expectBalanced(posting);
    expect(posting.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bucket: 'SPENDABLE', amount: 101n }),
        expect.objectContaining({ bucket: 'RESERVED', amount: 101n }),
      ]),
    );
  });

  it.each([
    [
      'refund',
      () =>
        escrowRefundPosting({
          escrowId: 'escrow-2',
          buyerUserId: 'buyer',
          sellerUserId: 'seller',
          buyerWalletId: 'buyer',
          poolWalletId: 'pool',
          amount: 101n,
        }),
    ],
    [
      'full release with fee',
      () =>
        escrowReleasePosting({
          escrowId: 'escrow-3',
          buyerUserId: 'buyer',
          sellerUserId: 'seller',
          buyerWalletId: 'buyer',
          sellerWalletId: 'seller',
          poolWalletId: 'pool',
          feeWalletId: 'burn',
          principal: 101n,
          buyerRefund: 0n,
          sellerGross: 101n,
          fee: 2n,
        }),
    ],
    [
      'split release with buyer refund and fee',
      () =>
        escrowReleasePosting({
          escrowId: 'escrow-4',
          buyerUserId: 'buyer',
          sellerUserId: 'seller',
          buyerWalletId: 'buyer',
          sellerWalletId: 'seller',
          poolWalletId: 'pool',
          feeWalletId: 'burn',
          principal: 101n,
          buyerRefund: 33n,
          sellerGross: 68n,
          fee: 1n,
        }),
    ],
    [
      '100 percent buyer split',
      () =>
        escrowReleasePosting({
          escrowId: 'escrow-5',
          buyerUserId: 'buyer',
          sellerUserId: 'seller',
          buyerWalletId: 'buyer',
          sellerWalletId: 'seller',
          poolWalletId: 'pool',
          feeWalletId: 'burn',
          principal: 101n,
          buyerRefund: 101n,
          sellerGross: 0n,
          fee: 0n,
        }),
    ],
  ])('balances %s', (_label, buildPosting) => {
    expectBalanced(buildPosting());
  });
});
