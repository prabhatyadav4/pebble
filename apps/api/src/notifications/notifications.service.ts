import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type NotificationType } from '@prisma/client';
import type { PebbleNotification } from '@pebble/shared';
import { PrismaService } from '../prisma/prisma.service';

type NewNotification = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Prisma.InputJsonObject;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  create(
    transaction: Prisma.TransactionClient,
    input: NewNotification,
  ): Promise<unknown> {
    return transaction.notification.create({
      data: {
        ...input,
        ...(input.data ? { data: input.data } : {}),
      },
    });
  }

  async list(userId: string): Promise<PebbleNotification[]> {
    const notifications = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
    return notifications.map((notification) => {
      if (
        notification.data !== null &&
        (typeof notification.data !== 'object' ||
          Array.isArray(notification.data))
      ) {
        throw new InternalServerErrorException(
          'A notification contains invalid data.',
        );
      }
      return {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        data: notification.data,
        readAt: notification.readAt?.toISOString() ?? null,
        createdAt: notification.createdAt.toISOString(),
      };
    });
  }

  async markRead(userId: string, notificationId: string): Promise<void> {
    const updated = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (updated.count > 0) {
      return;
    }

    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found.');
    }
  }
}
