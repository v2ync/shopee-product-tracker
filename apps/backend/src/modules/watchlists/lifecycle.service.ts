import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { TrackingPriority, WatchLifecycle } from '@prisma/client';
import { ensureDefaultCollection } from './watchlist-helpers';
import { CLOCK, type Clock } from '../../common/clock';
import { hashIdempotencyKey, hashPayload } from '../../common/idempotency';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isCalendarDate, parsePositiveVnd } from '../../providers/addlivetag/mapper';
import type { Actor } from '../users/actor.interface';

export const TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 86_400_000;
const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

const PRIORITY_RANK: Record<TrackingPriority, number> = {
  LOW: 1,
  NORMAL: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export interface ActiveDemandSummary {
  hasDemand: boolean;
  activeWatcherCount: number;
  highestPriority: TrackingPriority | null;
}

export interface RecordPurchaseInput {
  paidTotalVnd: string;
  quantity: number;
  purchasedOn: string;
  trackAfterPurchase: boolean;
  note?: string;
  referencePriceVnd?: string;
}

@Injectable()
export class LifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async activeDemand(
    subjectId: string,
    _now: Date = this.clock.now(),
  ): Promise<ActiveDemandSummary> {
    const activeItems = await this.prisma.watchItem.findMany({
      where: {
        subjectId,
        OR: [
          { lifecycle: WatchLifecycle.TRACKING },
          { lifecycle: WatchLifecycle.PURCHASED, trackAfterPurchase: true },
        ],
      },
      select: { priority: true },
    });

    if (activeItems.length === 0) {
      return { hasDemand: false, activeWatcherCount: 0, highestPriority: null };
    }

    let highest: TrackingPriority = TrackingPriority.LOW;
    for (const item of activeItems) {
      if (PRIORITY_RANK[item.priority] > PRIORITY_RANK[highest]) {
        highest = item.priority;
      }
    }

    return {
      hasDemand: true,
      activeWatcherCount: activeItems.length,
      highestPriority: highest,
    };
  }

  async hasActiveProductDemand(productId: string): Promise<boolean> {
    const count = await this.prisma.watchItem.count({
      where: {
        productId,
        OR: [
          { lifecycle: WatchLifecycle.TRACKING },
          { lifecycle: WatchLifecycle.PURCHASED, trackAfterPurchase: true },
        ],
      },
    });
    return count > 0;
  }

  validateLifecycleTransition(current: WatchLifecycle, target: WatchLifecycle): void {
    if (current === target) return;
    if (current === WatchLifecycle.DELETED) {
      throw new UnprocessableEntityException({
        code: 'INVALID_LIFECYCLE_TRANSITION',
        message: 'Use the restore endpoint to recover a deleted watch item.',
      });
    }
    if (current === WatchLifecycle.ARCHIVED) {
      if (target !== WatchLifecycle.TRACKING && target !== WatchLifecycle.DELETED) {
        throw new UnprocessableEntityException({
          code: 'INVALID_LIFECYCLE_TRANSITION',
          message: 'Archived items can only be reactivated to TRACKING or deleted.',
        });
      }
    }
  }

  async softDelete(actor: Actor, itemId: string) {
    const existing = await this.prisma.watchItem.findFirst({
      where: { id: itemId, ownerId: actor.id },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Watch item not found.' });
    }
    if (existing.lifecycle === WatchLifecycle.DELETED) {
      return existing;
    }

    return this.prisma.watchItem.update({
      where: { id: existing.id },
      data: {
        previousState: existing.lifecycle,
        lifecycle: WatchLifecycle.DELETED,
        deletedAt: this.clock.now(),
      },
    });
  }

  async restore(actor: Actor, itemId: string) {
    const existing = await this.prisma.watchItem.findFirst({
      where: { id: itemId, ownerId: actor.id },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Watch item not found.' });
    }
    if (existing.lifecycle !== WatchLifecycle.DELETED || !existing.deletedAt) {
      throw new UnprocessableEntityException({
        code: 'INVALID_LIFECYCLE_TRANSITION',
        message: 'Watch item is not in the trash.',
      });
    }

    const now = this.clock.now();
    const deadlineMs = existing.deletedAt.getTime() + TRASH_RETENTION_DAYS * MS_PER_DAY;
    if (now.getTime() >= deadlineMs) {
      throw new UnprocessableEntityException({
        code: 'TRASH_RETENTION_EXPIRED',
        message: 'Watch item has passed the 30-day trash recovery window.',
      });
    }

    const targetLifecycle =
      existing.previousState && existing.previousState !== WatchLifecycle.DELETED
        ? existing.previousState
        : WatchLifecycle.TRACKING;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.watchItem.update({
        where: { id: existing.id },
        data: {
          lifecycle: targetLifecycle,
          previousState: null,
          deletedAt: null,
        },
      });

      const memberships = await tx.membership.count({
        where: { ownerId: actor.id, itemId: existing.id },
      });
      if (memberships === 0) {
        const defaultCol = await ensureDefaultCollection(tx, actor.id);
        await tx.membership.upsert({
          where: {
            ownerId_itemId_collectionId: {
              ownerId: actor.id,
              itemId: existing.id,
              collectionId: defaultCol.id,
            },
          },
          update: {},
          create: {
            ownerId: actor.id,
            itemId: existing.id,
            collectionId: defaultCol.id,
          },
        });
      }

      return updated;
    });
  }

  async purgeExpiredTrash(now: Date = this.clock.now(), batchLimit = 100): Promise<number> {
    const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * MS_PER_DAY);
    const expired = await this.prisma.watchItem.findMany({
      where: {
        lifecycle: WatchLifecycle.DELETED,
        deletedAt: { lte: cutoff },
      },
      select: { id: true, ownerId: true },
      take: batchLimit,
    });

    if (expired.length === 0) return 0;

    return this.prisma.$transaction(async (tx) => {
      let deletedCount = 0;
      for (const row of expired) {
        // Cascade deletes memberships, item_tags, and purchases; shared catalog is NEVER deleted!
        await tx.watchItem.delete({ where: { id: row.id } });
        deletedCount += 1;
      }
      return deletedCount;
    });
  }

  async recordPurchase(
    actor: Actor,
    itemId: string,
    input: RecordPurchaseInput,
    idempotencyKey?: string,
  ) {
    const paidVnd = parsePositiveVnd(input.paidTotalVnd);
    if (!paidVnd) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'paidTotalVnd must be a positive integer string.',
      });
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'quantity must be a positive integer.',
      });
    }
    if (!isCalendarDate(input.purchasedOn)) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'purchasedOn must be a valid YYYY-MM-DD calendar date.',
      });
    }
    let referenceVnd: bigint | null = null;
    if (input.referencePriceVnd !== undefined) {
      const parsedRef = parsePositiveVnd(input.referencePriceVnd);
      if (!parsedRef) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'referencePriceVnd must be a positive integer string.',
        });
      }
      referenceVnd = BigInt(parsedRef);
    }

    const route = `/api/v1/watch-items/${itemId}/purchases`;
    const payloadHash = hashPayload({
      paidTotalVnd: paidVnd,
      quantity: input.quantity,
      purchasedOn: input.purchasedOn,
      trackAfterPurchase: input.trackAfterPurchase,
      note: input.note?.trim() ?? null,
      referencePriceVnd: referenceVnd?.toString() ?? null,
    });
    const keyHash = idempotencyKey ? hashIdempotencyKey(idempotencyKey) : null;

    return this.prisma.$transaction(async (tx) => {
      if (keyHash) {
        const existingReceipt = await tx.requestReceipt.findUnique({
          where: {
            ownerId_method_route_keyHash: {
              ownerId: actor.id,
              method: 'POST',
              route,
              keyHash,
            },
          },
        });
        if (existingReceipt) {
          if (existingReceipt.payloadHash !== payloadHash) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'Idempotency-Key was reused with a different purchase payload.',
            });
          }
          if (existingReceipt.resultId) {
            const existingPurchase = await tx.purchase.findFirst({
              where: { id: existingReceipt.resultId, ownerId: actor.id },
            });
            if (existingPurchase) {
              return this.serializePurchase(existingPurchase, input.trackAfterPurchase);
            }
          }
        }
      }

      const item = await tx.watchItem.findFirst({
        where: { id: itemId, ownerId: actor.id },
      });
      if (!item) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Watch item not found.' });
      }
      if (item.lifecycle === WatchLifecycle.DELETED) {
        throw new UnprocessableEntityException({
          code: 'INVALID_LIFECYCLE_TRANSITION',
          message: 'Cannot record a purchase for a deleted watch item.',
        });
      }

      const purchase = await tx.purchase.create({
        data: {
          ownerId: actor.id,
          itemId: item.id,
          paidTotalVnd: BigInt(paidVnd),
          quantity: input.quantity,
          purchasedOn: new Date(`${input.purchasedOn}T00:00:00.000Z`),
          note: input.note?.trim() || null,
          referencePriceVnd: referenceVnd,
        },
      });

      await tx.watchItem.update({
        where: { id: item.id },
        data: {
          lifecycle: WatchLifecycle.PURCHASED,
          trackAfterPurchase: input.trackAfterPurchase,
        },
      });

      if (keyHash) {
        await tx.requestReceipt.create({
          data: {
            ownerId: actor.id,
            method: 'POST',
            route,
            keyHash,
            payloadHash,
            resultKind: 'purchase',
            resultId: purchase.id,
            statusCode: 201,
            expiresAt: new Date(this.clock.now().getTime() + RECEIPT_TTL_MS),
          },
        });
      }

      return this.serializePurchase(purchase, input.trackAfterPurchase);
    });
  }

  private serializePurchase(
    purchase: {
      id: string;
      itemId: string;
      paidTotalVnd: bigint;
      quantity: number;
      purchasedOn: Date;
      note: string | null;
      referencePriceVnd: bigint | null;
      createdAt: Date;
    },
    trackAfterPurchase: boolean,
  ) {
    return {
      id: purchase.id,
      itemId: purchase.itemId,
      paidTotalVnd: purchase.paidTotalVnd.toString(),
      quantity: purchase.quantity,
      purchasedOn: purchase.purchasedOn.toISOString().slice(0, 10),
      note: purchase.note,
      referencePriceVnd: purchase.referencePriceVnd ? purchase.referencePriceVnd.toString() : null,
      lifecycle: WatchLifecycle.PURCHASED,
      trackAfterPurchase,
      createdAt: purchase.createdAt.toISOString(),
    };
  }
}
