import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentRequestStatus, Prisma } from '@prisma/client';
import type { PaymentRequest, PaymentRequestInput } from '@pebble/shared';
import { AuthService } from '../auth/auth.service';
import type { PinAttempt } from '../auth/auth.types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { toProfile, UsersService } from '../users/users.service';
import { TransfersService } from '../transfers/transfers.service';

const REQUEST_INCLUDE = {
  requester: {
    select: {
      id: true,
      publicId: true,
      username: true,
      displayName: true,
      avatar: true,
      status: true,
    },
  },
  recipient: {
    select: {
      id: true,
      publicId: true,
      username: true,
      displayName: true,
      avatar: true,
      status: true,
    },
  },
} as const;

type RequestRecord = Prisma.PaymentRequestGetPayload<{
  include: typeof REQUEST_INCLUDE;
}>;
type AcceptOutcome =
  | { kind: 'pin-failed'; attempt: PinAttempt }
  | { kind: 'accepted'; request: RequestRecord };

@Injectable()
export class PaymentRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly transfersService: TransfersService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async list(userId: string, direction?: 'INCOMING' | 'OUTGOING') {
    const requests = await this.prisma.paymentRequest.findMany({
      where: {
        ...(direction === 'INCOMING'
          ? { recipientId: userId }
          : direction === 'OUTGOING'
            ? { requesterId: userId }
            : { OR: [{ recipientId: userId }, { requesterId: userId }] }),
      },
      include: REQUEST_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
    return requests.map((request) => this.toRequest(request, userId));
  }

  async create(
    requesterId: string,
    input: PaymentRequestInput,
    clientIdempotencyKey: string,
  ): Promise<PaymentRequest> {
    const key = `request:${requesterId}:${clientIdempotencyKey}`;
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const recipient = await this.usersService.resolveTarget(
          transaction,
          input,
        );
        if (recipient.id === requesterId) {
          throw new ConflictException(
            'You cannot request Pebbles from yourself.',
          );
        }
        const prior = await transaction.paymentRequest.findUnique({
          where: { idempotencyKey: key },
          include: REQUEST_INCLUDE,
        });
        if (prior) {
          this.assertSameRequest(prior, requesterId, recipient.id, input);
          return this.toRequest(prior, requesterId);
        }

        const request = await transaction.paymentRequest.create({
          data: {
            requesterId,
            recipientId: recipient.id,
            amount: input.amount,
            note: input.note || null,
            idempotencyKey: key,
          },
          include: REQUEST_INCLUDE,
        });
        const requester = request.requester;
        await this.notificationsService.create(transaction, {
          userId: recipient.id,
          type: 'PAYMENT_REQUEST_RECEIVED',
          title: 'Pebble payment request',
          body: `${requester.displayName} requested ${request.amount.toString()} Pebbles from you.`,
          data: { requestId: request.id },
        });
        return this.toRequest(request, requesterId);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.paymentRequest.findUnique({
          where: { idempotencyKey: key },
          include: REQUEST_INCLUDE,
        });
        if (existing) {
          const recipient = input.publicId
            ? await this.prisma.user.findUnique({
                where: { publicId: input.publicId },
                select: { id: true },
              })
            : input.toUserId
              ? await this.prisma.user.findUnique({
                  where: { id: input.toUserId },
                  select: { id: true },
                })
              : null;
          if (recipient) {
            this.assertSameRequest(existing, requesterId, recipient.id, input);
            return this.toRequest(existing, requesterId);
          }
        }
      }
      throw error;
    }
  }

  async accept(
    userId: string,
    requestId: string,
    pin: string,
    clientIdempotencyKey: string,
  ): Promise<PaymentRequest> {
    const outcome = await this.prisma.$transaction<AcceptOutcome>(
      async (transaction) => {
        await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "PaymentRequest" WHERE "id" = ${requestId} FOR UPDATE`,
        );
        const request = await transaction.paymentRequest.findUnique({
          where: { id: requestId },
          include: REQUEST_INCLUDE,
        });
        if (!request || request.recipientId !== userId) {
          throw new NotFoundException('Payment request not found.');
        }

        const attempt = await this.authService.verifyPinInTransaction(
          transaction,
          userId,
          pin,
        );
        if (attempt.kind !== 'verified') {
          return { kind: 'pin-failed', attempt };
        }

        if (request.status === PaymentRequestStatus.ACCEPTED) {
          return { kind: 'accepted', request };
        }
        if (request.status !== PaymentRequestStatus.PENDING) {
          throw new ConflictException(
            'This payment request is no longer pending.',
          );
        }

        const transfer = await this.transfersService.postTransferInTransaction(
          transaction,
          {
            senderUserId: request.recipientId,
            recipientUserId: request.requesterId,
            amount: request.amount,
            note: request.note,
            idempotencyKey: `request-accept:${request.id}:${clientIdempotencyKey}`,
            referenceType: 'PAYMENT_REQUEST',
            referenceId: request.id,
            requestId: request.id,
          },
        );
        const accepted = await transaction.paymentRequest.update({
          where: { id: request.id },
          data: {
            status: PaymentRequestStatus.ACCEPTED,
            acceptedTransactionId: transfer.transaction.id,
          },
          include: REQUEST_INCLUDE,
        });

        await this.notificationsService.create(transaction, {
          userId: request.requesterId,
          type: 'PAYMENT_RECEIVED',
          title: 'Pebbles received',
          body: `${request.recipient.displayName} paid your request for ${request.amount.toString()} Pebbles.`,
          data: {
            transactionId: transfer.transaction.id,
            requestId: request.id,
          },
        });
        await this.notificationsService.create(transaction, {
          userId: request.requesterId,
          type: 'PAYMENT_REQUEST_ACCEPTED',
          title: 'Request paid',
          body: `${request.recipient.displayName} accepted your payment request.`,
          data: { requestId: request.id },
        });
        return { kind: 'accepted', request: accepted };
      },
    );

    if (outcome.kind === 'pin-failed') {
      this.authService.raisePinAttemptError(outcome.attempt);
      throw new Error('PIN verification error handler returned unexpectedly.');
    }
    return this.toRequest(outcome.request, userId);
  }

  async decline(userId: string, requestId: string): Promise<PaymentRequest> {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "PaymentRequest" WHERE "id" = ${requestId} FOR UPDATE`,
      );
      const request = await transaction.paymentRequest.findUnique({
        where: { id: requestId },
        include: REQUEST_INCLUDE,
      });
      if (!request || request.recipientId !== userId) {
        throw new NotFoundException('Payment request not found.');
      }
      if (request.status !== PaymentRequestStatus.PENDING) {
        throw new ConflictException(
          'This payment request is no longer pending.',
        );
      }
      const declined = await transaction.paymentRequest.update({
        where: { id: requestId },
        data: { status: PaymentRequestStatus.DECLINED },
        include: REQUEST_INCLUDE,
      });
      await this.notificationsService.create(transaction, {
        userId: request.requesterId,
        type: 'PAYMENT_REQUEST_DECLINED',
        title: 'Request declined',
        body: `${request.recipient.displayName} declined your payment request.`,
        data: { requestId },
      });
      return this.toRequest(declined, userId);
    });
  }

  private assertSameRequest(
    existing: RequestRecord,
    requesterId: string,
    recipientId: string,
    input: PaymentRequestInput,
  ): void {
    if (
      existing.requesterId !== requesterId ||
      existing.recipientId !== recipientId ||
      existing.amount !== input.amount ||
      existing.note !== (input.note || null)
    ) {
      throw new ConflictException(
        'This idempotency key was already used for a different request.',
      );
    }
  }

  private toRequest(request: RequestRecord, userId: string): PaymentRequest {
    const isRequester = request.requesterId === userId;
    return {
      id: request.id,
      amount: request.amount.toString(),
      note: request.note,
      status: request.status,
      createdAt: request.createdAt.toISOString(),
      direction: isRequester ? 'OUTGOING' : 'INCOMING',
      counterparty: toProfile(
        isRequester ? request.recipient : request.requester,
      ),
    };
  }
}
