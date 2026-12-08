import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedRequest } from '../auth.types';
import { PUBLIC_USER_SELECT, toPublicUser } from '../auth.utils';

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token, extra] =
      request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token || extra) {
      throw new UnauthorizedException('Please sign in to continue.');
    }

    let subject: string;
    try {
      const payload = await this.jwtService.verifyAsync<{ sub?: unknown }>(
        token,
      );
      if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
        throw new UnauthorizedException('Please sign in to continue.');
      }
      subject = payload.sub;
    } catch (error) {
      if (
        error instanceof Error &&
        ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(
          error.name,
        )
      ) {
        throw new UnauthorizedException('Please sign in to continue.');
      }
      throw error;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: subject },
      select: PUBLIC_USER_SELECT,
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Please sign in to continue.');
    }

    request.user = toPublicUser(user);
    return true;
  }
}
