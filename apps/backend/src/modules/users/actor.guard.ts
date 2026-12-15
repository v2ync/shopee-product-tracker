import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { Actor } from './actor.interface';
import { ActorService } from './actor.service';

export interface AuthenticatedRequest extends Request {
  actor?: Actor;
}

@Injectable()
export class ActorGuard implements CanActivate {
  constructor(private readonly actorService: ActorService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    req.actor = await this.actorService.resolveActor();
    return true;
  }
}
