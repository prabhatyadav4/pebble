import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  futureFeaturesClient,
  unavailableFeatureMessage,
} from '../api/future-features-client';
import { createIdempotencyKey } from '../api/phase3-http';
import { useAuth } from '../auth/AuthContext';
import { PebbleAmount } from '../design-system/PebbleAmount';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function RewardsPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [claimKeys, setClaimKeys] = useState<Record<string, string>>({});
  const rewards = useQuery({
    queryKey: ['rewards', accessToken],
    enabled: Boolean(accessToken),
    retry: false,
    queryFn: () => {
      if (!accessToken) throw new Error('Sign in to explore rewards.');
      return futureFeaturesClient.rewards.getSummary(accessToken);
    },
  });
  const claim = useMutation({
    mutationFn: ({ activityId, key }: { activityId: string; key: string }) => {
      if (!accessToken) throw new Error('Your session expired.');
      return futureFeaturesClient.rewards.claim(accessToken, activityId, key);
    },
    onSuccess: async (result) => {
      setClaimKeys((keys) => {
        const remaining = { ...keys };
        delete remaining[result.activity.id];
        return remaining;
      });
      setNotice('Your reward was added.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rewards', accessToken] }),
        queryClient.invalidateQueries({ queryKey: ['wallet', accessToken] }),
        queryClient.invalidateQueries({
          queryKey: ['transactions', accessToken],
        }),
      ]);
    },
    onError: (error) => setNotice(unavailableFeatureMessage(error)),
  });

  async function shareInviteCode() {
    if (!rewards.data) return;
    const text = `Join me on Pebble. My invite code is ${rewards.data.inviteCode}.`;
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
      }
      setNotice('Your invite message is ready to share.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(
        'Sharing is unavailable on this device. You can copy the code below.',
      );
    }
  }

  if (rewards.isLoading) {
    return <p role="status">Gathering your reward details…</p>;
  }
  if (rewards.error || !rewards.data) {
    return (
      <SketchCard className="space-y-3">
        <h1 className="font-heading text-3xl font-semibold">Earn Pebbles</h1>
        <p role="alert">
          {rewards.error
            ? unavailableFeatureMessage(rewards.error)
            : 'Reward details are not available.'}
        </p>
      </SketchCard>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <SketchTag>Earn Pebbles</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">
          Good things grow
        </h1>
        <p className="text-pencil">
          Invite friends, join small games, and share Pebble. Earned Pebbles
          stay virtual and can only be used in the app.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <SketchCard>
          <p className="text-sm text-pencil">Total Pebbles earned</p>
          <PebbleAmount
            className="mt-3"
            size={32}
            value={BigInt(rewards.data.totalEarned)}
          />
        </SketchCard>
        <SketchCard>
          <p className="text-sm text-pencil">Friends invited</p>
          <p className="mt-3 font-heading text-3xl font-semibold tabular-nums">
            {rewards.data.invitedCount}
          </p>
        </SketchCard>
      </section>

      <SketchCard className="space-y-4">
        <div>
          <h2 className="font-heading text-2xl font-semibold">
            Your invite code
          </h2>
          <p className="mt-1 text-pencil">
            Share it with a friend so they can join Pebble.
          </p>
        </div>
        <p className="break-all rounded-xl bg-shade px-4 py-3 font-heading text-xl font-semibold tracking-wider">
          {rewards.data.inviteCode}
        </p>
        <SketchButton
          onClick={() => void shareInviteCode()}
          variant="secondary"
        >
          Share invite
        </SketchButton>
      </SketchCard>

      <section className="space-y-4">
        <h2 className="font-heading text-2xl font-semibold">Ways to earn</h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {rewards.data.activities.map((activity) => (
            <li key={activity.id}>
              <SketchCard className="flex h-full flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-pencil">
                      {activity.kind.toLowerCase()}
                    </p>
                    <h3 className="mt-1 font-heading text-xl font-semibold">
                      {activity.title}
                    </h3>
                  </div>
                  <PebbleAmount
                    size={20}
                    value={BigInt(activity.rewardAmount)}
                  />
                </div>
                <p className="flex-1 text-sm text-pencil">
                  {activity.description}
                </p>
                <SketchButton
                  disabled={activity.status === 'COMPLETED' || claim.isPending}
                  onClick={() => {
                    setNotice(null);
                    const key =
                      claimKeys[activity.id] ?? createIdempotencyKey();
                    setClaimKeys((keys) => ({
                      ...keys,
                      [activity.id]: key,
                    }));
                    claim.mutate({ activityId: activity.id, key });
                  }}
                  variant={
                    activity.status === 'COMPLETED' ? 'secondary' : 'primary'
                  }
                >
                  {activity.status === 'COMPLETED'
                    ? 'Completed'
                    : claim.isPending
                      ? 'Claiming…'
                      : 'Claim reward'}
                </SketchButton>
              </SketchCard>
            </li>
          ))}
        </ul>
        {rewards.data.activities.length === 0 && (
          <SketchCard>
            <p className="text-pencil">
              No reward activities are available yet.
            </p>
          </SketchCard>
        )}
      </section>

      {notice && (
        <p
          className="rounded-xl bg-shade p-4 text-sm"
          role={claim.isError ? 'alert' : 'status'}
        >
          {notice}
        </p>
      )}
    </div>
  );
}
