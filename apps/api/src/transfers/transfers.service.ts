import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LedgerDirection,
  Prisma,
  type LedgerTransaction,
} from '@prisma/client';
import type { TransferInput } from '@pebble/shared';
import { AuthService } from '../auth/auth.service';
import type { PinAttempt } from '../auth/auth.types';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  PROFILE_SELECT,
  toProfile,
  UsersService,
  type ProfileRecord,
} from '../users/users.service';

type TransferDetails = {
  senderUserId: string;
  recipientUserId: string;
  amount: bigint;
  note: string | null;
  idempotencyKey: string;
  referenceType?: string;
  referenceId?: string;
  requestId?: string;
};

type PostedTransfer = {
  transaction: LedgerTransaction;
  recipient: ProfileRecord;
  created: boolean;
};

export type TransferResult = {
  id: string;
  amount: string;
  note: string | null;
  status: 'COMPLETED';
  createdAt: string;
  counterparty: ReturnType<typeof toProfile>;
};

type SendOutcome =
  | { kind: 'pin-failed'; attempt: PinAttempt }
  | { kind: 'posted'; transfer: PostedTransfer };

@Injectable()
export class TransfersService {
  private readonly dailyLimit: bigint;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly ledgerService: LedgerService,
    private readonly usersService: UsersService,
    private readonly notificationsService: NotificationsService,
    config: ConfigService,
  ) {
    this.dailyLimit = BigInt(
      config.get<number>('DAILY_SEND_LIMIT_PEBBLES', 100_000),
    );
  }

  async send(
    senderUserId: string,
    input: TransferInput,
    clientIdempotencyKey: string,
  ): Promise<TransferResult> {
    const outcome = await this.prisma.$transaction<SendOutcome>(
      async (transaction) => {
        const attempt = await this.authService.verifyPinInTransaction(
          transaction,
          senderUserId,
          input.pin,
        );
        if (attempt.kind !== 'verified') {
          return { kind: 'pin-failed', attempt };
        }

        const recipient = await this.usersService.resolveTarget(
          transaction,
          input,
        );
        if (recipient.id === senderUserId) {
          throw new ConflictException('You cannot send Pebbles to yourself.');
        }

        const transfer = await this.postTransferInTransaction(transaction, {
          senderUserId,
          recipientUserId: recipient.id,
          amount: input.amount,
          note: input.note || null,
          idempotencyKey: `transfer:${senderUserId}:${clientIdempotencyKey}`,
        });
        if (transfer.created) {
          const sender = await transaction.user.findUniqueOrThrow({
            where: { id: senderUserId },
            select: PROFILE_SELECT,
          });
          await this.notificationsService.create(transaction, {
            userId: recipient.id,
            type: 'PAYMENT_RECEIVED',
            title: 'Pebbles received',
            body: `${sender.displayName} sent you ${input.amount.toString()} Pebbles.`,
            data: {
              transactionId: transfer.transaction.id,
              senderPublicId: sender.publicId,
            },
          });
        }
        return { kind: 'posted', transfer };
      },
    );

    if (outcome.kind === 'pin-failed') {
      this.authService.raisePinAttemptError(outcome.attempt);
      throw new Error('PIN verification error handler returned unexpectedly.');
    }
    return this.toTransferResult(outcome.transfer, senderUserId);
  }

  async postTransferInTransaction(
    transaction: Prisma.TransactionClient,
    details: TransferDetails,
  ): Promise<PostedTransfer> {
    const prior = await transaction.ledgerTransaction.findUnique({
      where: { idempotencyKey: details.idempotencyKey },
    });
    if (prior) {
      this.assertSameTransfer(prior, details);
      const recipient = await this.usersService.resolveTarget(transaction, {
        toUserId: details.recipientUserId,
      });
      return { transaction: prior, recipient, created: false };
    }

    if (details.senderUserId === details.recipientUserId) {
      throw new ConflictException('You cannot send Pebbles to yourself.');
    }

    const accounts = await transaction.user.findMany({
      where: { id: { in: [details.senderUserId, details.recipientUserId] } },
      select: PROFILE_SELECT,
    });
    const sender = accounts.find(
      (account) => account.id === details.senderUserId,
    );
    const recipient = accounts.find(
      (account) => account.id === details.recipientUserId,
    );
    if (
      !sender ||
      sender.status !== 'ACTIVE' ||
      !recipient ||
      recipient.status !== 'ACTIVE'
    ) {
      throw new NotFoundException('A transfer participant is unavailable.');
    }

    const wallets = await transaction.wallet.findMany({
      where: {
        userId: { in: [details.senderUserId, details.recipientUserId] },
      },
      select: { id: true, userId: true },
    });
    const senderWallet = wallets.find(
      (wallet) => wallet.userId === details.senderUserId,
    );
    const recipientWallet = wallets.find(
      (wallet) => wallet.userId === details.recipientUserId,
    );
    if (!senderWallet || !recipientWallet) {
      throw new NotFoundException('A transfer wallet is unavailable.');
    }

    const walletIds = [senderWallet.id, recipientWallet.id].sort();
    await transaction.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "Wallet" WHERE "id" IN (${Prisma.join(walletIds)}) ORDER BY "id" FOR UPDATE`,
    );

    const lockedRetry = await transaction.ledgerTransaction.findUnique({
      where: { idempotencyKey: details.idempotencyKey },
    });
    if (lockedRetry) {
      this.assertSameTransfer(lockedRetry, details);
      return { transaction: lockedRetry, recipient, created: false };
    }

    const midnightUtc = new Date();
    midnightUtc.setUTCHours(0, 0, 0, 0);
    const sentToday = await transaction.ledgerEntry.aggregate({
      where: {
        walletId: senderWallet.id,
        direction: LedgerDirection.DEBIT,
        transaction: {
          is: {
            type: 'TRANSFER',
            createdAt: { gte: midnightUtc },
          },
        },
      },
      _sum: { amount: true },
    });
    const totalSent = sentToday._sum.amount ?? 0n;
    if (totalSent + details.amount > this.dailyLimit) {
      throw new HttpException(
        `Daily send limit is ${this.dailyLimit.toString()} Pebbles.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const posted = await this.ledgerService.postInTransaction(transaction, {
      type: 'TRANSFER',
      idempotencyKey: details.idempotencyKey,
      referenceType: details.referenceType ?? 'TRANSFER',
      referenceId: details.referenceId ?? details.idempotencyKey,
      metadata: {
        senderUserId: details.senderUserId,
        recipientUserId: details.recipientUserId,
        amount: details.amount.toString(),
        note: details.note,
        ...(details.requestId ? { requestId: details.requestId } : {}),
      },
      entries: [
        {
          walletId: senderWallet.id,
          bucket: 'SPENDABLE',
          direction: 'DEBIT',
          amount: details.amount,
        },
        {
          walletId: recipientWallet.id,
          bucket: 'AVAILABLE',
          direction: 'CREDIT',
          amount: details.amount,
        },
      ],
    });
    return { transaction: posted, recipient, created: true };
  }

  private assertSameTransfer(
    existing: LedgerTransaction,
    details: TransferDetails,
  ): void {
    const metadata = existing.metadata;
    if (
      existing.type !== 'TRANSFER' ||
      !metadata ||
      typeof metadata !== 'object' ||
      Array.isArray(metadata) ||
      metadata.senderUserId !== details.senderUserId ||
      metadata.recipientUserId !== details.recipientUserId ||
      metadata.amount !== details.amount.toString() ||
      (metadata.note ?? null) !== details.note ||
      (details.requestId !== undefined &&
        metadata.requestId !== details.requestId)
    ) {
      throw new ConflictException(
        'This idempotency key was already used for a different payment.',
      );
    }
  }

  private toTransferResult(
    transfer: PostedTransfer,
    senderUserId: string,
  ): TransferResult {
    const metadata = transfer.transaction.metadata;
    const record =
      metadata && typeof metadata === 'object' && !Array.isArray(metadata)
        ? metadata
        : {};
    if (record.senderUserId !== senderUserId) {
      throw new ConflictException(
        'This idempotency key belongs to a different payment.',
      );
    }
    return {
      id: transfer.transaction.id,
      amount: String(record.amount),
      note: typeof record.note === 'string' ? record.note : null,
      status: 'COMPLETED',
      createdAt: transfer.transaction.createdAt.toISOString(),
      counterparty: toProfile(transfer.recipient),
    };
  }
}
