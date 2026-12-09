import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { phase3Client } from '../api/phase3-client';
import { useAuth } from '../auth/AuthContext';
import { PebbleAmount } from '../design-system/PebbleAmount';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

const shortcuts = [
  {
    label: 'Send Pebbles',
    to: '/send',
    description: 'Pay someone you know.',
    illustration: '/pebble-send.png',
  },
  {
    label: 'Pay Later',
    to: '/pay-later',
    description: 'Set up a protected escrow.',
    illustration: '/pebble-pay-later.png',
  },
  {
    label: 'Scan & Pay',
    to: '/scan-pay',
    description: 'Scan a Pebble profile QR.',
    illustration: '/pebble-scan-and-pay.png',
  },
  {
    label: 'Earn Pebbles',
    to: '/rewards',
    description: 'Explore ways to earn.',
    illustration: '/pebble-earn.png',
  },
];

export function HomePage() {
  const { accessToken, user } = useAuth();
  const wallet = useQuery({
    queryKey: ['wallet', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to load your wallet.');
      return apiClient.getWallet(accessToken);
    },
  });
  const transactions = useQuery({
    queryKey: ['transactions', accessToken, 'home'],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to load recent activity.');
      return phase3Client.getTransactions(accessToken, { limit: 5 });
    },
  });

  return (
    <div className="space-y-10">
      <section className="grid items-center gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-10">
        <div className="max-w-3xl space-y-4">
          <SketchTag>
            {user ? 'Your Pebble home' : 'A thoughtful wallet'}
          </SketchTag>
          <h1 className="font-heading text-4xl font-semibold leading-tight sm:text-5xl">
            {user
              ? `Hello, ${user.displayName}.`
              : 'A little more human, one Pebble at a time.'}
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-pencil">
            Send virtual Pebbles, keep up with people, and make every payment
            easier to follow.
          </p>
          {!user && (
            <div className="flex flex-wrap gap-3">
              <Link
                className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                to="/register"
              >
                Create account
              </Link>
              <Link
                className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                to="/login"
              >
                Sign in
              </Link>
            </div>
          )}
        </div>
        <div className="mx-auto w-full max-w-2xl">
          <img
            alt="A buyer and seller exchanging an item through a secure Pebble escrow."
            className="block h-auto w-full"
            height={1530}
            src="/pebble-escrow-hero.webp"
            width={2720}
          />
        </div>
      </section>

      {user && (
        <SketchCard className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-sm text-pencil">Available to spend</p>
            {wallet.data ? (
              <PebbleAmount
                className="mt-2"
                size={36}
                value={
                  BigInt(wallet.data.availableBalance) +
                  BigInt(wallet.data.bonusBalance)
                }
              />
            ) : wallet.isLoading ? (
              <p className="mt-2 text-pencil" role="status">
                Gathering your Pebbles…
              </p>
            ) : (
              <p className="mt-2 text-pencil" role="alert">
                {wallet.error instanceof Error
                  ? wallet.error.message
                  : 'Your wallet could not be loaded.'}
              </p>
            )}
          </div>
          <Link
            className="inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
            to="/wallet"
          >
            View wallet
          </Link>
        </SketchCard>
      )}

      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">
          What would you like to do?
        </h2>
        <ul className="grid gap-4 lg:grid-cols-2">
          {shortcuts.map((shortcut) => (
            <li key={shortcut.to}>
              <Link
                className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                to={user ? shortcut.to : '/login'}
              >
                <SketchCard className="h-full transition-transform hover:-translate-y-0.5">
                  <div className="flex h-full items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-heading text-xl font-semibold">
                        {shortcut.label}
                      </h3>
                      <p className="mt-2 text-pencil">{shortcut.description}</p>
                    </div>
                    <img
                      alt=""
                      className="h-20 w-24 shrink-0 object-contain sm:h-24 sm:w-28"
                      height={768}
                      loading="lazy"
                      src={shortcut.illustration}
                      width={1024}
                    />
                  </div>
                </SketchCard>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {!user && (
        <>
          <section className="grid items-center gap-8 md:grid-cols-2">
            <div className="space-y-4">
              <SketchTag>A clear four-step flow</SketchTag>
              <h2 className="font-heading text-3xl font-semibold">
                How a protected exchange works
              </h2>
              <ol className="grid gap-4 sm:grid-cols-2">
                <li>
                  <p className="font-heading text-xl font-semibold">01</p>
                  <h3 className="font-medium">Agree on the terms</h3>
                  <p className="text-sm text-pencil">
                    Choose the amount, recipient, and what completes the
                    exchange.
                  </p>
                </li>
                <li>
                  <p className="font-heading text-xl font-semibold">02</p>
                  <h3 className="font-medium">Reserve the Pebbles</h3>
                  <p className="text-sm text-pencil">
                    The agreed amount stays reserved while the exchange is
                    underway.
                  </p>
                </li>
                <li>
                  <p className="font-heading text-xl font-semibold">03</p>
                  <h3 className="font-medium">Complete the handover</h3>
                  <p className="text-sm text-pencil">
                    Confirm delivery in person or share inspection evidence.
                  </p>
                </li>
                <li>
                  <p className="font-heading text-xl font-semibold">04</p>
                  <h3 className="font-medium">Confirm and release</h3>
                  <p className="text-sm text-pencil">
                    Release the reserved Pebbles when the agreed conditions are
                    met.
                  </p>
                </li>
              </ol>
            </div>
            <img
              alt="Four illustrated stages: agreeing, reserving Pebbles, delivery, and releasing the payment."
              className="mx-auto block h-auto w-full max-w-xl"
              height={1530}
              loading="lazy"
              src="/pebble-escrow-steps.webp"
              width={2720}
            />
          </section>

          <section className="grid items-center gap-8 md:grid-cols-2">
            <img
              alt="A balanced scale, signed agreement, and secured vault represent neutral escrow."
              className="mx-auto block h-auto w-full max-w-sm"
              height={1752}
              loading="lazy"
              src="/pebble-escrow-trust.webp"
              width={2336}
            />
            <div className="space-y-4">
              <SketchTag>Security, trust, and neutrality</SketchTag>
              <h2 className="font-heading text-3xl font-semibold">
                A clear record for both sides
              </h2>
              <p className="max-w-xl leading-relaxed text-pencil">
                Pebbles remain reserved until the agreed escrow step is
                complete. Both people can follow the status and timeline, with
                inspection evidence available when that option is chosen.
              </p>
            </div>
          </section>

          <section className="grid items-center gap-8 md:grid-cols-2">
            <div className="space-y-4">
              <SketchTag>Who it is for</SketchTag>
              <h2 className="font-heading text-3xl font-semibold">
                One thoughtful flow, many kinds of exchange
              </h2>
              <ul className="space-y-3 text-pencil">
                <li>
                  <span className="font-medium text-ink">
                    Freelancers and agencies
                  </span>{' '}
                  agreeing on work and delivery.
                </li>
                <li>
                  <span className="font-medium text-ink">
                    Higher-value items
                  </span>{' '}
                  where inspection and handover matter.
                </li>
                <li>
                  <span className="font-medium text-ink">
                    Small-business exchanges
                  </span>{' '}
                  with clear terms and delivery steps.
                </li>
              </ul>
            </div>
            <img
              alt="Freelance work, valuable goods, and business deliveries shown as escrow use cases."
              className="mx-auto block h-auto w-full max-w-xl"
              height={1530}
              loading="lazy"
              src="/pebble-use-cases.webp"
              width={2720}
            />
          </section>

          <SketchCard>
            <div className="grid items-center gap-5 md:grid-cols-[1fr_0.9fr]">
              <div className="space-y-4">
                <SketchTag>Ready when you are</SketchTag>
                <h2 className="font-heading text-3xl font-semibold">
                  Start your first protected exchange
                </h2>
                <p className="text-pencil">
                  Create a Pebble account and set the terms before you begin.
                </p>
                <Link
                  className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 font-medium text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  to="/register"
                >
                  Create account
                </Link>
              </div>
              <img
                alt="An open vault releases Pebbles between a buyer and seller after a completed exchange."
                className="mx-auto block h-auto w-full max-w-lg"
                height={1530}
                loading="lazy"
                src="/pebble-escrow-release.webp"
                width={2720}
              />
            </div>
          </SketchCard>
        </>
      )}

      {user && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-2xl font-semibold">
              Recent activity
            </h2>
            <Link
              className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
              to="/transactions"
            >
              Full history
            </Link>
          </div>
          {transactions.isLoading && (
            <p className="text-pencil" role="status">
              Loading recent activity…
            </p>
          )}
          {transactions.error && (
            <p className="text-ink" role="alert">
              {transactions.error.message}
            </p>
          )}
          {transactions.data?.items.length === 0 && (
            <SketchCard>
              <p className="text-pencil">
                No payments yet. Your activity will appear here.
              </p>
            </SketchCard>
          )}
          <ul className="space-y-3">
            {transactions.data?.items.map((item) => (
              <li key={item.id}>
                <SketchCard className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.label}</p>
                    <p className="text-sm text-pencil">
                      {item.counterparty?.displayName ?? 'Pebble'} ·{' '}
                      {new Date(item.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <p className="font-heading text-xl font-semibold tabular-nums">
                    {item.direction === 'INCOMING' ? '+' : '−'}
                    {item.amount}
                  </p>
                </SketchCard>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
