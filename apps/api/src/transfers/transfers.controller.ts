import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  idempotencyKeySchema,
  transferInputSchema,
  type TransferInput,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { PublicUser } from '@pebble/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { TransfersService } from './transfers.service';

@Controller('transfers')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  send(
    @CurrentUser() user: PublicUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(transferInputSchema)) input: TransferInput,
  ) {
    const parsedKey = idempotencyKeySchema.safeParse(idempotencyKey);
    if (!parsedKey.success) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required.',
      );
    }
    return this.transfersService.send(user.id, input, parsedKey.data);
  }
}
