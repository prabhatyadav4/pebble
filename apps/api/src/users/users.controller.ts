import {
  Body,
  Controller,
  Get,
  Patch,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  profileUpdateInputSchema,
  profileSchema,
  userSearchQuerySchema,
  type Profile,
  type ProfileUpdateInput,
  type UserSearchQuery,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import type { PublicUser } from '@pebble/shared';
import { UsersService } from './users.service';

@Controller()
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  getProfile(@CurrentUser() user: PublicUser): Promise<Profile> {
    return this.usersService.getProfile(user.id);
  }

  @Get('profile/receive-link')
  getReceiveLink(@CurrentUser() user: PublicUser): Promise<{ url: string }> {
    return this.usersService.getReceiveLink(user.id);
  }

  @Patch('profile')
  updateProfile(
    @CurrentUser() user: PublicUser,
    @Body(new ZodValidationPipe(profileUpdateInputSchema))
    input: ProfileUpdateInput,
  ): Promise<Profile> {
    return this.usersService.updateProfile(user.id, input);
  }

  @Get('users/search')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  search(
    @CurrentUser() user: PublicUser,
    @Query(new ZodValidationPipe(userSearchQuerySchema))
    query: UserSearchQuery,
  ): Promise<Profile[]> {
    return this.usersService.searchByUsername(user.id, query.username);
  }

  @Get('users/public/:publicId')
  getPublicUser(
    @Param('publicId', new ZodValidationPipe(profileSchema.shape.publicId))
    publicId: string,
  ): Promise<Profile> {
    return this.usersService.findByPublicId(publicId);
  }
}
