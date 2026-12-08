import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client';
import { WalletPage } from './WalletPage';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ accessToken: 'test-access-token' }),
}));

describe('WalletPage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows balances, the pebble breakdown, and an empty transaction list', async () => {
    vi.spyOn(apiClient, 'getWallet').mockResolvedValue({
      availableBalance: '1000',
      bonusBalance: '500',
      reservedBalance: '0',
      breakdown: [
        { coin: 1000, count: 1 },
        { coin: 500, count: 1 },
      ],
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <WalletPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('No transactions yet.')).toBeInTheDocument();
    expect(screen.getByText('Available')).toBeInTheDocument();
    expect(screen.getByText('Bonus')).toBeInTheDocument();
    expect(screen.getByText('Reserved')).toBeInTheDocument();
    expect(screen.getByText('1 × 1000')).toBeInTheDocument();
    expect(screen.getByText('1 × 500')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: '1,500 Pebbles' }),
    ).toBeInTheDocument();
  });
});
