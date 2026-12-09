import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { handoverCredentialsSchema } from '@pebble/shared';
import { escrowsClient } from '../api/escrows-client';
import { createIdempotencyKey } from '../api/phase3-http';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

const stepsByMode = {
  SCHEDULED: ['Reserved', 'Scheduled', 'Released'],
  HANDOVER: ['Reserved', 'Delivered', 'Released'],
  INSPECTION: ['Reserved', 'Delivered', 'Inspection', 'Released'],
} as const;

export function EscrowDetailPage() {
  const { accessToken, user } = useAuth();
  const { id } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const escrowQuery = useQuery({
    queryKey: ['escrow', accessToken, id],
    enabled: Boolean(accessToken && id),
    refetchInterval: (query) =>
      query.state.data &&
      ['RESERVED', 'DELIVERED'].includes(query.state.data.status)
        ? 15_000
        : false,
    queryFn: () => {
      if (!accessToken || !id) throw new Error('Sign in to view this escrow.');
      return escrowsClient.get(accessToken, id);
    },
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const action = useMutation({
    mutationFn: async (kind: 'cancel' | 'deliver' | 'confirm') => {
      if (!accessToken || !id) throw new Error('Your session expired.');
      if (kind === 'cancel') {
        return escrowsClient.cancel(accessToken, id, createIdempotencyKey());
      }
      if (kind === 'deliver') {
        return escrowsClient.deliver(accessToken, id, createIdempotencyKey());
      }
      return escrowsClient.confirm(
        accessToken,
        id,
        pin,
        createIdempotencyKey(),
      );
    },
    onSuccess: async () => {
      setError(null);
      setPin('');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['escrow', accessToken, id],
        }),
        queryClient.invalidateQueries({ queryKey: ['escrows', accessToken] }),
        queryClient.invalidateQueries({ queryKey: ['wallet', accessToken] }),
        queryClient.invalidateQueries({
          queryKey: ['transactions', accessToken],
        }),
      ]);
    },
    onError: (actionError) => {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'We could not update this escrow.',
      );
    },
  });

  if (escrowQuery.isLoading) {
    return <p role="status">Loading escrow details…</p>;
  }
  if (escrowQuery.error || !escrowQuery.data) {
    return (
      <div className="space-y-4">
        <p role="alert">
          {escrowQuery.error instanceof Error
            ? escrowQuery.error.message
            : 'Escrow not found.'}
        </p>
        <Link className="underline" to="/pay-later">
          Back to Pay Later
        </Link>
      </div>
    );
  }

  const escrow = escrowQuery.data;
  const routeState = location.state;
  const routeCredentials =
    typeof routeState === 'object' &&
    routeState !== null &&
    'handoverCredentials' in routeState
      ? routeState.handoverCredentials
      : null;
  const parsedHandoverCredentials =
    handoverCredentialsSchema.safeParse(routeCredentials);
  const handoverCredentials = parsedHandoverCredentials.success
    ? parsedHandoverCredentials.data
    : null;
  const isBuyer = escrow.buyerId === user?.id;
  const isSeller = escrow.sellerId === user?.id;
  const isOpen = ['RESERVED', 'DELIVERED', 'DISPUTED'].includes(escrow.status);
  const dueAt =
    escrow.status === 'RESERVED'
      ? escrow.mode === 'SCHEDULED'
        ? escrow.scheduledAt
        : escrow.deliveryDeadline
      : escrow.status === 'DELIVERED'
        ? escrow.inspectionEndsAt
        : null;
  const remainingMs = dueAt
    ? Math.max(0, new Date(dueAt).getTime() - now)
    : null;
  const progressIndex =
    escrow.status === 'RELEASED' || escrow.status === 'RESOLVED'
      ? stepsByMode[escrow.mode].length - 1
      : escrow.status === 'DELIVERED'
        ? escrow.mode === 'INSPECTION'
          ? 2
          : 1
        : 0;
  const canCancel =
    isBuyer &&
    escrow.status === 'RESERVED' &&
    (escrow.mode !== 'SCHEDULED' ||
      !escrow.cancellationCutoffAt ||
      new Date(escrow.cancellationCutoffAt).getTime() > now);
  const canDeliver =
    isSeller && escrow.status === 'RESERVED' && escrow.mode === 'INSPECTION';
  const canConfirm =
    isBuyer && escrow.status === 'DELIVERED' && escrow.mode === 'INSPECTION';

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.mutate('confirm');
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-3">
        <SketchTag>{escrow.mode.toLowerCase()} escrow</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">
          Pebbles held with care
        </h1>
        <p className="text-pencil">
          {isBuyer
            ? `For ${escrow.seller.displayName}`
            : `From ${escrow.buyer.displayName}`}
          {' · '}
          {escrow.amount} Pebbles
        </p>
      </section>

      <SketchCard className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-2xl font-semibold">
              {escrow.status.replaceAll('_', ' ').toLowerCase()}
            </h2>
            <p className="mt-1 text-sm text-pencil">
              {escrow.mode === 'SCHEDULED'
                ? `Release date: ${new Date(escrow.scheduledAt!).toLocaleString()}`
                : `Delivery deadline: ${new Date(escrow.deliveryDeadline!).toLocaleString()}`}
            </p>
          </div>
          <span className="rounded-full bg-shade px-3 py-1 text-sm">
            {escrow.mode.toLowerCase()}
          </span>
        </div>

        <ol aria-label="Escrow progress" className="grid gap-3 sm:grid-cols-4">
          {stepsByMode[escrow.mode].map((step, index) => {
            const complete = index <= progressIndex;
            return (
              <li
                aria-current={index === progressIndex ? 'step' : undefined}
                className={`rounded-xl border p-3 text-center text-sm ${
                  complete
                    ? 'border-ink bg-shade text-ink'
                    : 'border-pencil/30 text-pencil'
                }`}
                key={step}
              >
                <span className="mr-2" aria-hidden="true">
                  {complete ? '✓' : '○'}
                </span>
                {step}
              </li>
            );
          })}
        </ol>

        {remainingMs !== null && isOpen && (
          <p className="rounded-xl bg-shade/60 p-4 text-sm" role="timer">
            {remainingMs === 0
              ? 'The timer has ended. The escrow will update automatically.'
              : `${escrow.status === 'DELIVERED' ? 'Inspection ends' : escrow.mode === 'SCHEDULED' ? 'Automatic release' : 'Delivery due'} in ${formatDuration(remainingMs)}`}
          </p>
        )}

        <div className="rounded-xl border border-pencil/30 p-4">
          <h3 className="font-medium">Release fee</h3>
          <p className="mt-1 text-pencil">
            {escrow.feeAmount} Pebbles are deducted from the seller’s payout and
            burned. This exact quote was set when the escrow was reserved.
          </p>
          <p className="mt-1 text-sm text-pencil">
            Seller receives {BigInt(escrow.amount) - BigInt(escrow.feeAmount)}{' '}
            Pebbles on full release.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="font-medium">Terms</h3>
          <p className="whitespace-pre-wrap text-pencil">{escrow.terms}</p>
        </div>

        {escrow.cancellationCutoffAt && escrow.status === 'RESERVED' && (
          <p className="text-sm text-pencil">
            Buyer cancellation cutoff:{' '}
            {new Date(escrow.cancellationCutoffAt).toLocaleString()}
          </p>
        )}
      </SketchCard>

      {isBuyer && escrow.mode === 'HANDOVER' && handoverCredentials && (
        <SketchCard className="space-y-4">
          <h2 className="font-heading text-xl font-semibold">
            Your one-time handover code
          </h2>
          <p className="text-sm text-pencil">
            Show this QR or PIN to the seller. It is displayed only once; keep
            it private until handover.
          </p>
          <div className="mx-auto w-fit rounded-2xl bg-white p-4">
            <QRCodeSVG
              aria-label="One-time handover QR code"
              bgColor="#ffffff"
              fgColor="#222222"
              includeMargin
              level="M"
              size={220}
              value={`${window.location.origin}/handover/${encodeURIComponent(escrow.id)}#${encodeURIComponent(handoverCredentials.token)}`}
            />
          </div>
          <p className="text-center font-heading text-3xl font-semibold tracking-[0.3em]">
            {handoverCredentials.pin}
          </p>
          <p className="text-center text-xs text-pencil">
            Expires {new Date(handoverCredentials.expiresAt).toLocaleString()}
          </p>
        </SketchCard>
      )}

      {error && (
        <p className="rounded-xl bg-shade p-4 text-ink" role="alert">
          {error}
          {error.includes('PIN') && (
            <>
              {' '}
              <Link className="underline" to="/set-pin">
                Set your PIN
              </Link>
            </>
          )}
        </p>
      )}

      {escrow.status === 'DISPUTED' && (isBuyer || isSeller) && (
        <SketchCard className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">
            This escrow is under dispute review
          </h2>
          <p className="text-pencil">
            Open the dispute center to follow updates and review the next steps.
          </p>
          <Link
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            to="/disputes"
          >
            Open dispute center
          </Link>
        </SketchCard>
      )}

      {(canCancel || canDeliver || canConfirm) && (
        <SketchCard className="space-y-4">
          <h2 className="font-heading text-xl font-semibold">Next step</h2>
          {canCancel && (
            <SketchButton
              disabled={action.isPending}
              onClick={() => action.mutate('cancel')}
              variant="secondary"
            >
              Cancel and refund
            </SketchButton>
          )}
          {canDeliver && (
            <SketchButton
              disabled={action.isPending}
              onClick={() => action.mutate('deliver')}
            >
              Mark delivered
            </SketchButton>
          )}
          {canConfirm && (
            <form className="space-y-4" onSubmit={confirm}>
              <p className="text-pencil">
                Approve the handover to release Pebbles to the seller.
              </p>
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
              <SketchButton disabled={action.isPending} type="submit">
                {action.isPending ? 'Releasing…' : 'Approve and release'}
              </SketchButton>
            </form>
          )}
        </SketchCard>
      )}

      {escrow.mode === 'INSPECTION' &&
        escrow.status === 'DELIVERED' &&
        (isBuyer || isSeller) && (
          <Link
            className="inline-flex min-h-11 items-center rounded-full border border-ink px-5 font-medium underline-offset-4 hover:bg-shade hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            to={`/inspection/${encodeURIComponent(escrow.id)}`}
          >
            Open secure inspection
          </Link>
        )}

      <SketchCard className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Escrow timeline</h2>
        {escrow.events.length === 0 ? (
          <p className="text-sm text-pencil">No updates yet.</p>
        ) : (
          <ol className="space-y-3">
            {escrow.events.map((event) => (
              <li className="border-l-2 border-pencil/40 pl-4" key={event.id}>
                <p className="font-medium">
                  {event.fromStatus
                    ? `${event.fromStatus.toLowerCase()} → ${event.toStatus.toLowerCase()}`
                    : event.toStatus.toLowerCase()}
                </p>
                <p className="text-sm text-pencil">{event.reason}</p>
                <p className="text-xs text-pencil">
                  {event.actorName ?? 'Pebble system'} ·{' '}
                  {new Date(event.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ol>
        )}
      </SketchCard>

      <Link
        className="inline-flex min-h-11 items-center underline underline-offset-4"
        to="/pay-later"
      >
        Back to Pay Later
      </Link>
    </div>
  );
}

function formatDuration(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1_000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return [
    ...(days > 0 ? [`${days}d`] : []),
    `${hours}h`,
    `${minutes}m`,
    `${seconds}s`,
  ].join(' ');
}
