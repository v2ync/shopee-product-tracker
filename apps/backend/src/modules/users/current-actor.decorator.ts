import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthenticatedRequest } from './actor.guard';
import type { Actor } from './actor.interface';

export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => {
  const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.actor) {
    throw new UnauthorizedException({
      code: 'FORBIDDEN',
      message: 'Actor context is missing.',
    });
  }
  return req.actor;
});
