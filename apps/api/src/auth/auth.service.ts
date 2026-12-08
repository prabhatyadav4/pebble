import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, type User } from '@prisma/client';
import {
  changePinInputSchema,
  loginInputSchema,
  registerInputSchema,
  setPinInputSchema,
  verifyPinInputSchema,
  type AuthSession,
  type ChangePinInput,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
  type SetPinInput,
  type VerifyPinInput,
} from '@pebble/shared';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import { MAX_PIN_ATTEMPTS, PIN_LOCKOUT_MS } from './auth.constants';
import type { PinAttempt, SessionWithRefreshToken } from './auth.types';
import {
  hashRefreshToken,
  PUBLIC_USER_SELECT,
  toPublicUser,
  type PublicUserRecord,
} from './auth.utils';

const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;
const SIGNUP_GRANT_AMOUNT = 500n;

type LockedPinUser = {
  id: string;
  status: User['status'];
  pinHash: string | null;
  pinFailedAttempts: number;
  pinLockedUntil: Date | null;
};

type RefreshTransactionResult =
  { kind: 'invalid' } | { kind: 'rotated'; session: AuthSession };

@Injectable()
export class AuthService {
  private readonly accessTokenTtlSeconds: number;
  private readonly refreshTokenTtlDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    config: ConfigService,
    private readonly ledgerService: LedgerService,
  ) {
    this.accessTokenTtlSeconds = config.get<number>(
      'ACCESS_TOKEN_TTL_SECONDS',
      900,
    );
    this.refreshTokenTtlDays = config.get<number>('REFRESH_TOKEN_TTL_DAYS', 30);
  }

  async register(input: RegisterInput): Promise<PublicUser> {
    const parsedInput = registerInputSchema.parse(input);
    const passwordHash = await argon2.hash(parsedInput.password, ARGON_OPTIONS);

    try {
      const user = await this.prisma.$transaction(async (transaction) => {
        const createdUser = await transaction.user.create({
          data: {
            email: parsedInput.email,
            username: parsedInput.username,
            publicId: randomBytes(12).toString('base64url'),
            displayName: parsedInput.username,
            passwordHash,
          },
          select: PUBLIC_USER_SELECT,
        });
        const wallet = await transaction.wallet.create({
          data: { userId: createdUser.id },
          select: { id: true },
        });

        const treasury = await transaction.wallet.findUnique({
          where: { systemAccount: 'TREASURY' },
          select: { id: true },
        });
        if (!treasury) {
          throw new NotFoundException(
            'Treasury is not seeded; initialize system accounts before registration.',
          );
        }

        await this.ledgerService.postInTransaction(transaction, {
          type: 'SIGNUP_GRANT',
          idempotencyKey: `signup-grant:${createdUser.id}`,
          entries: [
            // Issue into Treasury, then grant from Treasury, atomically.
            {
              counterAccount: 'ISSUANCE_EQUITY',
              direction: 'DEBIT',
              amount: SIGNUP_GRANT_AMOUNT,
            },
            {
              walletId: treasury.id,
              bucket: 'AVAILABLE',
              direction: 'CREDIT',
              amount: SIGNUP_GRANT_AMOUNT,
            },
            {
              walletId: treasury.id,
              bucket: 'AVAILABLE',
              direction: 'DEBIT',
              amount: SIGNUP_GRANT_AMOUNT,
            },
            {
              walletId: wallet.id,
              bucket: 'BONUS',
              direction: 'CREDIT',
              amount: SIGNUP_GRANT_AMOUNT,
            },
          ],
        });
        return createdUser;
      });
      return toPublicUser(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'That email or username is already in use.',
        );
      }
      throw error;
    }
  }

  async login(
    input: LoginInput,
    deviceInfo?: string,
  ): Promise<SessionWithRefreshToken> {
    const parsedInput = loginInputSchema.parse(input);
    const user = await this.prisma.user.findUnique({
      where: { email: parsedInput.email },
      select: { ...PUBLIC_USER_SELECT, passwordHash: true },
    });

    if (!user) {
      await argon2.hash(parsedInput.password, ARGON_OPTIONS);
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    const passwordMatches = await argon2.verify(
      user.passwordHash,
      parsedInput.password,
    );
    if (!passwordMatches || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    return this.createSession(user, deviceInfo);
  }

  async refresh(
    refreshToken: string | undefined,
    deviceInfo?: string,
  ): Promise<SessionWithRefreshToken> {
    if (!refreshToken) {
      throw new UnauthorizedException('Please sign in again.');
    }

    const oldHash = hashRefreshToken(refreshToken);
    const newRefreshToken = randomBytes(32).toString('base64url');
    const newHash = hashRefreshToken(newRefreshToken);
    const now = new Date();
    const expiresAt = this.refreshExpiry(now);

    const result = await this.prisma.$transaction<RefreshTransactionResult>(
      async (transaction) => {
        const lockedTokens = await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "RefreshToken" WHERE "tokenHash" = ${oldHash} FOR UPDATE`,
        );
        if (lockedTokens.length === 0) {
          return { kind: 'invalid' };
        }

        const current = await transaction.refreshToken.findUnique({
          where: { tokenHash: oldHash },
          include: { user: { select: PUBLIC_USER_SELECT } },
        });

        if (
          !current ||
          current.revokedAt !== null ||
          current.expiresAt <= now ||
          current.user.status !== 'ACTIVE'
        ) {
          return { kind: 'invalid' };
        }

        const session = await this.accessSession(current.user);
        await transaction.refreshToken.update({
          where: { id: current.id },
          data: { revokedAt: now },
        });
        await transaction.refreshToken.create({
          data: {
            userId: current.userId,
            tokenHash: newHash,
            deviceInfo: this.normalizeDeviceInfo(deviceInfo),
            expiresAt,
          },
        });
        return { kind: 'rotated', session };
      },
    );

    if (result.kind === 'invalid') {
      throw new UnauthorizedException('Please sign in again.');
    }

    return {
      ...result.session,
      refreshToken: newRefreshToken,
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashRefreshToken(refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async getMe(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PUBLIC_USER_SELECT,
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Please sign in to continue.');
    }
    return toPublicUser(user);
  }

  async setPin(userId: string, input: SetPinInput): Promise<void> {
    const parsedInput = setPinInputSchema.parse(input);
    const pinHash = await argon2.hash(parsedInput.pin, ARGON_OPTIONS);
    const result = await this.prisma.$transaction(async (transaction) => {
      const users = await transaction.$queryRaw<LockedPinUser[]>(
        Prisma.sql`SELECT "id", "status", "pinHash", "pinFailedAttempts", "pinLockedUntil" FROM "User" WHERE "id" = ${userId} FOR UPDATE`,
      );
      const user = users[0];
      if (!user) {
        return 'not-found' as const;
      }
      if (user.status !== 'ACTIVE') {
        return 'inactive' as const;
      }
      if (user.pinHash !== null) {
        return 'already-set' as const;
      }

      await transaction.user.update({
        where: { id: userId },
        data: {
          pinHash,
          pinFailedAttempts: 0,
          pinLockedUntil: null,
        },
      });
      return 'set' as const;
    });

    if (result === 'not-found') {
      throw new NotFoundException('Account not found.');
    }
    if (result === 'inactive') {
      throw new UnauthorizedException('Please sign in to continue.');
    }
    if (result === 'already-set') {
      throw new ConflictException('A transaction PIN is already set.');
    }
  }

  async changePin(userId: string, input: ChangePinInput): Promise<void> {
    const parsedInput = changePinInputSchema.parse(input);
    const newPinHash = await argon2.hash(parsedInput.newPin, ARGON_OPTIONS);
    const result = await this.prisma.$transaction(async (transaction) => {
      const attempt = await this.verifyPinInTransaction(
        transaction,
        userId,
        parsedInput.currentPin,
      );
      if (attempt.kind !== 'verified') {
        return attempt;
      }

      await transaction.user.update({
        where: { id: userId },
        data: {
          pinHash: newPinHash,
          pinFailedAttempts: 0,
          pinLockedUntil: null,
        },
      });
      return attempt;
    });

    this.raisePinAttemptError(result);
  }

  async verifyPin(userId: string, input: VerifyPinInput): Promise<void> {
    const parsedInput = verifyPinInputSchema.parse(input);
    const result = await this.prisma.$transaction((transaction) =>
      this.verifyPinInTransaction(transaction, userId, parsedInput.pin),
    );
    this.raisePinAttemptError(result);
  }

  getRefreshCookieMaxAge(): number {
    return this.refreshTokenTtlDays * 24 * 60 * 60 * 1000;
  }

  private async createSession(
    user: PublicUserRecord,
    deviceInfo?: string,
  ): Promise<SessionWithRefreshToken> {
    const session = await this.accessSession(user);
    const refreshToken = randomBytes(32).toString('base64url');
    const now = new Date();

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashRefreshToken(refreshToken),
        deviceInfo: this.normalizeDeviceInfo(deviceInfo),
        expiresAt: this.refreshExpiry(now),
      },
    });

    return { ...session, refreshToken };
  }

  private async accessSession(user: PublicUserRecord): Promise<AuthSession> {
    return {
      accessToken: await this.jwtService.signAsync({
        sub: user.id,
        role: user.role,
      }),
      expiresIn: this.accessTokenTtlSeconds,
      user: toPublicUser(user),
    };
  }

  async verifyPinInTransaction(
    transaction: Prisma.TransactionClient,
    userId: string,
    pin: string,
  ): Promise<PinAttempt> {
    const parsedInput = verifyPinInputSchema.parse({ pin });
    return this.verifyPinAttemptInTransaction(
      transaction,
      userId,
      parsedInput.pin,
      new Date(),
    );
  }

  private async verifyPinAttemptInTransaction(
    transaction: Prisma.TransactionClient,
    userId: string,
    pin: string,
    now: Date,
  ): Promise<PinAttempt> {
    const users = await transaction.$queryRaw<LockedPinUser[]>(
      Prisma.sql`SELECT "id", "status", "pinHash", "pinFailedAttempts", "pinLockedUntil" FROM "User" WHERE "id" = ${userId} FOR UPDATE`,
    );
    const user = users[0];
    if (!user) {
      return { kind: 'not-found' };
    }
    if (user.status !== 'ACTIVE') {
      return { kind: 'inactive' };
    }
    if (!user.pinHash) {
      return { kind: 'not-set' };
    }
    if (user.pinLockedUntil && user.pinLockedUntil > now) {
      return { kind: 'locked', unlocksAt: user.pinLockedUntil };
    }

    const failedBefore = user.pinLockedUntil ? 0 : user.pinFailedAttempts;
    const isVerified = await argon2.verify(user.pinHash, pin);
    if (isVerified) {
      await transaction.user.update({
        where: { id: userId },
        data: { pinFailedAttempts: 0, pinLockedUntil: null },
      });
      return { kind: 'verified' };
    }

    const attempts = failedBefore + 1;
    if (attempts >= MAX_PIN_ATTEMPTS) {
      const unlocksAt = new Date(now.getTime() + PIN_LOCKOUT_MS);
      await transaction.user.update({
        where: { id: userId },
        data: { pinFailedAttempts: attempts, pinLockedUntil: unlocksAt },
      });
      return { kind: 'locked', unlocksAt };
    }

    await transaction.user.update({
      where: { id: userId },
      data: { pinFailedAttempts: attempts },
    });
    return {
      kind: 'invalid',
      attemptsRemaining: MAX_PIN_ATTEMPTS - attempts,
    };
  }

  raisePinAttemptError(result: PinAttempt): void {
    if (result.kind === 'verified') {
      return;
    }
    if (result.kind === 'invalid') {
      throw new UnauthorizedException(
        `PIN is incorrect. ${result.attemptsRemaining} attempts remaining.`,
      );
    }
    if (result.kind === 'locked') {
      throw new HttpException(
        `PIN verification is locked until ${result.unlocksAt.toISOString()}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (result.kind === 'not-found') {
      throw new NotFoundException('Account not found.');
    }
    if (result.kind === 'not-set') {
      throw new ConflictException('Set a transaction PIN first.');
    }
    throw new UnauthorizedException('Please sign in to continue.');
  }

  private refreshExpiry(from: Date): Date {
    return new Date(
      from.getTime() + this.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    );
  }

  private normalizeDeviceInfo(deviceInfo?: string): string | null {
    return deviceInfo ? deviceInfo.slice(0, 512) : null;
  }
}
