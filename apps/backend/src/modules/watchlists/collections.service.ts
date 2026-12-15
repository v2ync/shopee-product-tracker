import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Collection, Prisma } from '@prisma/client';
import { ensureDefaultCollection, normalizeLabel } from './watchlist-helpers';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Actor } from '../users/actor.interface';

function isUniqueError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureDefault(
    ownerId: string,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<Collection> {
    return ensureDefaultCollection(tx, ownerId);
  }

  async list(actor: Actor) {
    await this.ensureDefault(actor.id);
    const collections = await this.prisma.collection.findMany({
      where: { ownerId: actor.id },
      include: { _count: { select: { memberships: true } } },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    return collections.map((c) => ({
      id: c.id,
      name: c.name,
      isDefault: c.isDefault,
      itemCount: c._count.memberships,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async create(actor: Actor, dto: { name: string }) {
    const trimmed = dto.name.trim();
    if (!trimmed) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'Collection name required.',
      });
    }
    const normalizedName = normalizeLabel(trimmed);
    try {
      const created = await this.prisma.collection.create({
        data: {
          ownerId: actor.id,
          name: trimmed,
          normalizedName,
          isDefault: false,
        },
      });
      return {
        id: created.id,
        name: created.name,
        isDefault: created.isDefault,
        itemCount: 0,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      };
    } catch (error) {
      if (isUniqueError(error)) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: 'A collection with this name already exists.',
        });
      }
      throw error;
    }
  }

  async update(actor: Actor, id: string, dto: { name: string }) {
    const existing = await this.prisma.collection.findFirst({
      where: { id, ownerId: actor.id },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Collection not found.' });
    }
    const trimmed = dto.name.trim();
    if (!trimmed) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'Collection name required.',
      });
    }
    const normalizedName = normalizeLabel(trimmed);
    try {
      const updated = await this.prisma.collection.update({
        where: { id: existing.id },
        data: { name: trimmed, normalizedName },
        include: { _count: { select: { memberships: true } } },
      });
      return {
        id: updated.id,
        name: updated.name,
        isDefault: updated.isDefault,
        itemCount: updated._count.memberships,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    } catch (error) {
      if (isUniqueError(error)) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: 'A collection with this name already exists.',
        });
      }
      throw error;
    }
  }

  async remove(actor: Actor, id: string): Promise<void> {
    const existing = await this.prisma.collection.findFirst({
      where: { id, ownerId: actor.id },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Collection not found.' });
    }
    if (existing.isDefault) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'Default collection cannot be deleted.',
      });
    }
    // Cascade removes memberships ONLY; watch_items stay intact.
    await this.prisma.collection.delete({ where: { id: existing.id } });
  }

  async attachItem(actor: Actor, collectionId: string, itemId: string): Promise<void> {
    const [collection, item] = await Promise.all([
      this.prisma.collection.findFirst({ where: { id: collectionId, ownerId: actor.id } }),
      this.prisma.watchItem.findFirst({ where: { id: itemId, ownerId: actor.id } }),
    ]);
    if (!collection || !item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Collection or watch item not found.',
      });
    }

    await this.prisma.membership.upsert({
      where: {
        ownerId_itemId_collectionId: {
          ownerId: actor.id,
          itemId: item.id,
          collectionId: collection.id,
        },
      },
      update: {},
      create: {
        ownerId: actor.id,
        itemId: item.id,
        collectionId: collection.id,
      },
    });
  }

  async detachItem(actor: Actor, collectionId: string, itemId: string): Promise<void> {
    const [collection, item] = await Promise.all([
      this.prisma.collection.findFirst({ where: { id: collectionId, ownerId: actor.id } }),
      this.prisma.watchItem.findFirst({ where: { id: itemId, ownerId: actor.id } }),
    ]);
    if (!collection || !item) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Collection or watch item not found.',
      });
    }

    await this.prisma.membership.deleteMany({
      where: {
        ownerId: actor.id,
        itemId: item.id,
        collectionId: collection.id,
      },
    });
  }

  async verifyOwnedCollectionIds(
    ownerId: string,
    collectionIds: readonly string[],
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<string[]> {
    const unique = [...new Set(collectionIds)];
    if (unique.length === 0) return [];
    const found = await tx.collection.findMany({
      where: { ownerId, id: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw new NotFoundException({
        code: 'SCOPE_NOT_FOUND',
        message: 'One or more collections were not found for the current owner.',
      });
    }
    return unique;
  }
}
