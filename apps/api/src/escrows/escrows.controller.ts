import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  createEscrowInputSchema,
  escrowIdSchema,
  escrowPinInputSchema,
  idempotencyKeySchema,
  handoverVerificationInputSchema,
  type CreateEscrowInput,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { PublicUser } from '@pebble/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { EscrowsService } from './escrows.service';

@Controller('escrows')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class EscrowsController {
  constructor(private readonly escrowsService: EscrowsService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  create(
    @CurrentUser() user: PublicUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createEscrowInputSchema))
    input: CreateEscrowInput,
  ) {
    return this.escrowsService.create(
      user.id,
      input,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  list(@CurrentUser() user: PublicUser) {
    return this.escrowsService.listMine(user.id);
  }

  @Get(':id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  get(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
  ) {
    return this.escrowsService.getOne(user.id, escrowId);
  }

  @Post(':id/cancel')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  cancel(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    return this.escrowsService.cancel(
      user.id,
      escrowId,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':id/deliver')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  deliver(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    return this.escrowsService.deliver(
      user.id,
      escrowId,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':id/confirm')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  confirm(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(escrowPinInputSchema)) input: { pin: string },
  ) {
    return this.escrowsService.confirm(
      user.id,
      escrowId,
      input.pin,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':id/handover/verify')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verifyHandover(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(handoverVerificationInputSchema))
    input: { code: string },
  ) {
    return this.escrowsService.verifyHandover(
      user.id,
      escrowId,
      input.code,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  private requireIdempotencyKey(value: string | undefined): string {
    const parsed = idempotencyKeySchema.safeParse(value);
    if (!parsed.success) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required.',
      );
    }
    return parsed.data;
  }
}
