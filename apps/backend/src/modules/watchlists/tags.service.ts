import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeLabel } from './watchlist-helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Actor } from '../users/actor.interface';

function isUniqueError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: Actor) {
    const tags = await this.prisma.tag.findMany({
      where: { ownerId: actor.id },
      include: { _count: { select: { itemTags: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return tags.map((t) => ({
      id: t.id,
      name: t.name,
      itemCount: t._count.itemTags,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  }

  async create(actor: Actor, dto: { name: string }) {
    const trimmed = dto.name.trim();
    if (!trimmed) {
      throw new BadRequestException({ code: 'INVALID_INPUT', message: 'Tag name required.' });
    }
    const normalizedName = normalizeLabel(trimmed);
    try {
      const created = await this.prisma.tag.create({
        data: { ownerId: actor.id, name: trimmed, normalizedName },
      });
      return {
        id: created.id,
        name: created.name,
        itemCount: 0,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      };
    } catch (error) {
      if (isUniqueError(error)) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: 'A tag with this name already exists.',
        });
      }
      throw error;
    }
  }

  async update(actor: Actor, id: string, dto: { name: string }) {
    const existing = await this.prisma.tag.findFirst({ where: { id, ownerId: actor.id } });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tag not found.' });
    }
    const trimmed = dto.name.trim();
    if (!trimmed) {
      throw new BadRequestException({ code: 'INVALID_INPUT', message: 'Tag name required.' });
    }
    const normalizedName = normalizeLabel(trimmed);
    try {
      const updated = await this.prisma.tag.update({
        where: { id: existing.id },
        data: { name: trimmed, normalizedName },
        include: { _count: { select: { itemTags: true } } },
      });
      return {
        id: updated.id,
        name: updated.name,
        itemCount: updated._count.itemTags,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    } catch (error) {
      if (isUniqueError(error)) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: 'A tag with this name already exists.',
        });
      }
      throw error;
    }
  }

  async remove(actor: Actor, id: string): Promise<void> {
    const existing = await this.prisma.tag.findFirst({ where: { id, ownerId: actor.id } });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tag not found.' });
    }
    await this.prisma.tag.delete({ where: { id: existing.id } });
  }

  async verifyOwnedTagIds(
    ownerId: string,
    tagIds: readonly string[],
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<string[]> {
    const unique = [...new Set(tagIds)];
    if (unique.length === 0) return [];
    const found = await tx.tag.findMany({
      where: { ownerId, id: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw new NotFoundException({
        code: 'SCOPE_NOT_FOUND',
        message: 'One or more tags were not found for the current owner.',
      });
    }
    return unique;
  }
}
