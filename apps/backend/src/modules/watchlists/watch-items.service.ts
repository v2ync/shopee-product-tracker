import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  FetchMode,
  JobItemStatus,
  JobKind,
  JobState,
  PriceQuality,
  Prisma,
  TrackingPriority,
  WatchLifecycle,
  WatchMatchState,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../common/clock';
import { hashIdempotencyKey, hashPayload } from '../../common/idempotency';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parsePositiveVnd } from '../../providers/addlivetag/mapper';
import { isFreshProofValid } from '../pricing/quality';
import { CatalogService } from '../products/catalog.service';
import { BatchRunner } from '../tracking/batch-runner';
import type { Actor } from '../users/actor.interface';
import { CollectionsService } from './collections.service';
import { LifecycleService } from './lifecycle.service';
import { TagsService } from './tags.service';
import { normalizeLabel } from './watchlist-helpers';

const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

export interface AddWatchItemInput {
  input: string;
  variant?: string;
  variantExternalId?: string;
  targetVnd?: string;
  priority?: TrackingPriority;
  collectionIds?: string[];
  tagIds?: string[];
  note?: string;
  isFavorite?: boolean;
  isPinned?: boolean;
  muted?: boolean;
  notifyEnabled?: boolean;
  saleOptIn?: boolean;
}

export interface UpdateWatchItemInput {
  lifecycle?: WatchLifecycle;
  priority?: TrackingPriority;
  targetVnd?: string | null;
  note?: string | null;
  isFavorite?: boolean;
  isPinned?: boolean;
  muted?: boolean;
  notifyEnabled?: boolean;
  saleOptIn?: boolean;
  fixedCheckSec?: number | null;
  fixedRefreshSec?: number | null;
}

export interface BulkPatchWatchItemsInput {
  ids: string[];
  patch: {
    lifecycle?: WatchLifecycle;
    priority?: TrackingPriority;
    muted?: boolean;
    notifyEnabled?: boolean;
    saleOptIn?: boolean;
    isFavorite?: boolean;
    isPinned?: boolean;
    tagIds?: string[];
    collectionIds?: string[];
  };
}

export interface ListWatchItemsQuery {
  lifecycle?: WatchLifecycle;
  collectionId?: string;
  tagId?: string;
  priority?: TrackingPriority;
  favorite?: boolean;
  view?: 'PRICE_DROP' | 'TARGET_REACHED';
  sort?: string;
  page?: number;
  limit?: number;
}

const WATCH_ITEM_INCLUDE = {
  product: { include: { shop: true } },
  subject: {
    include: {
      priceSeries: {
        include: {
          source: true,
          latestValidPoint: true,
          priceHistory: {
            where: { quality: { notIn: [PriceQuality.SUSPECT, PriceQuality.REJECTED] } },
            orderBy: [{ receivedAt: 'desc' as const }, { seq: 'desc' as const }],
            take: 2,
          },
          dailyPrices: { orderBy: { priceDate: 'desc' as const }, take: 1 },
        },
      },
    },
  },
  memberships: { select: { collectionId: true } },
  itemTags: { select: { tagId: true } },
} satisfies Prisma.WatchItemInclude;

type WatchItemWithRelations = Prisma.WatchItemGetPayload<{ include: typeof WATCH_ITEM_INCLUDE }>;

export function computeSelectionKey(
  variantExternalId?: string | null,
  requestedVariant?: string | null,
): string {
  if (variantExternalId && /^[1-9]\d*$/.test(variantExternalId)) {
    return `sku/${variantExternalId}`;
  }
  if (requestedVariant && requestedVariant.trim().length > 0) {
    return `label/${normalizeLabel(requestedVariant)}`;
  }
  return 'listing';
}

export type AddWatchItemResponse =
  | { kind: 'watch_item'; statusCode: 201; item: ReturnType<WatchItemsService['serializeItem']> }
  | { kind: 'pending_job'; statusCode: 202; jobId: string; state: JobState; reason: string };

