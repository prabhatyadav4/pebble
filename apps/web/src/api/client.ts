import {
  healthResponseSchema,
  walletSummarySchema,
  type HealthResponse,
  type WalletSummary,
} from '@pebble/shared';

const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const apiClient = {
  async getHealth(): Promise<HealthResponse> {
    const response = await fetch(`${apiBaseUrl}/health`);
    if (!response.ok) {
      throw new Error(`API request failed with status ${response.status}`);
    }

    return healthResponseSchema.parse(await response.json());
  },
  async getWallet(accessToken: string): Promise<WalletSummary> {
    const response = await fetch(`${apiBaseUrl}/wallet`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error(`Wallet request failed with status ${response.status}`);
    }

    return walletSummarySchema.parse(await response.json());
  },
};
