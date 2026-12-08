import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { PublicUser } from '@pebble/shared';
import type { AuthenticatedRequest } from '../auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): PublicUser | undefined =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
