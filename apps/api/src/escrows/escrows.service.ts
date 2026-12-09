import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EscrowMode,
  EscrowResolution,
  EscrowStatus,
  Prisma,
  SystemAccount,
} from '@prisma/client';
import type {
  CreateEscrowInput,
  Escrow,
  EscrowCreateResponse,
} from '@pebble/shared';
import argon2 from 'argon2';
import { randomBytes, randomInt } from 'node:crypto';
import { AuthService } from '../auth/auth.service';
import type { PinAttempt } from '../auth/auth.types';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  PROFILE_SELECT,
  toProfile,
  UsersService,
} from '../users/users.service';
import { calculateBuyerRefund, calculateEscrowFee } from './escrow-fee';
import {
  escrowRefundPosting,
  escrowReleasePosting,
  escrowReservePosting,
} from './escrow-ledger-postings';
import { EscrowQueueService } from './escrow-queue.service';
import { assertEscrowTransition } from './escrow-state-machine';

const escrowInclude = {
  buyer: { select: PROFILE_SELECT },
  seller: { select: PROFILE_SELECT },
  events: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { actor: { select: { id: true, displayName: true } } },
  },
} satisfies Prisma.EscrowInclude;

const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

type EscrowRecord = Prisma.EscrowGetPayload<{
  include: typeof escrowInclude;
}>;
type EscrowTransaction = Prisma.TransactionClient;
type EscrowOutcome =
  | {
      kind: 'success';
      escrow: EscrowRecord;
      handoverCredentials?: {
        token: string;
        pin: string;
        expiresAt: Date;
      } | null;
    }
  | { kind: 'pin-failed'; attempt: PinAttempt };
type HandoverOutcome =
  | { kind: 'success'; escrow: EscrowRecord }
  | { kind: 'invalid' }
  | { kind: 'locked' };

type TransitionDetails = {
  actorId: string | null;
  reason: string;
  idempotencyKey: string;
  finalTransactionId?: string;
  resolution?: EscrowResolution;
  buyerPercent?: number | null;
};

