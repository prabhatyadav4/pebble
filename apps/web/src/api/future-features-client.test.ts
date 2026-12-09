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

  it('uses the supplied idempotency key when claiming a reward', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          activity: {
            id: 'invite-1',
            kind: 'INVITE',
            title: 'Invite a friend',
            description: 'A friend joins Pebble.',
            rewardAmount: '25',
            status: 'COMPLETED',
          },
          balance: '125',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      futureFeaturesClient.rewards.claim(
        'access-token',
        'invite-1',
        'stable-key',
      ),
    ).resolves.toMatchObject({ balance: '125' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/rewards\/activities\/invite-1\/claim$/),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token',
          'Idempotency-Key': 'stable-key',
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
