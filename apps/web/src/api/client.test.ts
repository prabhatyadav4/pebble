import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';

describe('apiClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates the health response', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
        ),
    );

    await expect(apiClient.getHealth()).resolves.toEqual({ status: 'ok' });
  });

  it('loads wallet balances and attaches the access token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          availableBalance: '1000',
          bonusBalance: '500',
          reservedBalance: '0',
          breakdown: [
            { coin: 1000, count: 1 },
            { coin: 500, count: 1 },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiClient.getWallet('access-token')).resolves.toMatchObject({
      availableBalance: '1000',
      breakdown: [
        { coin: 1000, count: 1 },
        { coin: 500, count: 1 },
      ],
    });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/wallet$/), {
      headers: { Authorization: 'Bearer access-token' },
    });
  });
});
