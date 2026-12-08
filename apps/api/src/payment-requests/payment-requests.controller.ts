import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  idempotencyKeySchema,
  paymentRequestAcceptInputSchema,
  paymentRequestInputSchema,
  type PaymentRequest,
  type PaymentRequestAcceptInput,
  type PaymentRequestInput,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import type { PublicUser } from '@pebble/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { PaymentRequestsService } from './payment-requests.service';

const requestIdSchema = z.string().min(1).max(64);
const directionSchema = z.enum(['INCOMING', 'OUTGOING']).optional();

@Controller('payment-requests')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class PaymentRequestsController {
  constructor(
    private readonly paymentRequestsService: PaymentRequestsService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: PublicUser,
    @Query('direction', new ZodValidationPipe(directionSchema))
    direction?: 'INCOMING' | 'OUTGOING',
  ): Promise<PaymentRequest[]> {
    return this.paymentRequestsService.list(user.id, direction);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @CurrentUser() user: PublicUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(paymentRequestInputSchema))
    input: PaymentRequestInput,
  ): Promise<PaymentRequest> {
    return this.paymentRequestsService.create(
      user.id,
      input,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':id/accept')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  accept(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(requestIdSchema)) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(paymentRequestAcceptInputSchema))
    input: PaymentRequestAcceptInput,
  ): Promise<PaymentRequest> {
    return this.paymentRequestsService.accept(
      user.id,
      id,
      input.pin,
      this.requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post(':id/decline')
  decline(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(requestIdSchema)) id: string,
  ): Promise<PaymentRequest> {
    return this.paymentRequestsService.decline(user.id, id);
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
