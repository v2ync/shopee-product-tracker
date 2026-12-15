import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Actor } from './actor.interface';

const LOCAL_OWNER_LOGIN = 'local-owner';

@Injectable()
export class ActorService {
  constructor(private readonly prisma: PrismaService) {}

  // Local Owner mode always resolves the server-side owner from DB; client headers/body are ignored.
  async resolveActor(): Promise<Actor> {
    const owner = await this.prisma.user.findUnique({
      where: { login: LOCAL_OWNER_LOGIN },
      select: { id: true, login: true, role: true, enabled: true },
    });

    if (!owner || !owner.enabled) {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Local owner account is not initialized. Run database seed first.',
      });
    }

    return {
      id: owner.id,
      login: owner.login,
      role: owner.role,
    };
  }
}
