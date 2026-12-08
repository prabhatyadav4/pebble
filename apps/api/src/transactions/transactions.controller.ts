import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  transactionQuerySchema,
  type TransactionPage,
  type TransactionQuery,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { PublicUser } from '@pebble/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { TransactionsService } from './transactions.service';

@Controller('transactions')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  list(
    @CurrentUser() user: PublicUser,
    @Query(new ZodValidationPipe(transactionQuerySchema))
    query: TransactionQuery,
  ): Promise<TransactionPage> {
    return this.transactionsService.list(user.id, query);
  }
}
