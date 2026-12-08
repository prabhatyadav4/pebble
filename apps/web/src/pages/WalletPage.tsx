import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Pebble } from '../design-system/Pebble';
import { PebbleAmount } from '../design-system/PebbleAmount';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function WalletPage() {
  const { accessToken } = useAuth();
  const wallet = useQuery({
    queryKey: ['wallet', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) {
        throw new Error('Please sign in to view your wallet.');
      }
      return apiClient.getWallet(accessToken);
    },
  });

  if (wallet.isLoading) {
    return (
      <p className="text-pencil" role="status">
        Gathering your Pebbles…
      </p>
    );
  }
  if (wallet.error) {
    return (
      <p className="text-ink" role="alert">
        {wallet.error.message || 'We could not load your wallet.'}
      </p>
    );
  }
  if (!wallet.data) {
    return (
      <p className="text-pencil" role="status">
        Your wallet is not available yet.
      </p>
    );
  }

  const spendable =
    BigInt(wallet.data.availableBalance) + BigInt(wallet.data.bonusBalance);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <SketchTag>Your Pebbles</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Wallet</h1>
        <PebbleAmount className="mt-2" size={40} value={spendable} />
        <p className="text-pencil">
          Available to spend, including bonus Pebbles.
        </p>
      </section>

      <section
        aria-label="Wallet balances"
        className="grid gap-4 sm:grid-cols-3"
      >
        <BalanceCard label="Available" value={wallet.data.availableBalance} />
        <BalanceCard label="Bonus" value={wallet.data.bonusBalance} />
        <BalanceCard label="Reserved" value={wallet.data.reservedBalance} />
      </section>

      <SketchCard className="space-y-5">
        <div>
          <h2 className="font-heading text-2xl font-semibold">
            Your pebble pile
          </h2>
          <p className="mt-1 text-sm text-pencil">
            A greedy denomination view of available and bonus Pebbles.
          </p>
        </div>
        {wallet.data.breakdown.length === 0 ? (
          <p className="text-pencil">
            Your pile is waiting for its first Pebble.
          </p>
        ) : (
          <ul aria-label="Pebble denomination breakdown" className="space-y-3">
            {wallet.data.breakdown.map(({ coin, count }) => (
              <li
                className="flex items-center justify-between gap-4 rounded-xl bg-shade/50 px-4 py-3"
                key={coin}
              >
                <div
                  aria-label={`${count} Pebbles of ${coin}`}
                  className="flex items-center"
                >
                  {Array.from({ length: Math.min(count, 5) }, (_, index) => (
                    <Pebble
                      className="-ml-1 first:ml-0"
                      decorative
                      key={`${coin}-${index}`}
                      size={28}
                    />
                  ))}
                  {count > 5 && (
                    <span className="ml-2 text-sm text-pencil">
                      +{count - 5}
                    </span>
                  )}
                </div>
                <span className="font-medium tabular-nums">
                  {count} × {coin}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SketchCard>

      <section
        aria-labelledby="transaction-history-title"
        className="space-y-3"
      >
        <h2
          className="font-heading text-2xl font-semibold"
          id="transaction-history-title"
        >
          Transaction history
        </h2>
        <SketchCard>
          <p className="text-pencil">No transactions yet.</p>
        </SketchCard>
      </section>
    </div>
  );
}

function BalanceCard({ label, value }: { label: string; value: string }) {
  return (
    <SketchCard>
      <p className="text-sm text-pencil">{label}</p>
      <PebbleAmount className="mt-3" size={26} value={BigInt(value)} />
    </SketchCard>
  );
}
