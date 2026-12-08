import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type {
  AuthSession,
  ChangePinInput,
  LoginInput,
  PublicUser,
  RegisterInput,
  SetPinInput,
  VerifyPinInput,
} from '@pebble/shared';
import type { Request, Response } from 'express';
import {
  changePinInputSchema,
  loginInputSchema,
  registerInputSchema,
  setPinInputSchema,
  verifyPinInputSchema,
} from '@pebble/shared';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from './auth.constants';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import type { SessionWithRefreshToken } from './auth.types';
import { AccessTokenGuard } from './guards/access-token.guard';
import { ZodValidationPipe } from './pipes/zod-validation.pipe';

@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  register(
    @Body(new ZodValidationPipe(registerInputSchema))
    input: RegisterInput,
  ): Promise<PublicUser> {
    return this.authService.register(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(
    @Body(new ZodValidationPipe(loginInputSchema))
    input: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSession> {
    const session = await this.authService.login(
      input,
      request.get('user-agent'),
    );
    this.setRefreshCookie(response, session.refreshToken);
    return this.publicSession(session);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async refresh(
    @Req() request: Request & { cookies?: Record<string, string> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSession> {
    const session = await this.authService.refresh(
      request.cookies?.[REFRESH_COOKIE_NAME],
      request.get('user-agent'),
    );
    this.setRefreshCookie(response, session.refreshToken);
    return this.publicSession(session);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async logout(
    @Req() request: Request & { cookies?: Record<string, string> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    response.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
    });
    await this.authService.logout(request.cookies?.[REFRESH_COOKIE_NAME]);
    return { success: true };
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  me(@CurrentUser() user: PublicUser): PublicUser {
    return user;
  }

  @Post('pin')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AccessTokenGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async setPin(
    @CurrentUser() user: PublicUser,
    @Body(new ZodValidationPipe(setPinInputSchema))
    input: SetPinInput,
  ): Promise<{ success: true }> {
    await this.authService.setPin(user.id, input);
    return { success: true };
  }

  @Post('pin/change')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AccessTokenGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async changePin(
    @CurrentUser() user: PublicUser,
    @Body(new ZodValidationPipe(changePinInputSchema))
    input: ChangePinInput,
  ): Promise<{ success: true }> {
    await this.authService.changePin(user.id, input);
    return { success: true };
  }

  @Post('pin/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AccessTokenGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async verifyPin(
    @CurrentUser() user: PublicUser,
    @Body(new ZodValidationPipe(verifyPinInputSchema))
    input: VerifyPinInput,
  ): Promise<{ verified: true }> {
    await this.authService.verifyPin(user.id, input);
    return { verified: true };
  }

  private setRefreshCookie(response: Response, token: string): void {
    response.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      maxAge: this.authService.getRefreshCookieMaxAge(),
    });
    response.setHeader('Cache-Control', 'no-store');
  }

  private publicSession(session: SessionWithRefreshToken): AuthSession {
    return {
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    };
  }
}
