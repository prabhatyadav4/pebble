import { Injectable } from '@nestjs/common';
import { Prisma, type LedgerTransactionType } from '@prisma/client';
import type {
  TransactionItem,
  TransactionPage,
  TransactionQuery,
} from '@pebble/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PROFILE_SELECT, toProfile } from '../users/users.service';

const labels: Record<LedgerTransactionType, string> = {
  SIGNUP_GRANT: 'Welcome Pebbles',
  TRANSFER: 'Payment',
  ESCROW_RESERVE: 'Pebbles reserved',
  ESCROW_RELEASE: 'Escrow released',
  ESCROW_REFUND: 'Escrow refunded',
  EARN: 'Pebbles earned',
  FEE_BURN: 'Pebble fee',
  ADMIN_ADJUST: 'Balance adjustment',
};

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    userId: string,
    query: TransactionQuery,
  ): Promise<TransactionPage> {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!wallet) {
      return { items: [], nextCursor: null };
    }

    let counterpartyId: string | undefined;
    if (query.counterparty) {
      const counterparty = await this.prisma.user.findUnique({
        where: { publicId: query.counterparty },
        select: { id: true },
      });
      if (!counterparty) {
        return { items: [], nextCursor: null };
      }
      counterpartyId = counterparty.id;
    }

    const where: Prisma.LedgerTransactionWhereInput = {
      type: query.type,
      createdAt: {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      },
      entries: { some: { walletId: wallet.id } },
      ...(counterpartyId
        ? {
            OR: [
              {
                metadata: {
                  path: ['senderUserId'],
                  equals: counterpartyId,
                },
              },
              {
                metadata: {
                  path: ['recipientUserId'],
                  equals: counterpartyId,
                },
              },
            ],
          }
        : {}),
    };
    const transactions = await this.prisma.ledgerTransaction.findMany({
      where,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: {
        entries: {
          where: { walletId: wallet.id },
          select: { walletId: true, direction: true, amount: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const hasMore = transactions.length > query.limit;
    const page = hasMore ? transactions.slice(0, query.limit) : transactions;
    const metadataRecords = page.map((transaction) =>
      this.jsonObject(transaction.metadata),
    );
    const counterpartIds = [
      ...new Set(
        metadataRecords
          .map((metadata) => {
            if (metadata.senderUserId === userId) {
              return this.stringValue(metadata.recipientUserId);
            }
            if (metadata.recipientUserId === userId) {
              return this.stringValue(metadata.senderUserId);
            }
            return undefined;
          })
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const counterparties = await this.prisma.user.findMany({
      where: { id: { in: counterpartIds } },
      select: PROFILE_SELECT,
    });
    const profiles = new Map(
      counterparties.map((counterparty) => [
        counterparty.id,
        toProfile(counterparty),
      ]),
    );

    const items: TransactionItem[] = page.map((transaction, index) => {
      const metadata = metadataRecords[index];
      const isSender = metadata.senderUserId === userId;
      const debit = transaction.entries
        .filter((entry) => entry.direction === 'DEBIT')
        .reduce((sum, entry) => sum + entry.amount, 0n);
      const credit = transaction.entries
        .filter((entry) => entry.direction === 'CREDIT')
        .reduce((sum, entry) => sum + entry.amount, 0n);
      const direction =
        transaction.type === 'TRANSFER'
          ? isSender
            ? 'OUTGOING'
            : 'INCOMING'
          : transaction.type === 'ESCROW_RESERVE' ||
              transaction.type === 'FEE_BURN'
            ? 'OUTGOING'
            : transaction.type === 'SIGNUP_GRANT' ||
                transaction.type === 'EARN' ||
                transaction.type === 'ESCROW_RELEASE' ||
                transaction.type === 'ESCROW_REFUND'
              ? 'INCOMING'
              : debit > credit
                ? 'OUTGOING'
                : 'INCOMING';
      const amount = debit > credit ? debit : credit;
      const counterpartyIdForItem = isSender
        ? this.stringValue(metadata.recipientUserId)
        : this.stringValue(metadata.senderUserId);
      return {
        id: transaction.id,
        type: transaction.type,
        status: 'COMPLETED',
        direction,
        amount: amount.toString(),
        label:
          transaction.type === 'TRANSFER'
            ? isSender
              ? 'Payment sent'
              : 'Payment received'
            : labels[transaction.type],
        note: this.stringValue(metadata.note) ?? null,
        createdAt: transaction.createdAt.toISOString(),
        counterparty: counterpartyIdForItem
          ? (profiles.get(counterpartyIdForItem) ?? null)
          : null,
      };
    });

    return {
      items,
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    };
  }

  private jsonObject(value: Prisma.JsonValue | null): Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? value
      : {};
  }

  private stringValue(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
  }
}
