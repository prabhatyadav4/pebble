import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DisputeProposalInput } from '@pebble/shared';
import {
  futureFeaturesClient,
  unavailableFeatureMessage,
} from '../api/future-features-client';
import { createIdempotencyKey } from '../api/phase3-http';
import { useAuth } from '../auth/AuthContext';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

export function DisputeDetailPage() {
  const { accessToken, user } = useAuth();
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [resolution, setResolution] = useState<'REFUND' | 'RELEASE' | 'SPLIT'>(
    'REFUND',
  );
  const [buyerPercent, setBuyerPercent] = useState('50');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [proposalKeys, setProposalKeys] = useState<Record<string, string>>({});

  const dispute = useQuery({
    queryKey: ['dispute', accessToken, id],
    enabled: Boolean(accessToken && id),
    retry: false,
    queryFn: () => {
      if (!accessToken || !id) throw new Error('Choose a dispute case.');
      return futureFeaturesClient.disputes.getMine(accessToken, id);
    },
  });

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dispute', accessToken, id] }),
      queryClient.invalidateQueries({ queryKey: ['disputes', accessToken] }),
    ]);
  }

  const sendMessage = useMutation({
    mutationFn: () => {
      if (!accessToken || !id) throw new Error('Your session expired.');
      return futureFeaturesClient.disputes.sendMessage(
        accessToken,
        id,
        message,
      );
    },
    onSuccess: async () => {
      setMessage('');
      setNotice('Your message was added to the case.');
      await refresh();
    },
    onError: (error) => setNotice(unavailableFeatureMessage(error)),
  });
  const submitProposal = useMutation({
    mutationFn: () => {
      if (!accessToken || !id) throw new Error('Your session expired.');
      const input: DisputeProposalInput = {
        resolution,
        reason,
        ...(resolution === 'SPLIT'
          ? { buyerPercent: Number(buyerPercent) }
          : {}),
      };
      return futureFeaturesClient.disputes.propose(accessToken, id, input);
    },
    onSuccess: async () => {
      setReason('');
      setNotice('Your resolution proposal was submitted.');
      await refresh();
    },
    onError: (error) => setNotice(unavailableFeatureMessage(error)),
  });
  const respondToProposal = useMutation({
    mutationFn: ({
      proposalId,
      decision,
      key,
    }: {
      proposalId: string;
      decision: 'ACCEPT' | 'REJECT';
      key: string;
    }) => {
      if (!accessToken || !id) throw new Error('Your session expired.');
      return futureFeaturesClient.disputes.respondToProposal(
        accessToken,
        id,
        proposalId,
        decision,
        key,
      );
    },
    onSuccess: async () => {
      setNotice('Your response was recorded.');
      await refresh();
    },
    onError: (error) => setNotice(unavailableFeatureMessage(error)),
  });

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    sendMessage.mutate();
  }

  function submitResolution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    submitProposal.mutate();
  }

  function respond(proposalId: string, decision: 'ACCEPT' | 'REJECT') {
    const keyId = `${proposalId}:${decision}`;
    const key = proposalKeys[keyId] ?? createIdempotencyKey();
    setProposalKeys((keys) => ({ ...keys, [keyId]: key }));
    respondToProposal.mutate({ proposalId, decision, key });
  }

  if (dispute.isLoading) {
    return <p role="status">Loading dispute details…</p>;
  }
  if (dispute.error || !dispute.data) {
    return (
      <SketchCard className="space-y-3">
        <p role="alert">
          {dispute.error
            ? unavailableFeatureMessage(dispute.error)
            : 'This dispute could not be found.'}
        </p>
        <Link className="underline" to="/disputes">
          Back to disputes
        </Link>
      </SketchCard>
    );
  }

  const current = dispute.data;
  const open = current.status !== 'RESOLVED';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-3">
        <SketchTag>{current.status.replaceAll('_', ' ')}</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Dispute case</h1>
        <p className="text-pencil">
          {current.amount} Pebbles · Escrow {current.escrowId}
        </p>
      </section>

      <SketchCard className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Case summary</h2>
        <p className="whitespace-pre-wrap">{current.reason}</p>
        <p className="text-sm text-pencil">
          Buyer: {current.buyer.displayName} · Seller:{' '}
          {current.seller.displayName}
        </p>
        <p className="text-sm text-pencil">
          Opened {new Date(current.createdAt).toLocaleString()}
        </p>
        <Link
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          to={`/escrows/${encodeURIComponent(current.escrowId)}`}
        >
          View escrow
        </Link>
      </SketchCard>

      <SketchCard className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">Conversation</h2>
        {current.messages.length === 0 ? (
          <p className="text-pencil">No messages in this case yet.</p>
        ) : (
          <ol className="space-y-3">
            {current.messages.map((item) => (
              <li className="rounded-xl bg-shade/50 p-4" key={item.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-medium">{item.authorName}</p>
                  <time
                    className="text-xs text-pencil"
                    dateTime={item.createdAt}
                  >
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </div>
                <p className="mt-2 whitespace-pre-wrap">{item.body}</p>
              </li>
            ))}
          </ol>
        )}
        {open && (
          <form className="space-y-3" onSubmit={submitMessage}>
            <label className="block space-y-2">
              <span className="font-medium">Add a message</span>
              <textarea
                className="min-h-24 w-full rounded-xl border border-pencil/50 bg-paper px-4 py-3 focus-visible:outline-2 focus-visible:outline-ink"
                maxLength={2000}
                onChange={(event) => setMessage(event.target.value)}
                required
                value={message}
              />
            </label>
            <SketchButton disabled={sendMessage.isPending} type="submit">
              {sendMessage.isPending ? 'Sending…' : 'Send message'}
            </SketchButton>
          </form>
        )}
      </SketchCard>

      <SketchCard className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">
          Resolution proposals
        </h2>
        {current.proposals.length === 0 ? (
          <p className="text-pencil">No proposals have been made yet.</p>
        ) : (
          <ul className="space-y-3">
            {current.proposals.map((proposal) => (
              <li
                className="rounded-xl border border-pencil/30 p-4"
                key={proposal.id}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {proposal.resolution.toLowerCase()}
                    {proposal.resolution === 'SPLIT'
                      ? ` · ${proposal.buyerPercent}% to buyer`
                      : ''}
                  </p>
                  <span className="text-xs text-pencil">
                    {proposal.status.toLowerCase()}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {proposal.reason}
                </p>
                {open &&
                  proposal.status === 'PENDING' &&
                  proposal.authorId !== user?.id && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <SketchButton
                        disabled={respondToProposal.isPending}
                        onClick={() => respond(proposal.id, 'ACCEPT')}
                      >
                        Accept proposal
                      </SketchButton>
                      <SketchButton
                        disabled={respondToProposal.isPending}
                        onClick={() => respond(proposal.id, 'REJECT')}
                        variant="secondary"
                      >
                        Decline
                      </SketchButton>
                    </div>
                  )}
              </li>
            ))}
          </ul>
        )}
        {open && (
          <form
            className="space-y-4 border-t border-shade pt-4"
            onSubmit={submitResolution}
          >
            <h3 className="font-heading text-xl font-semibold">
              Make a proposal
            </h3>
            <label className="block space-y-2">
              <span className="font-medium">Suggested outcome</span>
              <select
                className="min-h-12 w-full rounded-xl border border-pencil/50 bg-paper px-4"
                onChange={(event) => {
                  if (
                    event.target.value === 'REFUND' ||
                    event.target.value === 'RELEASE' ||
                    event.target.value === 'SPLIT'
                  ) {
                    setResolution(event.target.value);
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
                onChange={(event) => setBuyerPercent(event.target.value)}
                required
                type="number"
                value={buyerPercent}
              />
            )}
            <label className="block space-y-2">
              <span className="font-medium">Reason for your proposal</span>
              <textarea
                className="min-h-24 w-full rounded-xl border border-pencil/50 bg-paper px-4 py-3 focus-visible:outline-2 focus-visible:outline-ink"
                maxLength={2000}
                onChange={(event) => setReason(event.target.value)}
                required
                value={reason}
              />
            </label>
            <SketchButton disabled={submitProposal.isPending} type="submit">
              {submitProposal.isPending ? 'Submitting…' : 'Submit proposal'}
            </SketchButton>
          </form>
        )}
      </SketchCard>

      {notice && (
        <p className="rounded-xl bg-shade p-4" role="status">
          {notice}
        </p>
      )}
      <Link
        className="inline-flex min-h-11 items-center underline"
        to="/disputes"
      >
        Back to disputes
      </Link>
    </div>
  );
}
