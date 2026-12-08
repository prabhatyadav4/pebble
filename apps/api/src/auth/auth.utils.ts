import type { User } from '@prisma/client';
import type { PublicUser } from '@pebble/shared';
import { createHash } from 'node:crypto';

export const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  username: true,
  role: true,
  status: true,
  createdAt: true,
  pinHash: true,
} as const;

export type PublicUserRecord = Pick<
  User,
  'id' | 'email' | 'username' | 'role' | 'status' | 'createdAt' | 'pinHash'
>;

export function toPublicUser(user: PublicUserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    hasPin: user.pinHash !== null,
  };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
