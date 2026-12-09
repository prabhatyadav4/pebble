import { afterEach, describe, expect, it, vi } from 'vitest';
import { PebbleApiError } from './phase3-http';
import {
  futureFeaturesClient,
  unavailableFeatureMessage,
} from './future-features-client';

describe('futureFeaturesClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts a server-issued game round', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          runId: 'run-1',
          expiresAt: '2026-12-09T20:00:00.000Z',
          minDurationSeconds: 5,
          challenge: {
            gameId: 'PATTERN_TAP',
            sequence: ['A', 'B', 'C', 'D', 'A', 'B'],
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      futureFeaturesClient.rewards.startGame('access-token', 'PATTERN_TAP'),
    ).resolves.toMatchObject({ runId: 'run-1' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/rewards\/activities\/PATTERN_TAP\/start$/),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('sends the completed round and idempotency key when claiming', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          activity: {
            id: 'PATTERN_TAP',
            kind: 'GAME',
            title: 'Pattern Tap',
            description: 'Repeat the pattern.',
            rewardAmount: '10',
            status: 'AVAILABLE',
          },
          balance: '125',
          dailyEarned: '20',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      futureFeaturesClient.rewards.claim(
        'access-token',
        'PATTERN_TAP',
        {
          runId: 'run-1',
          result: {
            gameId: 'PATTERN_TAP',
            sequence: ['A', 'B', 'C', 'D', 'A', 'B'],
          },
        },
        'stable-key',
      ),
    ).resolves.toMatchObject({ balance: '125', dailyEarned: '20' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/rewards\/activities\/PATTERN_TAP\/claim$/),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token',
          'Idempotency-Key': 'stable-key',
        }),
        body: JSON.stringify({
          runId: 'run-1',
          result: {
            gameId: 'PATTERN_TAP',
            sequence: ['A', 'B', 'C', 'D', 'A', 'B'],
          },
        }),
      }),
    );
  });

  it('explains that a not-yet-built API is unavailable', () => {
    expect(
      unavailableFeatureMessage(new PebbleApiError('Not found', 404)),
    ).toContain('API is not available yet');
    expect(
      unavailableFeatureMessage(new TypeError('Failed to fetch')),
    ).toContain('waiting for its backend phase');
  });
});
