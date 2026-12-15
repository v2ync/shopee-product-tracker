import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Actor } from '../users/actor.interface';

@Injectable()
export class JobsService {
  constructor(private readonly prisma: PrismaService) {}

  async getJob(actor: Actor, id: string) {
    const job = await this.prisma.job.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { ordinal: 'asc' },
        },
      },
    });

    if (!job) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Job not found.' });
    }

    if (job.ownerId === null) {
      if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Administrator role required to inspect system jobs.',
        });
      }
    } else if (job.ownerId !== actor.id) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Job not found.' });
    }

    // Never expose other users sharing fetch units! Only return this job's own items.
    return {
      id: job.id,
      kind: job.kind,
      scopeKey: job.scopeKey,
      state: job.state,
      totals: job.totals,
      reason: job.reason,
      startedAt: job.startedAt ? job.startedAt.toISOString() : null,
      finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
      items: job.items.map((item) => ({
        id: item.id,
        ordinal: item.ordinal,
        itemId: item.itemId,
        productId: item.productId,
        sanitizedInput: item.sanitizedInput,
        status: item.status,
        reason: item.reason,
      })),
    };
  }
}