@Injectable()
export class EscrowsService {
  private readonly feeBasisPoints: number;
  private readonly minimumFee: bigint;
  private readonly cancellationCutoffMinutes: number;
  private readonly inspectionWindowMinutes: number;
  private readonly handoverTokenTtlMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly ledgerService: LedgerService,
    private readonly usersService: UsersService,
    private readonly escrowQueue: EscrowQueueService,
    config: ConfigService,
  ) {
    this.feeBasisPoints = config.get<number>('ESCROW_FEE_BPS', 100);
    this.minimumFee = BigInt(config.get<number>('ESCROW_FEE_MIN_PEBBLES', 1));
    this.cancellationCutoffMinutes = config.get<number>(
      'ESCROW_CANCELLATION_CUTOFF_MINUTES',
      1_440,
    );
    this.inspectionWindowMinutes = config.get<number>(
      'ESCROW_INSPECTION_WINDOW_MINUTES',
      2_880,
    );
    this.handoverTokenTtlMinutes = config.get<number>(
      'HANDOVER_TOKEN_TTL_MINUTES',
      60,
    );
  }

  async create(
    buyerId: string,
    input: CreateEscrowInput,
    clientIdempotencyKey: string,
  ): Promise<EscrowCreateResponse> {
    const actionKey = this.actionKey(buyerId, 'create', clientIdempotencyKey);
    const escrowKey = `escrow:create:${buyerId}:${clientIdempotencyKey}`;
    const rawHandover =
      input.mode === EscrowMode.HANDOVER
        ? {
            token: randomBytes(32).toString('base64url'),
            pin: randomInt(100_000, 1_000_000).toString(),
            expiresAt: new Date(
              Date.now() + this.handoverTokenTtlMinutes * 60_000,
            ),
          }
        : null;
    const handoverHashes = rawHandover
      ? {
          tokenHash: await argon2.hash(rawHandover.token, ARGON_OPTIONS),
          pinHash: await argon2.hash(rawHandover.pin, ARGON_OPTIONS),
        }
      : null;
    const outcome = await this.prisma.$transaction<EscrowOutcome>(
      async (transaction) => {
        const seller = await this.usersService.resolveTarget(
          transaction,
          input,
        );
        if (seller.id === buyerId) {
          throw new ConflictException('You cannot escrow Pebbles to yourself.');
        }

        const prior = await transaction.escrow.findUnique({
          where: { idempotencyKey: escrowKey },
          include: escrowInclude,
        });
        if (prior) {
          this.assertSameCreateRequest(prior, seller.id, input);
          return { kind: 'success', escrow: prior };
        }

        const pinAttempt = await this.authService.verifyPinInTransaction(
          transaction,
          buyerId,
          input.pin,
        );
        if (pinAttempt.kind !== 'verified') {
          return { kind: 'pin-failed', attempt: pinAttempt };
        }

        const concurrentReplay = await transaction.escrow.findUnique({
          where: { idempotencyKey: escrowKey },
          include: escrowInclude,
        });
        if (concurrentReplay) {
          this.assertSameCreateRequest(concurrentReplay, seller.id, input);
          return { kind: 'success', escrow: concurrentReplay };
        }

        const dates = this.getRequestedDates(input);
        const feeAmount = calculateEscrowFee(
          input.amount,
          this.feeBasisPoints,
          this.minimumFee,
        );
        const escrow = await transaction.escrow.create({
          data: {
            buyerId,
            sellerId: seller.id,
            mode: input.mode,
            amount: input.amount,
            feeAmount,
            scheduledAt: dates.scheduledAt,
            deliveryDeadline: dates.deliveryDeadline,
            cancellationCutoffAt: dates.cancellationCutoffAt,
            terms: input.terms,
            idempotencyKey: escrowKey,
          },
        });
        const [buyerWalletId, poolWalletId] = await Promise.all([
          this.getUserWalletId(transaction, buyerId),
          this.getSystemWalletId(transaction, SystemAccount.ESCROW_POOL),
        ]);
        const posted = await this.ledgerService.postInTransaction(
          transaction,
          escrowReservePosting({
            escrowId: escrow.id,
            buyerUserId: buyerId,
            sellerUserId: seller.id,
            buyerWalletId,
            poolWalletId,
            amount: escrow.amount,
          }),
        );
        if (rawHandover && handoverHashes) {
          await transaction.handoverCredential.create({
            data: {
              escrowId: escrow.id,
              ...handoverHashes,
              expiresAt: rawHandover.expiresAt,
            },
          });
        }
        await this.transition(transaction, escrow, EscrowStatus.RESERVED, {
          actorId: buyerId,
          reason: 'Buyer reserved Pebbles for this escrow.',
          idempotencyKey: actionKey,
          finalTransactionId: undefined,
        });
        await transaction.escrow.update({
          where: { id: escrow.id },
          data: { reserveTransactionId: posted.id },
        });
        const reserved = await transaction.escrow.findUniqueOrThrow({
          where: { id: escrow.id },
          include: escrowInclude,
        });
        return {
          kind: 'success',
          escrow: reserved,
          handoverCredentials: rawHandover,
        };
      },
    );

    if (outcome.kind === 'pin-failed') {
      this.authService.raisePinAttemptError(outcome.attempt);
      throw new Error('PIN verification error handler returned unexpectedly.');
    }

    await this.escrowQueue.scheduleEscrow(outcome.escrow);
    return {
      ...this.toEscrow(outcome.escrow),
      handoverCredentials: outcome.handoverCredentials
        ? {
            ...outcome.handoverCredentials,
            expiresAt: outcome.handoverCredentials.expiresAt.toISOString(),
          }
        : null,
    };
  }

  async listMine(userId: string): Promise<Escrow[]> {
    const escrows = await this.prisma.escrow.findMany({
      where: { OR: [{ buyerId: userId }, { sellerId: userId }] },
      include: escrowInclude,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
    return escrows.map((escrow) => this.toEscrow(escrow));
  }

  async getOne(userId: string, escrowId: string): Promise<Escrow> {
    const escrow = await this.prisma.escrow.findFirst({
      where: {
        id: escrowId,
        OR: [{ buyerId: userId }, { sellerId: userId }],
      },
      include: escrowInclude,
    });
    if (!escrow) {
      throw new NotFoundException('Escrow not found.');
    }
    return this.toEscrow(escrow);
  }

  async cancel(
    buyerId: string,
    escrowId: string,
    clientIdempotencyKey: string,
  ): Promise<Escrow> {
    const actionKey = this.actionKey(buyerId, 'cancel', clientIdempotencyKey);
    const escrow = await this.prisma.$transaction(async (transaction) => {
      await this.lockEscrow(transaction, escrowId);
      const replay = await this.findActionReplay(
        transaction,
        escrowId,
        buyerId,
        actionKey,
      );
      if (replay) {
        return replay;
      }

      const current = await this.getEscrowForMutation(transaction, escrowId);
      if (current.buyerId !== buyerId) {
        throw new NotFoundException('Escrow not found.');
      }
      if (current.status === EscrowStatus.REFUNDED) {
        return current;
      }
      if (
        current.mode === EscrowMode.SCHEDULED &&
        current.cancellationCutoffAt &&
        current.cancellationCutoffAt <= new Date()
      ) {
        throw new ConflictException(
          'This scheduled escrow is past its cancellation cutoff.',
        );
      }
      assertEscrowTransition(
        current.mode,
        current.status,
        EscrowStatus.REFUNDED,
      );
      const posted = await this.postRefund(transaction, current);
      return this.transition(transaction, current, EscrowStatus.REFUNDED, {
        actorId: buyerId,
        reason: 'Buyer cancelled the escrow and received a full refund.',
        idempotencyKey: actionKey,
        finalTransactionId: posted.id,
      });
    });
    return this.toEscrow(escrow);
  }

  async deliver(
    sellerId: string,
    escrowId: string,
    clientIdempotencyKey: string,
  ): Promise<Escrow> {
    const actionKey = this.actionKey(sellerId, 'deliver', clientIdempotencyKey);
    const escrow = await this.prisma.$transaction(async (transaction) => {
      await this.lockEscrow(transaction, escrowId);
      const replay = await this.findActionReplay(
        transaction,
        escrowId,
        sellerId,
        actionKey,
      );
      if (replay) {
        return replay;
      }

      const current = await this.getEscrowForMutation(transaction, escrowId);
      if (current.sellerId !== sellerId) {
        throw new NotFoundException('Escrow not found.');
      }
      if (current.mode !== EscrowMode.INSPECTION) {
        throw new ConflictException(
          'Use the one-time handover code to complete a handover escrow.',
        );
      }
      if (current.deliveryDeadline && current.deliveryDeadline <= new Date()) {
        throw new ConflictException('The delivery deadline has passed.');
      }
      assertEscrowTransition(
        current.mode,
        current.status,
        EscrowStatus.DELIVERED,
      );
      const deliveredAt = new Date();
      const inspectionEndsAt =
        current.mode === EscrowMode.INSPECTION
          ? new Date(
              deliveredAt.getTime() + this.inspectionWindowMinutes * 60_000,
            )
          : null;
      const delivered = await this.transition(
        transaction,
        current,
        EscrowStatus.DELIVERED,
        {
          actorId: sellerId,
          reason: 'Seller marked the escrow as delivered.',
          idempotencyKey: actionKey,
        },
        { deliveredAt, inspectionEndsAt },
      );
      if (current.mode === EscrowMode.INSPECTION && inspectionEndsAt) {
        const inspection = await transaction.escrowInspection.create({
          data: {
            escrowId: current.id,
            buyerId: current.buyerId,
            expiresAt: inspectionEndsAt,
          },
        });
        await transaction.notification.create({
          data: {
            userId: current.buyerId,
            type: 'ESCROW_INSPECTION_LINK',
            title: 'Your inspection is ready',
            body: 'Sign in to review the seller’s proof and approve or dispute this escrow.',
            data: {
              escrowId: current.id,
              inspectionId: inspection.id,
            },
          },
        });
      }
      return delivered;
    });
    await this.escrowQueue.scheduleEscrow(escrow);
    return this.toEscrow(escrow);
  }

  async verifyHandover(
    sellerId: string,
    escrowId: string,
    code: string,
    clientIdempotencyKey: string,
  ): Promise<Escrow> {
    const actionKey = this.actionKey(
      sellerId,
      'handover',
      clientIdempotencyKey,
    );
    const outcome = await this.prisma.$transaction<HandoverOutcome>(
      async (transaction) => {
        await this.lockEscrow(transaction, escrowId);
        const replay = await this.findActionReplay(
          transaction,
          escrowId,
          sellerId,
          actionKey,
        );
        if (replay) {
          return { kind: 'success' as const, escrow: replay };
        }

        const current = await this.getEscrowForMutation(transaction, escrowId);
        if (current.sellerId !== sellerId) {
          throw new NotFoundException('Escrow not found.');
        }
        if (
          current.mode !== EscrowMode.HANDOVER ||
          current.status !== EscrowStatus.RESERVED
        ) {
          throw new ConflictException('This escrow is not awaiting handover.');
        }
        if (
          current.deliveryDeadline &&
          current.deliveryDeadline <= new Date()
        ) {
          throw new ConflictException('The delivery deadline has passed.');
        }

        await transaction.$queryRaw<Array<{ escrowId: string }>>(
          Prisma.sql`SELECT "escrowId" FROM "HandoverCredential" WHERE "escrowId" = ${escrowId} FOR UPDATE`,
        );
        const credential = await transaction.handoverCredential.findUnique({
          where: { escrowId },
        });
        if (
          !credential ||
          credential.usedAt ||
          credential.expiresAt <= new Date()
        ) {
          throw new ConflictException('The handover code is expired or used.');
        }
        if (credential.lockedUntil && credential.lockedUntil > new Date()) {
          return { kind: 'locked' as const };
        }

        const [tokenMatches, pinMatches] = await Promise.all([
          argon2.verify(credential.tokenHash, code),
          argon2.verify(credential.pinHash, code),
        ]);
        if (!tokenMatches && !pinMatches) {
          const failedBefore = credential.lockedUntil
            ? 0
            : credential.failedAttempts;
          const failedAttempts = failedBefore + 1;
          const locked = failedAttempts >= 5;
          await transaction.handoverCredential.update({
            where: { escrowId },
            data: {
              failedAttempts,
              lockedUntil: locked ? new Date(Date.now() + 15 * 60_000) : null,
            },
          });
          return { kind: locked ? ('locked' as const) : ('invalid' as const) };
        }

        await transaction.handoverCredential.update({
          where: { escrowId },
          data: { usedAt: new Date(), failedAttempts: 0, lockedUntil: null },
        });
        const delivered = await this.transition(
          transaction,
          current,
          EscrowStatus.DELIVERED,
          {
            actorId: sellerId,
            reason: 'Seller verified the one-time handover code.',
            idempotencyKey: `${actionKey}:delivered`,
          },
          { deliveredAt: new Date() },
        );
        const posted = await this.postRelease(transaction, delivered, {
          buyerRefund: 0n,
          sellerGross: delivered.amount,
        });
        const released = await this.transition(
          transaction,
          delivered,
          EscrowStatus.RELEASED,
          {
            actorId: sellerId,
            reason: 'Verified handover released Pebbles to the seller.',
            idempotencyKey: actionKey,
            finalTransactionId: posted.id,
          },
        );
        return { kind: 'success' as const, escrow: released };
      },
    );

    if (outcome.kind === 'invalid') {
      throw new HttpException(
        'The handover code is incorrect.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (outcome.kind === 'locked') {
      throw new HttpException(
        'Handover verification is locked for 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.toEscrow(outcome.escrow);
  }

  async confirm(
    buyerId: string,
    escrowId: string,
    pin: string,
    clientIdempotencyKey: string,
  ): Promise<Escrow> {
    const actionKey = this.actionKey(buyerId, 'confirm', clientIdempotencyKey);
    const outcome = await this.prisma.$transaction<EscrowOutcome>(
      async (transaction) => {
        await this.lockEscrow(transaction, escrowId);
        const replay = await this.findActionReplay(
          transaction,
          escrowId,
          buyerId,
          actionKey,
        );
        if (replay) {
          return { kind: 'success', escrow: replay };
        }

        const current = await this.getEscrowForMutation(transaction, escrowId);
        if (current.buyerId !== buyerId) {
          throw new NotFoundException('Escrow not found.');
        }
        if (current.status === EscrowStatus.RELEASED) {
          return { kind: 'success', escrow: current };
        }
        if (current.mode === EscrowMode.SCHEDULED) {
          throw new ConflictException(
            'Scheduled escrows release automatically at the scheduled time.',
          );
        }
        if (current.mode === EscrowMode.HANDOVER) {
          throw new ConflictException(
            'The seller must verify the one-time handover code.',
          );
        }
        if (
          current.mode === EscrowMode.INSPECTION &&
          current.inspectionEndsAt &&
          current.inspectionEndsAt <= new Date()
        ) {
          throw new ConflictException('The inspection window has ended.');
        }
        assertEscrowTransition(
          current.mode,
          current.status,
          EscrowStatus.RELEASED,
        );

        const pinAttempt = await this.authService.verifyPinInTransaction(
          transaction,
          buyerId,
          pin,
        );
        if (pinAttempt.kind !== 'verified') {
          return { kind: 'pin-failed', attempt: pinAttempt };
        }
        const posted = await this.postRelease(transaction, current, {
          buyerRefund: 0n,
          sellerGross: current.amount,
        });
        const released = await this.transition(
          transaction,
          current,
          EscrowStatus.RELEASED,
          {
            actorId: buyerId,
            reason: 'Buyer approved release to the seller.',
            idempotencyKey: actionKey,
            finalTransactionId: posted.id,
          },
        );
        return { kind: 'success', escrow: released };
      },
    );
    if (outcome.kind === 'pin-failed') {
      this.authService.raisePinAttemptError(outcome.attempt);
      throw new Error('PIN verification error handler returned unexpectedly.');
    }
    return this.toEscrow(outcome.escrow);
  }

  async openDispute(
    actorId: string,
    escrowId: string,
    reason: string,
  ): Promise<Escrow> {
    const actionKey = `escrow:internal:dispute:${escrowId}`;
    const escrow = await this.prisma.$transaction(async (transaction) => {
      await this.lockEscrow(transaction, escrowId);
      const current = await this.getEscrowForMutation(transaction, escrowId);
      if (current.buyerId !== actorId && current.sellerId !== actorId) {
        throw new NotFoundException('Escrow not found.');
      }
      assertEscrowTransition(
        current.mode,
        current.status,
        EscrowStatus.DISPUTED,
      );
      return this.transition(transaction, current, EscrowStatus.DISPUTED, {
        actorId,
        reason,
        idempotencyKey: actionKey,
      });
    });
    return this.toEscrow(escrow);
  }

  async resolveDispute(
    actorId: string,
    escrowId: string,
    resolution: EscrowResolution,
    reason: string,
    buyerPercent?: number,
  ): Promise<Escrow> {
    const actionKey = `escrow:internal:resolve:${escrowId}`;
    const escrow = await this.prisma.$transaction(async (transaction) => {
      await this.lockEscrow(transaction, escrowId);
      const current = await this.getEscrowForMutation(transaction, escrowId);
      assertEscrowTransition(
        current.mode,
        current.status,
        EscrowStatus.RESOLVED,
      );
      if (resolution === EscrowResolution.SPLIT) {
        if (buyerPercent === undefined) {
          throw new ConflictException(
            'A buyer percentage is required for a split resolution.',
          );
        }
        calculateBuyerRefund(current.amount, buyerPercent);
      } else if (buyerPercent !== undefined) {
        throw new ConflictException(
          'Buyer percentage is only valid for a split resolution.',
        );
      }

      const posted =
        resolution === EscrowResolution.REFUND
          ? await this.postRefund(transaction, current)
          : await this.postRelease(transaction, current, {
              buyerRefund:
                resolution === EscrowResolution.SPLIT
                  ? calculateBuyerRefund(current.amount, buyerPercent ?? 0)
                      .buyerRefund
                  : 0n,
              sellerGross:
                resolution === EscrowResolution.SPLIT
                  ? calculateBuyerRefund(current.amount, buyerPercent ?? 0)
                      .sellerGross
                  : current.amount,
            });
      return this.transition(transaction, current, EscrowStatus.RESOLVED, {
        actorId,
        reason,
        idempotencyKey: actionKey,
        finalTransactionId: posted.id,
        resolution,
        buyerPercent: buyerPercent ?? null,
      });
    });
    return this.toEscrow(escrow);
  }

  async processDueEscrow(escrowId: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      await this.lockEscrow(transaction, escrowId);
      const escrow = await transaction.escrow.findUnique({
        where: { id: escrowId },
      });
      if (!escrow) {
        return;
      }
      const now = new Date();

      if (
        escrow.mode === EscrowMode.SCHEDULED &&
        escrow.status === EscrowStatus.RESERVED &&
        escrow.scheduledAt &&
        escrow.scheduledAt <= now
      ) {
        const posted = await this.postRelease(transaction, escrow, {
          buyerRefund: 0n,
          sellerGross: escrow.amount,
        });
        await this.transition(transaction, escrow, EscrowStatus.RELEASED, {
          actorId: null,
          reason: 'Scheduled release date reached.',
          idempotencyKey: `escrow:event:${escrow.id}:scheduled-release`,
          finalTransactionId: posted.id,
        });
        return;
      }

      if (
        escrow.status === EscrowStatus.RESERVED &&
        escrow.mode !== EscrowMode.SCHEDULED &&
        escrow.deliveryDeadline &&
        escrow.deliveryDeadline <= now
      ) {
        const posted = await this.postRefund(transaction, escrow);
        await this.transition(transaction, escrow, EscrowStatus.REFUNDED, {
          actorId: null,
          reason: 'Delivery deadline passed; reserved Pebbles were refunded.',
          idempotencyKey: `escrow:event:${escrow.id}:delivery-refund`,
          finalTransactionId: posted.id,
        });
        return;
      }

      if (
        escrow.mode === EscrowMode.INSPECTION &&
        escrow.status === EscrowStatus.DELIVERED &&
        escrow.inspectionEndsAt &&
        escrow.inspectionEndsAt <= now
      ) {
        const posted = await this.postRelease(transaction, escrow, {
          buyerRefund: 0n,
          sellerGross: escrow.amount,
        });
        await this.transition(transaction, escrow, EscrowStatus.RELEASED, {
          actorId: null,
          reason: 'Inspection window ended; Pebbles were released.',
          idempotencyKey: `escrow:event:${escrow.id}:inspection-release`,
          finalTransactionId: posted.id,
        });
      }
    });
  }

  async sweepDueEscrows(): Promise<void> {
    const now = new Date();
    const due = await this.prisma.escrow.findMany({
      where: {
        OR: [
          {
            mode: EscrowMode.SCHEDULED,
            status: EscrowStatus.RESERVED,
            scheduledAt: { lte: now },
          },
          {
            mode: { in: [EscrowMode.HANDOVER, EscrowMode.INSPECTION] },
            status: EscrowStatus.RESERVED,
            deliveryDeadline: { lte: now },
          },
          {
            mode: EscrowMode.INSPECTION,
            status: EscrowStatus.DELIVERED,
            inspectionEndsAt: { lte: now },
          },
        ],
      },
      select: { id: true },
      orderBy: { updatedAt: 'asc' },
    });
    for (const escrow of due) {
      await this.processDueEscrow(escrow.id);
    }
  }

  private async postRefund(
    transaction: EscrowTransaction,
    escrow: Pick<EscrowRecord, 'id' | 'buyerId' | 'sellerId' | 'amount'>,
  ) {
    const [buyerWalletId, poolWalletId] = await Promise.all([
      this.getUserWalletId(transaction, escrow.buyerId),
      this.getSystemWalletId(transaction, SystemAccount.ESCROW_POOL),
    ]);
    return this.ledgerService.postInTransaction(
      transaction,
      escrowRefundPosting({
        escrowId: escrow.id,
        buyerUserId: escrow.buyerId,
        sellerUserId: escrow.sellerId,
        buyerWalletId,
        poolWalletId,
        amount: escrow.amount,
      }),
    );
  }

  private async postRelease(
    transaction: EscrowTransaction,
    escrow: Pick<
      EscrowRecord,
      'id' | 'buyerId' | 'sellerId' | 'amount' | 'feeAmount'
    >,
    split: { buyerRefund: bigint; sellerGross: bigint },
    idempotencyKey?: string,
  ) {
    if (split.buyerRefund + split.sellerGross !== escrow.amount) {
      throw new ConflictException(
        'Escrow resolution shares do not sum to the reserve.',
      );
    }
    const fee =
      split.sellerGross === escrow.amount
        ? escrow.feeAmount
        : split.sellerGross > 0n
          ? calculateEscrowFee(
              split.sellerGross,
              this.feeBasisPoints,
              this.minimumFee,
            )
          : 0n;
    const [buyerWalletId, sellerWalletId, poolWalletId, feeWalletId] =
      await Promise.all([
        this.getUserWalletId(transaction, escrow.buyerId),
        this.getUserWalletId(transaction, escrow.sellerId),
        this.getSystemWalletId(transaction, SystemAccount.ESCROW_POOL),
        this.getSystemWalletId(transaction, SystemAccount.FEE_BURN),
      ]);
    return this.ledgerService.postInTransaction(
      transaction,
      escrowReleasePosting({
        escrowId: escrow.id,
        buyerUserId: escrow.buyerId,
        sellerUserId: escrow.sellerId,
        buyerWalletId,
        sellerWalletId,
        poolWalletId,
        feeWalletId,
        principal: escrow.amount,
        buyerRefund: split.buyerRefund,
        sellerGross: split.sellerGross,
        fee,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      }),
    );
  }

  private async transition(
    transaction: EscrowTransaction,
    current: Pick<
      EscrowRecord,
      'id' | 'mode' | 'status' | 'buyerId' | 'sellerId'
    >,
    toStatus: EscrowStatus,
    details: TransitionDetails,
    extra: {
      deliveredAt?: Date;
      inspectionEndsAt?: Date | null;
    } = {},
  ): Promise<EscrowRecord> {
    assertEscrowTransition(current.mode, current.status, toStatus);
    await transaction.escrow.update({
      where: { id: current.id },
      data: {
        status: toStatus,
        ...(details.finalTransactionId
          ? { finalTransactionId: details.finalTransactionId }
          : {}),
        ...(details.resolution ? { resolution: details.resolution } : {}),
        ...(details.resolution ? { resolutionReason: details.reason } : {}),
        ...(details.buyerPercent !== undefined
          ? { buyerPercent: details.buyerPercent }
          : {}),
        ...extra,
      },
    });
    await transaction.escrowEvent.create({
      data: {
        escrowId: current.id,
        actorId: details.actorId,
        fromStatus: current.status,
        toStatus,
        reason: details.reason,
        idempotencyKey: details.idempotencyKey,
      },
    });
    return transaction.escrow.findUniqueOrThrow({
      where: { id: current.id },
      include: escrowInclude,
    });
  }

  private async getEscrowForMutation(
    transaction: EscrowTransaction,
    escrowId: string,
  ): Promise<EscrowRecord> {
    const escrow = await transaction.escrow.findUnique({
      where: { id: escrowId },
      include: escrowInclude,
    });
    if (!escrow) {
      throw new NotFoundException('Escrow not found.');
    }
    return escrow;
  }

  private async findActionReplay(
    transaction: EscrowTransaction,
    escrowId: string,
    actorId: string,
    actionKey: string,
  ): Promise<EscrowRecord | null> {
    const priorEvent = await transaction.escrowEvent.findUnique({
      where: { idempotencyKey: actionKey },
    });
    if (!priorEvent) {
      return null;
    }
    if (priorEvent.escrowId !== escrowId || priorEvent.actorId !== actorId) {
      throw new ConflictException(
        'This idempotency key was already used for a different escrow action.',
      );
    }
    return this.getEscrowForMutation(transaction, escrowId);
  }

  private async getUserWalletId(
    transaction: EscrowTransaction,
    userId: string,
  ): Promise<string> {
    const wallet = await transaction.wallet.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!wallet) {
      throw new NotFoundException(
        'An escrow participant wallet is unavailable.',
      );
    }
    return wallet.id;
  }

  private async getSystemWalletId(
    transaction: EscrowTransaction,
    systemAccount: SystemAccount,
  ): Promise<string> {
    const wallet = await transaction.wallet.findUnique({
      where: { systemAccount },
      select: { id: true },
    });
    if (!wallet) {
      throw new NotFoundException(
        `The ${systemAccount} system wallet is unavailable.`,
      );
    }
    return wallet.id;
  }

  private async lockEscrow(
    transaction: EscrowTransaction,
    escrowId: string,
  ): Promise<void> {
    await transaction.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "Escrow" WHERE "id" = ${escrowId} FOR UPDATE`,
    );
  }

  private getRequestedDates(input: CreateEscrowInput): {
    scheduledAt: Date | null;
    deliveryDeadline: Date | null;
    cancellationCutoffAt: Date | null;
  } {
    const now = Date.now();
    if (input.mode === EscrowMode.SCHEDULED) {
      const scheduledAt = new Date(input.scheduledAt!);
      if (scheduledAt.getTime() <= now) {
        throw new ConflictException('Scheduled release must be in the future.');
      }
      return {
        scheduledAt,
        deliveryDeadline: null,
        cancellationCutoffAt: new Date(
          scheduledAt.getTime() - this.cancellationCutoffMinutes * 60_000,
        ),
      };
    }

    const deliveryDeadline = new Date(input.deliveryDeadline!);
    if (deliveryDeadline.getTime() <= now) {
      throw new ConflictException('Delivery deadline must be in the future.');
    }
    return {
      scheduledAt: null,
      deliveryDeadline,
      cancellationCutoffAt: null,
    };
  }

  private assertSameCreateRequest(
    existing: Pick<
      EscrowRecord,
      | 'buyerId'
      | 'sellerId'
      | 'mode'
      | 'amount'
      | 'scheduledAt'
      | 'deliveryDeadline'
      | 'terms'
    >,
    sellerId: string,
    input: CreateEscrowInput,
  ): void {
    if (
      existing.sellerId !== sellerId ||
      existing.mode !== input.mode ||
      existing.amount !== input.amount ||
      existing.terms !== input.terms ||
      existing.scheduledAt?.toISOString() !==
        (input.scheduledAt
          ? new Date(input.scheduledAt).toISOString()
          : undefined) ||
      existing.deliveryDeadline?.toISOString() !==
        (input.deliveryDeadline
          ? new Date(input.deliveryDeadline).toISOString()
          : undefined)
    ) {
      throw new ConflictException(
        'This idempotency key was already used for a different escrow.',
      );
    }
  }

  private actionKey(
    actorId: string,
    action: string,
    clientIdempotencyKey: string,
  ): string {
    return `escrow-action:${action}:${actorId}:${clientIdempotencyKey}`;
  }

  private toEscrow(escrow: EscrowRecord): Escrow {
    return {
      id: escrow.id,
      buyerId: escrow.buyerId,
      sellerId: escrow.sellerId,
      buyer: toProfile(escrow.buyer),
      seller: toProfile(escrow.seller),
      mode: escrow.mode,
      amount: escrow.amount.toString(),
      feeAmount: escrow.feeAmount.toString(),
      status: escrow.status,
      scheduledAt: escrow.scheduledAt?.toISOString() ?? null,
      deliveryDeadline: escrow.deliveryDeadline?.toISOString() ?? null,
      cancellationCutoffAt: escrow.cancellationCutoffAt?.toISOString() ?? null,
      deliveredAt: escrow.deliveredAt?.toISOString() ?? null,
      inspectionEndsAt: escrow.inspectionEndsAt?.toISOString() ?? null,
      terms: escrow.terms,
      resolution: escrow.resolution,
      buyerPercent: escrow.buyerPercent,
      resolutionReason: escrow.resolutionReason,
      createdAt: escrow.createdAt.toISOString(),
      updatedAt: escrow.updatedAt.toISOString(),
      events: escrow.events.map((event) => ({
        id: event.id,
        actorId: event.actorId,
        actorName: event.actor?.displayName ?? null,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        reason: event.reason,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }
}
