import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  RewardGameId,
  RewardGameResult,
  RewardGameRun,
} from '@pebble/shared';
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
import { RewardGame } from './RewardGame';

function RewardsIntro() {
  return (
    <section className="grid items-center gap-5 sm:grid-cols-[1fr_0.7fr]">
      <div className="space-y-3">
        <SketchTag>Earn Pebbles</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">Play and earn</h1>
        <p className="text-pencil">
          Complete a game round for 10 bonus Pebbles. You can earn up to 500
          Pebbles per UTC day. Pebbles are virtual and stay in the app.
        </p>
      </div>
      <img
        alt="A player earns Pebbles through rewards and gifts."
        className="mx-auto block h-auto w-full max-w-sm"
        height={768}
        src="/pebble-earn.png"
        width={1024}
      />
    </section>
  );
}

export function RewardsPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<RewardGameRun | null>(null);
  const [completedResult, setCompletedResult] =
    useState<RewardGameResult | null>(null);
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
  const start = useMutation({
    mutationFn: (gameId: RewardGameId) => {
      if (!accessToken) throw new Error('Your session expired.');
      return futureFeaturesClient.rewards.startGame(accessToken, gameId);
    },
    onSuccess: (run) => {
      setActiveRun(run);
      setCompletedResult(null);
      setNotice(null);
    },
    onError: (error) => setNotice(unavailableFeatureMessage(error)),
  });
  const claim = useMutation({
    mutationFn: ({
      gameId,
      runId,
      result,
      key,
    }: {
      gameId: RewardGameId;
      runId: string;
      result: RewardGameResult;
      key: string;
    }) => {
      if (!accessToken) throw new Error('Your session expired.');
      return futureFeaturesClient.rewards.claim(
        accessToken,
        gameId,
        { runId, result },
        key,
      );
    },
    onSuccess: async (_result, variables) => {
      setClaimKeys((keys) => {
        const remaining = { ...keys };
        delete remaining[variables.runId];
        return remaining;
      });
      setActiveRun(null);
      setCompletedResult(null);
      setNotice('10 Pebbles were added to your bonus balance.');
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

  function claimCompletedRound() {
    if (!activeRun || !completedResult) return;
    const key = claimKeys[activeRun.runId] ?? createIdempotencyKey();
    setClaimKeys((keys) => ({ ...keys, [activeRun.runId]: key }));
    setNotice(null);
    claim.mutate({
      gameId: activeRun.challenge.gameId,
      runId: activeRun.runId,
      result: completedResult,
      key,
    });
  }

  if (rewards.isLoading) {
    return (
      <div className="space-y-6">
        <RewardsIntro />
        <p role="status">Gathering your game rewards…</p>
      </div>
    );
  }
  if (rewards.error || !rewards.data) {
    return (
      <div className="space-y-6">
        <RewardsIntro />
        <SketchCard>
          <p role="alert">
            {rewards.error
              ? unavailableFeatureMessage(rewards.error)
              : 'Reward details are not available.'}
          </p>
        </SketchCard>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <RewardsIntro />

      <section
        aria-label="Game reward totals"
        className="grid gap-4 sm:grid-cols-2"
      >
        <SketchCard>
          <p className="text-sm text-pencil">Total game rewards</p>
          <PebbleAmount
            className="mt-3"
            size={32}
            value={BigInt(rewards.data.totalEarned)}
          />
        </SketchCard>
        <SketchCard>
          <p className="text-sm text-pencil">Earned today (UTC)</p>
          <PebbleAmount
            className="mt-3"
            size={32}
            value={BigInt(rewards.data.dailyEarned)}
          />
          <p className="mt-2 text-sm text-pencil">
            of {BigInt(rewards.data.dailyLimit).toLocaleString()} Pebbles
          </p>
        </SketchCard>
      </section>

      {activeRun ? (
        <section aria-labelledby="active-game-title" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              className="font-heading text-2xl font-semibold"
              id="active-game-title"
            >
              Your game round
            </h2>
            <SketchButton
              disabled={claim.isPending}
              onClick={() => {
                setActiveRun(null);
                setCompletedResult(null);
                setNotice(null);
              }}
              variant="secondary"
            >
              Leave game
            </SketchButton>
          </div>
          <p className="text-sm text-pencil">
            Complete the round, then claim its fixed 10-Pebble reward.
          </p>
          <RewardGame
            key={activeRun.runId}
            onComplete={setCompletedResult}
            onRestart={() => start.mutate(activeRun.challenge.gameId)}
            run={activeRun}
          />
          {completedResult && (
            <SketchCard className="space-y-3">
              <p className="text-pencil">
                Round complete. Your 10 bonus Pebbles are ready.
              </p>
              <SketchButton
                disabled={claim.isPending}
                onClick={claimCompletedRound}
              >
                {claim.isPending ? 'Adding reward…' : 'Claim 10 Pebbles'}
              </SketchButton>
            </SketchCard>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          <h2 className="font-heading text-2xl font-semibold">Choose a game</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {rewards.data.activities.map((activity) => {
              const isLimitReached = activity.status === 'DAILY_LIMIT_REACHED';
              return (
                <li key={activity.id}>
                  <SketchCard className="flex h-full flex-col gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-heading text-xl font-semibold">
                          {activity.title}
                        </h3>
                        <p className="mt-1 text-sm text-pencil">
                          {activity.description}
                        </p>
                      </div>
                      <PebbleAmount
                        size={20}
                        value={BigInt(activity.rewardAmount)}
                      />
                    </div>
                    <SketchButton
                      disabled={isLimitReached || start.isPending}
                      onClick={() => {
                        setNotice(null);
                        start.mutate(activity.id);
                      }}
                    >
                      {isLimitReached
                        ? 'Daily limit reached'
                        : start.isPending
                          ? 'Starting…'
                          : 'Play game'}
                    </SketchButton>
                  </SketchCard>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {notice && (
        <p
          className="rounded-xl bg-shade p-4 text-sm"
          role={claim.isError || start.isError ? 'alert' : 'status'}
        >
          {notice}
        </p>
      )}
    </div>
  );
}
