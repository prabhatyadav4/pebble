import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Profile } from '@pebble/shared';
import { phase3Client } from '../api/phase3-client';
import { escrowsClient } from '../api/escrows-client';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

type EscrowMode = 'SCHEDULED' | 'HANDOVER' | 'INSPECTION';

export function PayLaterPage() {
  const { accessToken, user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [mode, setMode] = useState<EscrowMode>('HANDOVER');
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [receiver, setReceiver] = useState<Profile | null>(null);
  const [amount, setAmount] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [deliveryDeadline, setDeliveryDeadline] = useState('');
  const [terms, setTerms] = useState('');
  const [pin, setPin] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const escrows = useQuery({
    queryKey: ['escrows', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to view your escrows.');
      return escrowsClient.list(accessToken);
    },
  });
  const userSearch = useQuery({
    queryKey: ['user-search', accessToken, debouncedSearch],
    enabled: Boolean(accessToken && debouncedSearch.length >= 3),
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to search users.');
      return phase3Client.searchUsers(accessToken, debouncedSearch);
    },
  });

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(searchText.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const createEscrow = useMutation({
    mutationFn: (key: string) => {
      if (!accessToken || !receiver) {
        throw new Error('Choose a receiver before creating an escrow.');
      }
      if (!/^[1-9]\d{0,18}$/.test(amount)) {
        throw new Error('Enter a whole Pebble amount greater than zero.');
      }
      if (BigInt(amount) > 9_223_372_036_854_775_807n) {
        throw new Error('That amount is larger than a wallet can hold.');
      }
      const deadlineInput =
        mode === 'SCHEDULED' ? scheduledAt : deliveryDeadline;
      const deadlineTimestamp = Date.parse(deadlineInput);
      if (
        !Number.isFinite(deadlineTimestamp) ||
        deadlineTimestamp <= Date.now()
      ) {
        throw new Error('Choose a valid future date and time.');
      }
      return escrowsClient.create(
        accessToken,
        {
          toUserId: receiver.id,
          mode,
          amount,
          ...(mode === 'SCHEDULED'
            ? { scheduledAt: new Date(scheduledAt).toISOString() }
            : { deliveryDeadline: new Date(deliveryDeadline).toISOString() }),
          terms,
          pin,
        },
        key,
      );
    },
    onSuccess: async (created) => {
      setError(null);
      setReceiver(null);
      setAmount('');
      setScheduledAt('');
      setDeliveryDeadline('');
      setTerms('');
      setPin('');
      setIdempotencyKey('');
      await queryClient.invalidateQueries({
        queryKey: ['escrows', accessToken],
      });
      await queryClient.invalidateQueries({
        queryKey: ['wallet', accessToken],
      });
      navigate(`/escrows/${encodeURIComponent(created.id)}`, {
        state: { handoverCredentials: created.handoverCredentials },
      });
    },
    onError: (createError) => {
      setError(
        createError instanceof Error
          ? createError.message
          : 'We could not create that escrow.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    createEscrow.mutate(key);
  }

  if (!accessToken) {
    return <p role="status">Sign in to create and view escrows.</p>;
  }

  return (
    <div className="space-y-8">
      <section className="grid items-center gap-5 sm:grid-cols-[1fr_0.65fr]">
        <div className="space-y-3">
          <SketchTag>Pay Later</SketchTag>
          <h1 className="font-heading text-4xl font-semibold">
            A promise held safely
          </h1>
          <p className="max-w-2xl text-pencil">
            Reserve Pebbles until a scheduled date, a handover, or an inspection
            is complete. Bonus Pebbles are used before available Pebbles.
          </p>
        </div>
        <img
          alt="A buyer and seller arrange a delivery while Pebbles are held securely."
          className="mx-auto block h-auto w-full max-w-sm"
          height={768}
          src="/pebble-pay-later.png"
          width={1024}
        />
      </section>

      <SketchCard>
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <img
            alt=""
            className="h-auto w-32 shrink-0 sm:w-36"
            height={2048}
            loading="lazy"
            src="/pebble-fee-transparency.webp"
            width={2048}
          />
          <div className="space-y-2">
            <h2 className="font-heading text-xl font-semibold">
              Clear escrow fees
            </h2>
            <p className="text-sm text-pencil">
              The default fee is 1% (minimum 1 Pebble), taken from the seller’s
              payout only when an escrow releases. The exact fee appears in the
              escrow details.
            </p>
          </div>
        </div>
      </SketchCard>

      <SketchCard className="space-y-5">
        <h2 className="font-heading text-2xl font-semibold">
          Create an escrow
        </h2>
        {error && (
          <p className="rounded-xl bg-shade p-4 text-ink" role="alert">
            {error}
            {!user?.hasPin && error.includes('PIN') && (
              <>
                {' '}
                <Link className="underline" to="/set-pin">
                  Set your PIN
                </Link>
              </>
            )}
          </p>
        )}
        <form className="space-y-5" onSubmit={submit}>
          <div className="space-y-2">
            <label className="block font-medium" htmlFor="escrow-receiver">
              Receiver
            </label>
            {receiver ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-shade/50 p-4">
                <div>
                  <p className="font-medium">{receiver.displayName}</p>
                  <p className="text-sm text-pencil">@{receiver.username}</p>
                </div>
                <button
                  className="min-h-11 rounded-lg px-3 text-sm underline underline-offset-4"
                  onClick={() => setReceiver(null)}
                  type="button"
                >
                  Change
                </button>
              </div>
            ) : (
              <>
                <SketchInput
                  autoComplete="off"
                  id="escrow-receiver"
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
                            setReceiver(profile);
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

          <label className="block space-y-2">
            <span className="font-medium">Escrow mode</span>
            <select
              className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-4"
              onChange={(event) => {
                const nextMode = event.target.value;
                if (
                  nextMode === 'SCHEDULED' ||
                  nextMode === 'HANDOVER' ||
                  nextMode === 'INSPECTION'
                ) {
                  setMode(nextMode);
                }
              }}
              value={mode}
            >
              <option value="SCHEDULED">Scheduled release</option>
              <option value="HANDOVER">Handover confirmation</option>
              <option value="INSPECTION">Inspection window</option>
            </select>
          </label>

          <SketchInput
            inputMode="numeric"
            label="Pebbles to reserve"
            maxLength={19}
            onChange={(event) => setAmount(event.target.value)}
            pattern="[0-9]*"
            required
            value={amount}
          />

          {mode === 'SCHEDULED' ? (
            <SketchInput
              label="Automatic release date and time"
              onChange={(event) => setScheduledAt(event.target.value)}
              required
              type="datetime-local"
              value={scheduledAt}
            />
          ) : (
            <SketchInput
              label="Seller delivery deadline"
              onChange={(event) => setDeliveryDeadline(event.target.value)}
              required
              type="datetime-local"
              value={deliveryDeadline}
            />
          )}

          <label className="block space-y-2">
            <span className="font-medium">Terms</span>
            <textarea
              className="min-h-28 w-full rounded-xl border border-pencil/50 bg-paper px-4 py-3"
              maxLength={2000}
              onChange={(event) => setTerms(event.target.value)}
              required
              value={terms}
            />
          </label>

          <SketchInput
            autoComplete="current-password"
            inputMode="numeric"
            label="Transaction PIN"
            maxLength={6}
            onChange={(event) => setPin(event.target.value)}
            pattern="[0-9]{4,6}"
            required
            type="password"
            value={pin}
          />
          <SketchButton
            className="w-full"
            disabled={createEscrow.isPending}
            type="submit"
          >
            {createEscrow.isPending ? 'Reserving…' : 'Review and reserve'}
          </SketchButton>
        </form>
      </SketchCard>

      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">Your escrows</h2>
        {escrows.isLoading && (
          <p className="text-pencil" role="status">
            Loading escrows…
          </p>
        )}
        {escrows.error && (
          <p className="text-ink" role="alert">
            {escrows.error.message}
          </p>
        )}
        {escrows.data?.length === 0 && (
          <SketchCard>
            <p className="text-pencil">No escrows yet.</p>
          </SketchCard>
        )}
        <ul className="grid gap-4 md:grid-cols-2">
          {escrows.data?.map((escrow) => (
            <li key={escrow.id}>
              <SketchCard className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-heading text-xl font-semibold">
                      {escrow.buyerId === user?.id
                        ? escrow.seller.displayName
                        : escrow.buyer.displayName}
                    </p>
                    <p className="text-sm text-pencil">
                      {escrow.amount} Pebbles · {escrow.mode.toLowerCase()}
                    </p>
                  </div>
                  <span className="rounded-full bg-shade px-3 py-1 text-xs">
                    {escrow.status.toLowerCase()}
                  </span>
                </div>
                <Link
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                  to={`/escrows/${encodeURIComponent(escrow.id)}`}
                >
                  View escrow
                </Link>
              </SketchCard>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
