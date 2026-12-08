import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import argon2 from 'argon2';
import { AuthService } from './auth.service';
import { hashRefreshToken } from './auth.utils';
import type { PrismaService } from '../prisma/prisma.service';
import type { LedgerService } from '../ledger/ledger.service';

const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-id',
    email: 'person@example.com',
    username: 'pebble_person',
    publicId: 'public-id-123456',
    displayName: 'Pebble Person',
    avatar: null,
    passwordHash: 'password-hash',
    role: 'USER',
    status: 'ACTIVE',
    pinHash: null,
    pinFailedAttempts: 0,
    pinLockedUntil: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createHarness() {
  const pinRow = {
    id: 'user-id',
    status: 'ACTIVE' as const,
    pinHash: null as string | null,
    pinFailedAttempts: 0,
    pinLockedUntil: null as Date | null,
  };
  const userCreate = jest.fn(
    async (args: {
      data: { email: string; username: string; passwordHash: string };
    }) => makeUser(args.data),
  );
  const transaction = {
    $queryRaw: jest.fn(async (): Promise<unknown[]> => [pinRow]),
    user: {
      create: userCreate,
      update: jest.fn(async ({ data }: { data: Partial<User> }) => {
        Object.assign(pinRow, data);
        return makeUser(pinRow);
      }),
    },
    wallet: {
      create: jest.fn(async () => ({ id: 'user-wallet' })),
      findUnique: jest.fn(async () => ({ id: 'treasury-wallet' })),
    },
    refreshToken: {
      findUnique: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
  };
  const userFindUnique = jest.fn(async () => makeUser());
  const refreshTokenCreate = jest.fn(async () => undefined);
  const transactionRunner = jest.fn(
    (operation: (tx: typeof transaction) => Promise<unknown>) =>
      operation(transaction),
  );
  const prismaMock = {
    user: {
      create: userCreate,
      findUnique: userFindUnique,
    },
    refreshToken: {
      create: refreshTokenCreate,
      updateMany: jest.fn(),
    },
    $transaction: transactionRunner,
  };
  const jwtMock = {
    signAsync: jest.fn(async () => 'signed-access-token'),
  };
  const configMock = {
    get: (_key: string, defaultValue: number) => defaultValue,
  };
  const ledgerServiceMock = {
    postInTransaction: jest.fn(async () => ({ id: 'signup-grant' })),
  };
  const service = new AuthService(
    prismaMock as unknown as PrismaService,
    jwtMock as unknown as JwtService,
    configMock as unknown as ConfigService,
    ledgerServiceMock as unknown as LedgerService,
  );

  return {
    configMock,
    jwtMock,
    ledgerServiceMock,
    pinRow,
    prismaMock,
    service,
    transaction,
    userCreate,
    userFindUnique,
  };
}

describe('AuthService', () => {
  it('registers a normalized account with an Argon2id password hash', async () => {
    const { ledgerServiceMock, service, userCreate } = createHarness();

    const user = await service.register({
      email: '  Pebble.User@Example.com ',
      username: 'Pebble_User',
      password: 'a long test password',
    });

    const savedPasswordHash = userCreate.mock.calls[0][0].data.passwordHash;
    expect(await argon2.verify(savedPasswordHash, 'a long test password')).toBe(
      true,
    );
    expect(user.email).toBe('pebble.user@example.com');
    expect(user.username).toBe('pebble_user');
    expect(user).not.toHaveProperty('passwordHash');
    expect(ledgerServiceMock.postInTransaction).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        type: 'SIGNUP_GRANT',
        idempotencyKey: 'signup-grant:user-id',
        entries: expect.arrayContaining([
          expect.objectContaining({
            counterAccount: 'ISSUANCE_EQUITY',
            direction: 'DEBIT',
            amount: 500n,
          }),
          expect.objectContaining({
            walletId: 'treasury-wallet',
            bucket: 'AVAILABLE',
            direction: 'DEBIT',
            amount: 500n,
          }),
          expect.objectContaining({
            bucket: 'BONUS',
            direction: 'CREDIT',
            amount: 500n,
          }),
        ]),
      }),
    );
  });

  it('logs in and stores only a hash of the refresh token', async () => {
    const { jwtMock, prismaMock, service } = createHarness();
    const password = 'a long test password';
    const passwordHash = await argon2.hash(password, ARGON_OPTIONS);
    prismaMock.user.findUnique.mockResolvedValue(makeUser({ passwordHash }));

    const session = await service.login(
      { email: 'person@example.com', password },
      'Pebble test browser',
    );

    expect(session.accessToken).toBe('signed-access-token');
    expect(session.refreshToken).not.toBe('');
    expect(prismaMock.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tokenHash: hashRefreshToken(session.refreshToken),
        deviceInfo: 'Pebble test browser',
      }),
    });
    expect(jwtMock.signAsync).toHaveBeenCalledWith({
      sub: 'user-id',
      role: 'USER',
    });
  });

  it('rotates refresh tokens and rejects reuse of the revoked token', async () => {
    const { service, transaction } = createHarness();
    const oldToken = 'refresh-token-from-cookie';
    const current = {
      id: 'refresh-id',
      userId: 'user-id',
      tokenHash: hashRefreshToken(oldToken),
      deviceInfo: null,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null as Date | null,
      user: makeUser(),
    };
    transaction.$queryRaw.mockResolvedValue([{ id: current.id }]);
    transaction.refreshToken.findUnique.mockImplementation(async () => current);
    transaction.refreshToken.update.mockImplementation(
      async ({ data }: { data: { revokedAt: Date } }) => {
        current.revokedAt = data.revokedAt;
        return current;
      },
    );
    transaction.refreshToken.create.mockResolvedValue({ id: 'next-refresh' });

    const rotated = await service.refresh(oldToken, 'Pebble test browser');

    expect(current.revokedAt).toBeInstanceOf(Date);
    expect(rotated.refreshToken).not.toBe(oldToken);
    expect(transaction.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tokenHash: hashRefreshToken(rotated.refreshToken),
        userId: 'user-id',
      }),
    });
    await expect(service.refresh(oldToken)).rejects.toMatchObject({
      status: 401,
    });
  });

  it('locks PIN verification for 15 minutes after five failed attempts', async () => {
    const { pinRow, service, transaction } = createHarness();
    pinRow.pinHash = await argon2.hash('1234', ARGON_OPTIONS);
    const startedAt = Date.now();

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(
        service.verifyPin('user-id', { pin: '9999' }),
      ).rejects.toMatchObject({ status: 401 });
    }

    await expect(
      service.verifyPin('user-id', { pin: '9999' }),
    ).rejects.toMatchObject({
      status: 429,
    });
    expect(pinRow.pinFailedAttempts).toBe(5);
    expect(pinRow.pinLockedUntil?.getTime()).toBeGreaterThanOrEqual(
      startedAt + 15 * 60 * 1000,
    );
    await expect(
      service.verifyPin('user-id', { pin: '1234' }),
    ).rejects.toMatchObject({
      status: 429,
    });
    expect(transaction.user.update).toHaveBeenCalledTimes(5);
  });
});
