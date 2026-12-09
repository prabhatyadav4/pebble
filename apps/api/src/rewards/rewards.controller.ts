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
  idempotencyKeySchema,
  rewardGameClaimInputSchema,
  rewardGameIdSchema,
  type PublicUser,
  type RewardGameClaimInput,
  type RewardGameId,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { RewardsService } from './rewards.service';

@Controller('rewards')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class RewardsController {
  constructor(private readonly rewardsService: RewardsService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  getSummary(@CurrentUser() user: PublicUser) {
    return this.rewardsService.getSummary(user.id);
  }

  @Post('activities/:activityId/start')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  startGame(
    @CurrentUser() user: PublicUser,
    @Param('activityId', new ZodValidationPipe(rewardGameIdSchema))
    gameId: RewardGameId,
  ) {
    return this.rewardsService.startGame(user.id, gameId);
  }

  @Post('activities/:activityId/claim')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  claimGame(
    @CurrentUser() user: PublicUser,
    @Param('activityId', new ZodValidationPipe(rewardGameIdSchema))
    gameId: RewardGameId,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(rewardGameClaimInputSchema))
    input: RewardGameClaimInput,
  ) {
    const parsedKey = idempotencyKeySchema.safeParse(idempotencyKey);
    if (!parsedKey.success) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required.',
      );
    }

    return this.rewardsService.claimGame(
      user.id,
      gameId,
      input,
      parsedKey.data,
    );
  }
}
