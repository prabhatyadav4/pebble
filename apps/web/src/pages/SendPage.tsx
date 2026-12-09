import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Profile } from '@pebble/shared';
import { phase3Client } from '../api/phase3-client';
import { useAuth } from '../auth/AuthContext';
import { PebbleAmount } from '../design-system/PebbleAmount';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

type SendLocationState = { recipient?: Profile } | null;

export function SendPage() {
  const { accessToken, user } = useAuth();
  const { publicId: routePublicId } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const locationState = location.state as SendLocationState;
  const [recipient, setRecipient] = useState<Profile | null>(
    locationState?.recipient ?? null,
  );
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const scannedUser = useQuery({
    queryKey: ['public-user', accessToken, routePublicId],
    enabled: Boolean(accessToken && routePublicId),
    queryFn: () => {
      if (!accessToken || !routePublicId) {
        throw new Error('Sign in to continue.');
      }
      return phase3Client.getUserByPublicId(accessToken, routePublicId);
    },
  });
  const userSearch = useQuery({
    queryKey: ['user-search', accessToken, debouncedSearch],
    enabled: Boolean(accessToken && debouncedSearch.length >= 3),
    queryFn: () => {
      if (!accessToken) {
        throw new Error('Sign in to search users.');
      }
      return phase3Client.searchUsers(accessToken, debouncedSearch);
    },
  });

  useEffect(() => {
    if (locationState?.recipient) {
      setRecipient(locationState.recipient);
    }
  }, [locationState?.recipient]);

  useEffect(() => {
    if (routePublicId && scannedUser.data) {
      setRecipient(scannedUser.data);
    }
  }, [routePublicId, scannedUser.data]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(searchText.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [searchText]);

  function reviewPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!recipient) {
      setError('Choose a Pebble user first.');
      return;
    }
    if (!/^[1-9]\d{0,18}$/.test(amount)) {
      setError('Enter a whole Pebble amount greater than zero.');
      return;
    }
    if (BigInt(amount) > 9_223_372_036_854_775_807n) {
      setError('That amount is larger than a wallet can hold.');
      return;
    }
    if (!user?.hasPin) {
      setError('Set a transaction PIN before sending Pebbles.');
      return;
    }
    setIdempotencyKey(crypto.randomUUID());
    setDialogOpen(true);
  }

  async function confirmPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !recipient) {
      setError('Your session expired. Please sign in again.');
      return;
    }
    setError(null);
    setIsSending(true);
    try {
      const transfer = await phase3Client.sendTransfer(
        accessToken,
        {
          toUserId: recipient.id,
          amount,
          note: note || undefined,
          pin,
        },
        idempotencyKey,
      );
      setSuccess(
        `You sent ${transfer.amount} Pebbles to ${transfer.counterparty.displayName}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['wallet', accessToken] }),
        queryClient.invalidateQueries({
          queryKey: ['transactions', accessToken],
        }),
      ]);
      setDialogOpen(false);
      setPin('');
      setAmount('');
      setNote('');
      setIdempotencyKey('');
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : 'We could not send those Pebbles.',
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="grid items-center gap-4 sm:grid-cols-[1fr_0.55fr]">
        <div className="space-y-3">
          <SketchTag>Send Pebbles</SketchTag>
          <h1 className="font-heading text-4xl font-semibold">
            A little payment
          </h1>
          <p className="text-pencil">
            Bonus Pebbles are spent first. Your configured daily send limit is
            checked before every payment.
          </p>
        </div>
        <img
          alt="Two people send Pebbles to each other on their phones."
          className="mx-auto block h-auto w-full max-w-xs"
          height={768}
          src="/pebble-send.png"
          width={1024}
        />
      </section>

      {scannedUser.isLoading && (
        <p className="text-pencil" role="status">
          Looking up this Pebble profile…
        </p>
      )}
      {scannedUser.error && (
        <p className="text-ink" role="alert">
          {scannedUser.error.message}
        </p>
      )}
      {error && !dialogOpen && (
        <p className="text-ink" role="alert">
          {error}
          {error.includes('transaction PIN') && (
            <>
              {' '}
              <Link className="underline" to="/set-pin">
                Set your PIN
              </Link>
            </>
          )}
        </p>
      )}
      {success && (
        <SketchCard className="space-y-2" role="status">
          <h2 className="font-heading text-xl font-semibold">Payment sent</h2>
          <p>{success}</p>
          <Link className="underline underline-offset-4" to="/transactions">
            View transaction history
          </Link>
        </SketchCard>
      )}

      <SketchCard className="space-y-5">
        <form className="space-y-5" onSubmit={reviewPayment}>
          <div className="space-y-2">
            <label className="block font-medium" htmlFor="recipient-search">
              Recipient
            </label>
            {recipient ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-shade/50 p-4">
                <div>
                  <p className="font-medium">{recipient.displayName}</p>
                  <p className="text-sm text-pencil">@{recipient.username}</p>
                </div>
                <button
                  className="min-h-11 rounded-lg px-3 text-sm underline underline-offset-4"
                  onClick={() => setRecipient(null)}
                  type="button"
                >
                  Change
                </button>
              </div>
            ) : (
              <>
                <SketchInput
                  autoComplete="off"
                  id="recipient-search"
                  label="Search username"
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Type at least 3 characters"
                  value={searchText}
                />
                {userSearch.isLoading && (
                  <p className="text-sm text-pencil" role="status">
                    Searching…
                  </p>
                )}
                {userSearch.error && (
                  <p className="text-sm text-ink" role="alert">
                    {userSearch.error.message}
                  </p>
                )}
                {userSearch.data && (
                  <ul className="space-y-2">
                    {userSearch.data.map((profile) => (
                      <li key={profile.id}>
                        <button
                          className="w-full rounded-xl border border-pencil/40 p-3 text-left hover:bg-shade/50"
                          onClick={() => {
                            setRecipient(profile);
                            setSearchText('');
                          }}
                          type="button"
                        >
                          <span className="block font-medium">
                            {profile.displayName}
                          </span>
                          <span className="text-sm text-pencil">
                            @{profile.username}
                          </span>
                        </button>
                      </li>
                    ))}
                    {userSearch.data.length === 0 && (
                      <li className="text-sm text-pencil">No users found.</li>
                    )}
                  </ul>
                )}
              </>
            )}
          </div>

          <SketchInput
            inputMode="numeric"
            label="Pebbles to send"
            maxLength={19}
            onChange={(event) => setAmount(event.target.value)}
            pattern="[0-9]*"
            placeholder="0"
            required
            value={amount}
          />
          <div
            aria-label="Pebble amount keypad"
            className="grid max-w-sm grid-cols-3 gap-2"
            role="group"
          >
            {[
              '1',
              '2',
              '3',
              '4',
              '5',
              '6',
              '7',
              '8',
              '9',
              'Clear',
              '0',
              '⌫',
            ].map((key) => (
              <button
                aria-label={
                  key === 'Clear'
                    ? 'Clear amount'
                    : key === '⌫'
                      ? 'Delete last digit'
                      : `Enter ${key}`
                }
                className="min-h-12 rounded-xl border border-pencil/50 bg-paper text-lg font-medium hover:bg-shade"
                key={key}
                onClick={() => {
                  if (key === 'Clear') {
                    setAmount('');
                  } else if (key === '⌫') {
                    setAmount((current) => current.slice(0, -1));
                  } else {
                    setAmount((current) =>
                      current.length < 19 ? `${current}${key}` : current,
                    );
                  }
                }}
                type="button"
              >
                {key}
              </button>
            ))}
          </div>
          {amount && /^[0-9]+$/.test(amount) && (
            <PebbleAmount size={26} value={BigInt(amount)} />
          )}
          <label className="block space-y-2">
            <span className="font-medium">Note (optional)</span>
            <textarea
              className="min-h-24 w-full rounded-xl border border-pencil/50 bg-paper px-4 py-3 focus-visible:outline-2 focus-visible:outline-ink"
              maxLength={280}
              onChange={(event) => setNote(event.target.value)}
              value={note}
            />
          </label>
          <SketchButton className="w-full" type="submit">
            Review payment
          </SketchButton>
        </form>
      </SketchCard>

      {dialogOpen && recipient && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4">
          <form
            aria-labelledby="confirm-payment-title"
            aria-modal="true"
            className="w-full max-w-md space-y-5 rounded-2xl bg-paper p-6 shadow-xl"
            onSubmit={confirmPayment}
            role="dialog"
          >
            <div className="space-y-2">
              <h2
                className="font-heading text-2xl font-semibold"
                id="confirm-payment-title"
              >
                Confirm payment
              </h2>
              <p>
                Send <strong>{amount}</strong> Pebbles to{' '}
                <strong>{recipient.displayName}</strong>?
              </p>
            </div>
            {error && (
              <p className="text-sm text-ink" role="alert">
                {error}
              </p>
            )}
            <SketchInput
              autoComplete="current-password"
              autoFocus
              inputMode="numeric"
              label="Transaction PIN"
              maxLength={6}
              onChange={(event) => setPin(event.target.value)}
              pattern="[0-9]{4,6}"
              required
              type="password"
              value={pin}
            />
            <div className="flex gap-3">
              <SketchButton
                className="flex-1"
                disabled={isSending}
                type="submit"
              >
                {isSending ? 'Sending…' : 'Send Pebbles'}
              </SketchButton>
              <SketchButton
                disabled={isSending}
                onClick={() => {
                  setDialogOpen(false);
                  setError(null);
                  setPin('');
                }}
                variant="secondary"
              >
                Cancel
              </SketchButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
