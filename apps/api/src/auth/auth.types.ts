import type { Request } from 'express';
import type { PublicUser } from '@pebble/shared';

export type AuthenticatedRequest = Request & {
  user?: PublicUser;
};

export type SessionWithRefreshToken = {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
  refreshToken: string;
};

export type PinAttempt =
  | { kind: 'verified' }
  | { kind: 'invalid'; attemptsRemaining: number }
  | { kind: 'locked'; unlocksAt: Date }
  | { kind: 'not-found' }
  | { kind: 'not-set' }
  | { kind: 'inactive' };
