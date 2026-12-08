import { Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import type { PebbleNotification } from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import type { PublicUser } from '@pebble/shared';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { NotificationsService } from './notifications.service';

const notificationIdSchema = z.string().min(1).max(64);

@Controller('notifications')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  list(@CurrentUser() user: PublicUser): Promise<PebbleNotification[]> {
    return this.notificationsService.list(user.id);
  }

  @Patch(':id/read')
  async markRead(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(notificationIdSchema)) id: string,
  ): Promise<{ success: true }> {
    await this.notificationsService.markRead(user.id, id);
    return { success: true };
  }
}