@Injectable()
export class WatchItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogService: CatalogService,
    private readonly collectionsService: CollectionsService,
    private readonly tagsService: TagsService,
    private readonly lifecycleService: LifecycleService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Optional() @Inject(forwardRef(() => BatchRunner)) private readonly batchRunner?: BatchRunner,
  ) {}

  async addItem(
    actor: Actor,
    dto: AddWatchItemInput,
    idempotencyKey?: string,
  ): Promise<AddWatchItemResponse> {
    let targetBigInt: bigint | null = null;
    if (dto.targetVnd !== undefined) {
      const parsedTarget = parsePositiveVnd(dto.targetVnd);
      if (!parsedTarget) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'targetVnd must be a positive integer string.',
        });
      }
      targetBigInt = BigInt(parsedTarget);
    }

    const route = '/api/v1/watch-items';
    const payloadHash = hashPayload(dto);
    const keyHash = idempotencyKey ? hashIdempotencyKey(idempotencyKey) : null;

    if (keyHash) {
      const receipt = await this.prisma.requestReceipt.findUnique({
        where: {
          ownerId_method_route_keyHash: {
            ownerId: actor.id,
            method: 'POST',
            route,
            keyHash,
          },
        },
      });
      if (receipt) {
        if (receipt.payloadHash !== payloadHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_CONFLICT',
            message: 'Idempotency-Key was reused with a different payload.',
          });
        }
        if (receipt.resultKind === 'watch_item' && receipt.resultId) {
          const existing = await this.getItem(actor, receipt.resultId);
          return { kind: 'watch_item', statusCode: 201, item: existing };
        }
        if (receipt.resultKind === 'job' && receipt.resultId) {
          const job = await this.prisma.job.findFirst({
            where: { id: receipt.resultId, ownerId: actor.id },
          });
          if (job) {
            return {
              kind: 'pending_job',
              statusCode: 202,
              jobId: job.id,
              state: job.state,
              reason: job.reason ?? 'UNRESOLVED_SHORT_URL',
            };
          }
        }
      }
    }

    const resolved = await this.catalogService.resolveSubject({
      input: dto.input,
      variantExternalId: dto.variantExternalId,
      requestedVariant: dto.variant,
    });

    if (!resolved.resolved) {
      if (resolved.shortUrl) {
        // Short URL could not be resolved right now -> persist retryable job and return 202.
        const requestKey = keyHash
          ? `${actor.id}:POST:${route}:${keyHash}`
          : `${actor.id}:POST:${route}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
        const job = await this.prisma.$transaction(async (tx) => {
          const createdJob = await tx.job.create({
            data: {
              ownerId: actor.id,
              kind: JobKind.ADD_ITEM,
              scopeKey: resolved.shortUrl!,
              requestKey,
              requestHash: payloadHash,
              state: JobState.FAILED,
              totals: { totalRows: 1, uniqueProducts: 0, pending: 0, succeeded: 0, failed: 1 },
              reason: resolved.reason,
              startedAt: this.clock.now(),
              finishedAt: this.clock.now(),
              items: {
                create: {
                  ordinal: 1,
                  sanitizedInput: resolved.sanitizedInput,
                  status: JobItemStatus.UNRESOLVED,
                  reason: resolved.reason,
                },
              },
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
                resultKind: 'job',
                resultId: createdJob.id,
                statusCode: 202,
                expiresAt: new Date(this.clock.now().getTime() + RECEIPT_TTL_MS),
              },
            });
          }

          return createdJob;
        });

        return {
          kind: 'pending_job',
          statusCode: 202,
          jobId: job.id,
          state: job.state,
          reason: resolved.reason,
        };
      }

      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: `Invalid Shopee input: ${resolved.reason}`,
      });
    }

    const selectionKey = computeSelectionKey(dto.variantExternalId, resolved.requestedVariant);

    const saved = await this.prisma.$transaction(async (tx) => {
      const requestedCollectionIds = dto.collectionIds?.length
        ? await this.collectionsService.verifyOwnedCollectionIds(actor.id, dto.collectionIds, tx)
        : [(await this.collectionsService.ensureDefault(actor.id, tx)).id];

      const requestedTagIds = dto.tagIds?.length
        ? await this.tagsService.verifyOwnedTagIds(actor.id, dto.tagIds, tx)
        : [];

      const existing = await tx.watchItem.findUnique({
        where: {
          ownerId_productId_selectionKey: {
            ownerId: actor.id,
            productId: resolved.product.id,
            selectionKey,
          },
        },
      });

      if (existing) {
        if (existing.lifecycle === WatchLifecycle.DELETED) {
          throw new ConflictException({
            code: 'RESTORE_REQUIRED',
            message: 'This item is in your trash. Restore it instead of creating a duplicate.',
            details: {
              itemId: existing.id,
              restorePath: `/api/v1/watch-items/${existing.id}/restore`,
            },
          });
        }

        // Duplicate add: DO NOT overwrite existing customizations; only attach requested memberships/tags.
        for (const collectionId of requestedCollectionIds) {
          await tx.membership.upsert({
            where: {
              ownerId_itemId_collectionId: {
                ownerId: actor.id,
                itemId: existing.id,
                collectionId,
              },
            },
            update: {},
            create: { ownerId: actor.id, itemId: existing.id, collectionId },
          });
        }
        for (const tagId of requestedTagIds) {
          await tx.itemTag.upsert({
            where: {
              ownerId_itemId_tagId: { ownerId: actor.id, itemId: existing.id, tagId },
            },
            update: {},
            create: { ownerId: actor.id, itemId: existing.id, tagId },
          });
        }

        if (keyHash) {
          await tx.requestReceipt.upsert({
            where: {
              ownerId_method_route_keyHash: { ownerId: actor.id, method: 'POST', route, keyHash },
            },
            update: {},
            create: {
              ownerId: actor.id,
              method: 'POST',
              route,
              keyHash,
              payloadHash,
              resultKind: 'watch_item',
              resultId: existing.id,
              statusCode: 201,
              expiresAt: new Date(this.clock.now().getTime() + RECEIPT_TTL_MS),
            },
          });
        }

        return tx.watchItem.findUniqueOrThrow({
          where: { id: existing.id },
          include: WATCH_ITEM_INCLUDE,
        });
      }

      const created = await tx.watchItem.create({
        data: {
          ownerId: actor.id,
          productId: resolved.product.id,
          subjectId: resolved.subject.id,
          selectionKey,
          requestedVariant: resolved.requestedVariant,
          matchState: resolved.matchState as WatchMatchState,
          lifecycle: WatchLifecycle.TRACKING,
          priority: dto.priority ?? TrackingPriority.NORMAL,
          targetVnd: targetBigInt,
          note: dto.note?.trim() || null,
          isFavorite: dto.isFavorite ?? false,
          isPinned: dto.isPinned ?? false,
          muted: dto.muted ?? false,
          notifyEnabled: dto.notifyEnabled ?? true,
          saleOptIn: dto.saleOptIn ?? true,
        },
      });

      for (const collectionId of requestedCollectionIds) {
        await tx.membership.create({
          data: { ownerId: actor.id, itemId: created.id, collectionId },
        });
      }
      for (const tagId of requestedTagIds) {
        await tx.itemTag.create({
          data: { ownerId: actor.id, itemId: created.id, tagId },
        });
      }

      if (keyHash) {
        await tx.requestReceipt.create({
          data: {
            ownerId: actor.id,
            method: 'POST',
            route,
            keyHash,
            payloadHash,
            resultKind: 'watch_item',
            resultId: created.id,
            statusCode: 201,
            expiresAt: new Date(this.clock.now().getTime() + RECEIPT_TTL_MS),
          },
        });
      }

      return tx.watchItem.findUniqueOrThrow({
        where: { id: created.id },
        include: WATCH_ITEM_INCLUDE,
      });
    });

    // Fetch initial price observation via shared BatchRunner outside DB transaction if none yet.
    let finalRow = saved;
    const primarySeries = saved.subject.priceSeries.find(
      (ps) => ps.source.code === 'ADDLIVETAG' && ps.priceKind === 'BASE' && ps.currency === 'VND',
    );
    if (this.batchRunner && !primarySeries?.latestValidPointId) {
      await this.batchRunner
        .runSingleProductSync(saved.productId, FetchMode.CACHE_OK)
        .catch(() => undefined);
      finalRow = await this.prisma.watchItem.findUniqueOrThrow({
        where: { id: saved.id },
        include: WATCH_ITEM_INCLUDE,
      });
    }

    return {
      kind: 'watch_item',
      statusCode: 201,
      item: this.serializeItem(finalRow),
    };
  }

  async listItems(actor: Actor, query: ListWatchItemsQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.WatchItemWhereInput = { ownerId: actor.id };
    if (query.lifecycle) {
      where.lifecycle = query.lifecycle;
    } else {
      where.lifecycle = { not: WatchLifecycle.DELETED };
    }
    if (query.priority) where.priority = query.priority;
    if (query.favorite !== undefined) where.isFavorite = query.favorite;
    if (query.collectionId) {
      where.memberships = { some: { ownerId: actor.id, collectionId: query.collectionId } };
    }
    if (query.tagId) {
      where.itemTags = { some: { ownerId: actor.id, tagId: query.tagId } };
    }

    const orderBy = this.buildOrderBy(query.sort);

    if (query.view) {
      // Dynamic views filter in-memory over the actor's scoped rows without duplicating records.
      const allRows = await this.prisma.watchItem.findMany({
        where,
        include: WATCH_ITEM_INCLUDE,
        orderBy,
      });
      const now = this.clock.now();
      const filtered = allRows.filter((row) => this.matchesDynamicView(row, query.view!, now));
      const paged = filtered.slice((page - 1) * limit, page * limit);
      return {
        data: paged.map((row) => this.serializeItem(row)),
        meta: { page, limit, total: filtered.length },
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.watchItem.findMany({
        where,
        include: WATCH_ITEM_INCLUDE,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.watchItem.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.serializeItem(row)),
      meta: { page, limit, total },
    };
  }

  private matchesDynamicView(
    row: WatchItemWithRelations,
    view: 'PRICE_DROP' | 'TARGET_REACHED',
    now: Date,
  ): boolean {
    // Unresolved SKU items NEVER qualify for PRICE_DROP or TARGET_REACHED!
    if (row.matchState === WatchMatchState.UNRESOLVED) {
      return false;
    }

    const primarySeries = row.subject.priceSeries.find(
      (ps) => ps.source.code === 'ADDLIVETAG' && ps.priceKind === 'BASE' && ps.currency === 'VND',
    );
    if (!primarySeries) return false;

    if (view === 'PRICE_DROP') {
      // Compare the two most recent valid points in the SAME continuous segment (latest.afterGap === false).
      const validPoints = primarySeries.priceHistory;
      if (validPoints.length < 2) return false;
      const [latest, previous] = validPoints;
      if (!latest || !previous) return false;
      if (latest.afterGap) return false;
      return latest.priceVnd < previous.priceVnd;
    }

    // TARGET_REACHED: requires targetVnd, current valid price <= targetVnd, AND fresh eligible proof!
    if (row.targetVnd === null) return false;
    const latestValid = primarySeries.latestValidPoint;
    if (!latestValid) return false;

    const freshProof = isFreshProofValid(
      latestValid.priceVnd,
      primarySeries.lastFreshAt,
      primarySeries.lastFreshPriceVnd,
      now,
    );
    if (!freshProof) return false;

    return latestValid.priceVnd <= row.targetVnd;
  }

  async getItem(actor: Actor, id: string) {
    const row = await this.prisma.watchItem.findFirst({
      where: { id, ownerId: actor.id },
      include: WATCH_ITEM_INCLUDE,
    });
    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Watch item not found.' });
    }
    return this.serializeItem(row);
  }

  async updateItem(actor: Actor, id: string, dto: UpdateWatchItemInput) {
    const existing = await this.prisma.watchItem.findFirst({
      where: { id, ownerId: actor.id },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Watch item not found.' });
    }

    const updateData: Prisma.WatchItemUpdateInput = {};

    if (dto.lifecycle !== undefined) {
      this.lifecycleService.validateLifecycleTransition(existing.lifecycle, dto.lifecycle);
      if (dto.lifecycle === WatchLifecycle.DELETED) {
        updateData.previousState = existing.lifecycle;
        updateData.deletedAt = this.clock.now();
      }
      updateData.lifecycle = dto.lifecycle;
    }

    if (dto.priority !== undefined) updateData.priority = dto.priority;
    if (dto.targetVnd !== undefined) {
      if (dto.targetVnd === null) {
        updateData.targetVnd = null;
      } else {
        const parsed = parsePositiveVnd(dto.targetVnd);
        if (!parsed) {
          throw new BadRequestException({
            code: 'INVALID_INPUT',
            message: 'targetVnd must be a positive integer string.',
          });
        }
        updateData.targetVnd = BigInt(parsed);
      }
    }
    if (dto.note !== undefined)
      updateData.note = dto.note === null ? null : dto.note.trim() || null;
    if (dto.isFavorite !== undefined) updateData.isFavorite = dto.isFavorite;
    if (dto.isPinned !== undefined) updateData.isPinned = dto.isPinned;
    if (dto.muted !== undefined) updateData.muted = dto.muted;
    if (dto.notifyEnabled !== undefined) updateData.notifyEnabled = dto.notifyEnabled;
    if (dto.saleOptIn !== undefined) updateData.saleOptIn = dto.saleOptIn;
    if (dto.fixedCheckSec !== undefined) updateData.fixedCheckSec = dto.fixedCheckSec;
    if (dto.fixedRefreshSec !== undefined) updateData.fixedRefreshSec = dto.fixedRefreshSec;

    const updated = await this.prisma.watchItem.update({
      where: { id: existing.id },
      data: updateData,
      include: WATCH_ITEM_INCLUDE,
    });
    return this.serializeItem(updated);
  }

  async bulkPatch(actor: Actor, dto: BulkPatchWatchItemsInput) {
    const uniqueIds = [...new Set(dto.ids)];
    if (uniqueIds.length === 0) {
      throw new BadRequestException({ code: 'INVALID_INPUT', message: 'ids must not be empty.' });
    }

    return this.prisma.$transaction(async (tx) => {
      // Verify ALL requested watch item IDs belong to actor BEFORE mutating anything!
      const ownedItems = await tx.watchItem.findMany({
        where: { ownerId: actor.id, id: { in: uniqueIds } },
      });
      if (ownedItems.length !== uniqueIds.length) {
        throw new NotFoundException({
          code: 'SCOPE_NOT_FOUND',
          message: 'One or more watch items were not found for the current owner.',
        });
      }

      const tagIds =
        dto.patch.tagIds !== undefined
          ? await this.tagsService.verifyOwnedTagIds(actor.id, dto.patch.tagIds, tx)
          : undefined;
      const collectionIds =
        dto.patch.collectionIds !== undefined
          ? await this.collectionsService.verifyOwnedCollectionIds(
              actor.id,
              dto.patch.collectionIds,
              tx,
            )
          : undefined;

      for (const item of ownedItems) {
        if (dto.patch.lifecycle !== undefined) {
          this.lifecycleService.validateLifecycleTransition(item.lifecycle, dto.patch.lifecycle);
        }
      }

      const data: Prisma.WatchItemUpdateManyMutationInput = {};
      if (dto.patch.lifecycle !== undefined) data.lifecycle = dto.patch.lifecycle;
      if (dto.patch.priority !== undefined) data.priority = dto.patch.priority;
      if (dto.patch.muted !== undefined) data.muted = dto.patch.muted;
      if (dto.patch.notifyEnabled !== undefined) data.notifyEnabled = dto.patch.notifyEnabled;
      if (dto.patch.saleOptIn !== undefined) data.saleOptIn = dto.patch.saleOptIn;
      if (dto.patch.isFavorite !== undefined) data.isFavorite = dto.patch.isFavorite;
      if (dto.patch.isPinned !== undefined) data.isPinned = dto.patch.isPinned;

      if (Object.keys(data).length > 0) {
        await tx.watchItem.updateMany({
          where: { ownerId: actor.id, id: { in: uniqueIds } },
          data,
        });
      }

      if (tagIds !== undefined) {
        for (const itemId of uniqueIds) {
          for (const tagId of tagIds) {
            await tx.itemTag.upsert({
              where: { ownerId_itemId_tagId: { ownerId: actor.id, itemId, tagId } },
              update: {},
              create: { ownerId: actor.id, itemId, tagId },
            });
          }
        }
      }

      if (collectionIds !== undefined) {
        for (const itemId of uniqueIds) {
          for (const collectionId of collectionIds) {
            await tx.membership.upsert({
              where: {
                ownerId_itemId_collectionId: { ownerId: actor.id, itemId, collectionId },
              },
              update: {},
              create: { ownerId: actor.id, itemId, collectionId },
            });
          }
        }
      }

      const updated = await tx.watchItem.findMany({
        where: { ownerId: actor.id, id: { in: uniqueIds } },
        include: WATCH_ITEM_INCLUDE,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      });

      return updated.map((row) => this.serializeItem(row));
    });
  }

  private buildOrderBy(sort?: string): Prisma.WatchItemOrderByWithRelationInput[] {
    if (!sort) {
      return [{ isPinned: 'desc' }, { updatedAt: 'desc' }, { id: 'asc' }];
    }
    const desc = sort.startsWith('-');
    const field = desc ? sort.slice(1) : sort;
    const direction: Prisma.SortOrder = desc ? 'desc' : 'asc';

    switch (field) {
      case 'updatedAt':
        return [{ updatedAt: direction }, { id: 'asc' }];
      case 'createdAt':
        return [{ createdAt: direction }, { id: 'asc' }];
      case 'priority':
        return [{ priority: direction }, { id: 'asc' }];
      case 'targetVnd':
        return [{ targetVnd: { sort: direction, nulls: 'last' } }, { id: 'asc' }];
      case 'name':
        return [{ product: { name: direction } }, { id: 'asc' }];
      default:
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: `Unsupported sort field: ${sort}`,
        });
    }
  }

  serializeItem(row: WatchItemWithRelations) {
    const primarySeries = row.subject.priceSeries.find(
      (ps) => ps.source.code === 'ADDLIVETAG' && ps.priceKind === 'BASE' && ps.currency === 'VND',
    );
    const latestValid = primarySeries?.latestValidPoint ?? null;
    const latestDaily = primarySeries?.dailyPrices[0] ?? null;
    const referencePrice =
      latestValid?.priceVnd.toString() ??
      primarySeries?.lastFreshPriceVnd?.toString() ??
      (latestDaily ? latestDaily.priceVnd.toString() : null);

    const isUnresolved = row.matchState === WatchMatchState.UNRESOLVED;
    const now = this.clock.now();
    const freshEligible =
      !isUnresolved &&
      latestValid !== null &&
      primarySeries !== undefined &&
      isFreshProofValid(
        latestValid.priceVnd,
        primarySeries.lastFreshAt,
        primarySeries.lastFreshPriceVnd,
        now,
      );

    return {
      id: row.id,
      productId: row.productId,
      subjectId: row.subjectId,
      externalId: row.product.externalId,
      productName: row.product.name,
      canonicalUrl: row.product.canonicalUrl,
      shopName: row.product.shop?.name ?? null,
      selectionKey: row.selectionKey,
      requestedVariant: row.requestedVariant,
      matchState: row.matchState,
      lifecycle: row.lifecycle,
      previousState: row.previousState,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      trackAfterPurchase: row.trackAfterPurchase,
      priority: row.priority,
      fixedCheckSec: row.fixedCheckSec,
      fixedRefreshSec: row.fixedRefreshSec,
      targetVnd: row.targetVnd ? row.targetVnd.toString() : null,
      note: row.note,
      isFavorite: row.isFavorite,
      isPinned: row.isPinned,
      muted: row.muted,
      notifyEnabled: row.notifyEnabled,
      saleOptIn: row.saleOptIn,
      collectionIds: row.memberships.map((m) => m.collectionId),
      tagIds: row.itemTags.map((t) => t.tagId),
      currentPriceVnd: isUnresolved ? null : referencePrice,
      reference: referencePrice
        ? {
            scope: row.subject.kind,
            priceVnd: referencePrice,
            source: primarySeries?.source.code ?? 'ADDLIVETAG',
            provenance: latestValid?.provenance.toLowerCase() ?? 'unknown',
            freshness: latestValid?.sourceAt ? 'FRESH' : 'UNKNOWN',
          }
        : null,
      alertEligible: freshEligible,
      reason: isUnresolved ? 'VARIANT_PRICE_UNAVAILABLE' : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
