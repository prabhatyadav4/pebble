import { Controller, Get, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { WalletSummary } from '@pebble/shared';
import type { PublicUser } from '@pebble/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { WalletService } from './wallet.service';

@Controller('wallet')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  getWallet(@CurrentUser() user: PublicUser): Promise<WalletSummary> {
    return this.walletService.getWallet(user.id);
  }
}
