import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  futureFeaturesClient,
  unavailableFeatureMessage,
} from '../api/future-features-client';
import { useAuth } from '../auth/AuthContext';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function DisputesPage() {
  const { accessToken, user } = useAuth();
  const disputes = useQuery({
    queryKey: ['disputes', accessToken],
    enabled: Boolean(accessToken),
    retry: false,
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to view your disputes.');
      return futureFeaturesClient.disputes.listMine(accessToken);
    },
  });

  if (disputes.isLoading) {
    return <p role="status">Loading your dispute cases…</p>;
  }
  if (disputes.error) {
    return (
      <SketchCard className="space-y-3">
        <h1 className="font-heading text-3xl font-semibold">Dispute support</h1>
        <p role="alert">{unavailableFeatureMessage(disputes.error)}</p>
      </SketchCard>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <SketchTag>Fair resolution</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">
          Your dispute cases
        </h1>
        <p className="max-w-2xl text-pencil">
          Follow the conversation, share relevant details, and review proposed
          resolutions in one place.
        </p>
      </section>

      {disputes.data?.length === 0 && (
        <SketchCard>
          <h2 className="font-heading text-xl font-semibold">No open cases</h2>
          <p className="mt-2 text-pencil">
            If an escrow is disputed, its case and updates will appear here.
          </p>
        </SketchCard>
      )}

      <ul className="grid gap-4 md:grid-cols-2">
        {disputes.data?.map((dispute) => {
          const otherParty =
            dispute.buyer.id === user?.id ? dispute.seller : dispute.buyer;
          return (
            <li key={dispute.id}>
              <SketchCard className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-xl font-semibold">
                      With {otherParty.displayName}
                    </h2>
                    <p className="text-sm text-pencil">
                      {dispute.amount} Pebbles · {dispute.status.toLowerCase()}
                    </p>
                  </div>
                  <span className="rounded-full bg-shade px-3 py-1 text-xs">
                    {dispute.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p className="line-clamp-3 text-sm text-pencil">
                  {dispute.reason}
                </p>
                <Link
                  className="inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink"
                  to={`/disputes/${encodeURIComponent(dispute.id)}`}
                >
                  Open case
                </Link>
              </SketchCard>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
