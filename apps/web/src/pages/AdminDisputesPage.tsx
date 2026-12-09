import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  futureFeaturesClient,
  unavailableFeatureMessage,
} from '../api/future-features-client';
import { createIdempotencyKey } from '../api/phase3-http';
import { useAuth } from '../auth/AuthContext';
import type { DisputeStatus } from '@pebble/shared';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

const disputeStatuses: DisputeStatus[] = [
  'OPEN',
  'NEGOTIATING',
  'UNDER_REVIEW',
  'RESOLVED',
];

export function AdminDisputesPage() {
  const { accessToken } = useAuth();
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<DisputeStatus | ''>('');
  const [resolution, setResolution] = useState<'REFUND' | 'RELEASE' | 'SPLIT'>(
    'REFUND',
  );
  const [buyerPercent, setBuyerPercent] = useState('50');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const queue = useQuery({
    queryKey: ['admin-disputes', accessToken, status],
    enabled: Boolean(accessToken && !id),
    retry: false,
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in as an administrator.');
      return futureFeaturesClient.adminDisputes.list(
        accessToken,
        status || undefined,
      );
    },
  });
  const selected = useQuery({
    queryKey: ['admin-dispute', accessToken, id],
    enabled: Boolean(accessToken && id),
    retry: false,
    queryFn: () => {
      if (!accessToken || !id) throw new Error('Choose a dispute case.');
      return futureFeaturesClient.adminDisputes.get(accessToken, id);
    },
  });

  const resolve = useMutation({
    mutationFn: () => {
      if (!accessToken || !id) throw new Error('Your session expired.');
      const key = idempotencyKey || createIdempotencyKey();
      if (!idempotencyKey) setIdempotencyKey(key);
      return futureFeaturesClient.adminDisputes.resolve(
        accessToken,
        id,
        {
          resolution,
          reason: reason.trim(),
          ...(resolution === 'SPLIT'
            ? { buyerPercent: Number(buyerPercent) }
            : {}),
        },
        key,
      );
    },
    onSuccess: async () => {
      setReason('');
      setIdempotencyKey('');
      setNotice('The case resolution was recorded.');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['admin-dispute', accessToken, id],
        }),
        queryClient.invalidateQueries({
          queryKey: ['admin-disputes', accessToken],
        }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['escrows'] }),
      ]);
    },
    onError: (error) => setNotice(unavailableFeatureMessage(error)),
  });

  function submitResolution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    resolve.mutate();
  }

  if (!id) {
    if (queue.isLoading) return <p role="status">Loading dispute queue…</p>;
    if (queue.error) {
      return (
        <SketchCard className="space-y-3">
          <h1 className="font-heading text-3xl font-semibold">
            Dispute review
          </h1>
          <p role="alert">{unavailableFeatureMessage(queue.error)}</p>
        </SketchCard>
      );
    }

    return (
      <div className="space-y-6">
        <section className="space-y-3">
          <SketchTag>Administrator</SketchTag>
          <h1 className="font-heading text-4xl font-semibold">
            Dispute review
          </h1>
          <p className="text-pencil">
            Review evidence and case history before recording a final outcome.
          </p>
        </section>
        <label className="block max-w-sm space-y-2">
          <span className="font-medium">Filter by status</span>
          <select
            className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-4"
            onChange={(event) => {
              const next = event.target.value;
              setStatus(disputeStatuses.find((value) => value === next) ?? '');
            }}
            value={status}
          >
            <option value="">All statuses</option>
            {disputeStatuses.map((value) => (
              <option key={value} value={value}>
                {value.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        {queue.data?.length === 0 && (
          <SketchCard>
            <p className="text-pencil">No cases match this filter.</p>
          </SketchCard>
        )}
        <ul className="space-y-3">
          {queue.data?.map((dispute) => (
            <li key={dispute.id}>
              <SketchCard className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-heading text-xl font-semibold">
                    {dispute.buyer.displayName} · {dispute.seller.displayName}
                  </p>
                  <p className="text-sm text-pencil">
                    {dispute.amount} Pebbles · {dispute.status.toLowerCase()} ·{' '}
                    {new Date(dispute.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <Link
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                  to={`/admin/disputes/${encodeURIComponent(dispute.id)}`}
                >
                  Review case
                </Link>
              </SketchCard>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (selected.isLoading) {
    return <p role="status">Loading case review…</p>;
  }
  if (selected.error || !selected.data) {
    return (
      <SketchCard className="space-y-3">
        <p role="alert">
          {selected.error
            ? unavailableFeatureMessage(selected.error)
            : 'This case could not be found.'}
        </p>
        <Link className="underline" to="/admin/disputes">
          Back to the queue
        </Link>
      </SketchCard>
    );
  }

  const dispute = selected.data;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-3">
        <SketchTag>{dispute.status.replaceAll('_', ' ')}</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Review case</h1>
        <p className="text-pencil">
          {dispute.buyer.displayName} · {dispute.seller.displayName} ·{' '}
          {dispute.amount} Pebbles
        </p>
      </section>
      <SketchCard className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Dispute reason</h2>
        <p className="whitespace-pre-wrap">{dispute.reason}</p>
        <p className="text-sm text-pencil">Escrow ID: {dispute.escrowId}</p>
        <Link
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          to={`/escrows/${encodeURIComponent(dispute.escrowId)}`}
        >
          View escrow
        </Link>
      </SketchCard>

      <SketchCard className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">Case history</h2>
        <ol className="space-y-3">
          {dispute.messages.map((item) => (
            <li className="rounded-xl bg-shade/50 p-4" key={item.id}>
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-medium">{item.authorName}</p>
                <time className="text-xs text-pencil" dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString()}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap">{item.body}</p>
            </li>
          ))}
          {dispute.proposals.map((proposal) => (
            <li
              className="rounded-xl border border-pencil/30 p-4"
              key={proposal.id}
            >
              <p className="font-medium">
                Proposal: {proposal.resolution.toLowerCase()}
                {proposal.resolution === 'SPLIT'
                  ? ` · ${proposal.buyerPercent}% to buyer`
                  : ''}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm">
                {proposal.reason}
              </p>
              <p className="mt-1 text-xs text-pencil">
                {proposal.status.toLowerCase()}
              </p>
            </li>
          ))}
          {dispute.messages.length === 0 && dispute.proposals.length === 0 && (
            <li className="text-pencil">No discussion has been recorded.</li>
          )}
        </ol>
      </SketchCard>

      {dispute.status !== 'RESOLVED' && (
        <SketchCard className="space-y-4">
          <h2 className="font-heading text-2xl font-semibold">
            Record final outcome
          </h2>
          <p className="text-sm text-pencil">
            Final resolution moves escrowed Pebbles. Confirm the outcome and
            provide a clear reason; this action is submitted with an idempotency
            key.
          </p>
          <form className="space-y-4" onSubmit={submitResolution}>
            <label className="block space-y-2">
              <span className="font-medium">Outcome</span>
              <select
                className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-4"
                onChange={(event) => {
                  if (
                    event.target.value === 'REFUND' ||
                    event.target.value === 'RELEASE' ||
                    event.target.value === 'SPLIT'
                  ) {
                    setResolution(event.target.value);
                    setIdempotencyKey('');
                  }
                }}
                value={resolution}
              >
                <option value="REFUND">Refund buyer</option>
                <option value="RELEASE">Release to seller</option>
                <option value="SPLIT">Split between both</option>
              </select>
            </label>
            {resolution === 'SPLIT' && (
              <SketchInput
                inputMode="numeric"
                label="Percent to buyer (0–100)"
                max="100"
                min="0"
                onChange={(event) => {
                  setBuyerPercent(event.target.value);
                  setIdempotencyKey('');
                }}
                required
                type="number"
                value={buyerPercent}
              />
            )}
            <label className="block space-y-2">
              <span className="font-medium">Decision reason</span>
              <textarea
                className="min-h-28 w-full rounded-xl border border-pencil/50 bg-paper px-4 py-3 focus-visible:outline-2 focus-visible:outline-ink"
                maxLength={2000}
                onChange={(event) => {
                  setReason(event.target.value);
                  setIdempotencyKey('');
                }}
                required
                value={reason}
              />
            </label>
            <SketchButton disabled={resolve.isPending} type="submit">
              {resolve.isPending ? 'Recording…' : 'Record resolution'}
            </SketchButton>
          </form>
        </SketchCard>
      )}
      {notice && (
        <p
          className="rounded-xl bg-shade p-4"
          role={resolve.isError ? 'alert' : 'status'}
        >
          {notice}
        </p>
      )}
      <Link
        className="inline-flex min-h-11 items-center underline"
        to="/admin/disputes"
      >
        Back to the queue
      </Link>
    </div>
  );
}
