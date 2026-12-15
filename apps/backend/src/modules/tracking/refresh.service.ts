import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CooldownScopeType,
  FetchMode,
  JobItemStatus,
  JobKind,
  JobState,
  Prisma,
  WatchLifecycle,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../common/clock';
import { hashIdempotencyKey, hashPayload } from '../../common/idempotency';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PRICE_PROVIDER, type PriceProvider } from '../../providers/price-provider';
import type { Actor } from '../users/actor.interface';
import { BatchRunner } from './batch-runner';

export const REFRESH_COOLDOWN_SECONDS: Record<CooldownScopeType, number> = {
  PRODUCT: 60,
  COLLECTION: 180,
  ALL: 300,
};

export interface RequestRefreshInput {
  scope: CooldownScopeType;
  scopeId?: string;
}

export interface RefreshResponse {
  jobId: string;
  state: JobState;
  total: number;
  completed: number;
}

@Injectable()
export class RefreshService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly batchRunner: BatchRunner,
    @Inject(PRICE_PROVIDER) private readonly provider: PriceProvider,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async requestRefresh(
    actor: Actor,
    input: RequestRefreshInput,
    idempotencyKey?: string,
  ): Promise<RefreshResponse> {
    const scopeType = input.scope;
    const scopeId = scopeType === CooldownScopeType.ALL ? 'all' : input.scopeId;

    if (scopeType !== CooldownScopeType.ALL && !scopeId) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: `scopeId is required when scope is ${scopeType}.`,
      });
    }

    const requestHash = hashPayload({ scope: scopeType, scopeId: scopeId! });
    const requestKey = idempotencyKey
      ? `${actor.id}:POST:/api/v1/refreshes:${hashIdempotencyKey(idempotencyKey)}`
      : `${actor.id}:POST:/api/v1/refreshes:${Date.now()}:${Math.random().toString(36).slice(2)}`;

    // 1. Replay check BEFORE cooldown check (fast path).
    if (idempotencyKey) {
      const existingJob = await this.prisma.job.findUnique({ where: { requestKey } });
      if (existingJob) {
        return this.handleReplay(actor, existingJob, requestHash);
      }
    }

    // 2. Verify scope ownership and resolve active products for this actor.
    const activeWatchItems = await this.resolveScopedActiveItems(actor, scopeType, scopeId!);
    const uniqueProductIds = [...new Set(activeWatchItems.map((i) => i.productId))];
    if (uniqueProductIds.length === 0) {
      throw new NotFoundException({
        code: 'SCOPE_NOT_FOUND',
        message: 'No active tracked products found for the requested refresh scope.',
      });
    }

    const source = await this.prisma.dataSource.findUniqueOrThrow({
      where: { code: this.provider.code },
    });

    const cooldownSec = REFRESH_COOLDOWN_SECONDS[scopeType];
    const now = this.clock.now();
    const untilAt = new Date(now.getTime() + cooldownSec * 1000);

    // 3. Atomic transaction: replay check -> lock cooldown -> check cooldown -> upsert cooldown -> create job + reserve units!
    let reserved: {
      replayed: boolean;
      jobId: string;
      state: JobState;
      total: number;
      completed: number;
      unitsToRun: string[];
    };

    try {
      reserved = await this.prisma.$transaction(async (tx) => {
        // Re-check replay inside tx.
        if (idempotencyKey) {
          const existingInTx = await tx.job.findUnique({ where: { requestKey } });
          if (existingInTx) {
            const replayed = this.handleReplay(actor, existingInTx, requestHash);
            return {
              replayed: true,
              ...replayed,
              unitsToRun: [],
            };
          }
        }

        // Upsert placeholder cooldown row if missing, then lock it FOR UPDATE to serialize concurrent calls.
        await tx.$executeRaw`
          INSERT INTO cooldowns (owner_id, scope_type, scope_id, until_at, updated_at)
          VALUES (${actor.id}::uuid, ${scopeType}::"CooldownScopeType", ${scopeId!}, to_timestamp(0), NOW())
          ON CONFLICT (owner_id, scope_type, scope_id) DO NOTHING
        `;

        const lockedRows = await tx.$queryRaw<Array<{ until_at: Date }>>`
          SELECT until_at FROM cooldowns
          WHERE owner_id = ${actor.id}::uuid
            AND scope_type = ${scopeType}::"CooldownScopeType"
            AND scope_id = ${scopeId!}
          FOR UPDATE
        `;

        // Re-check replay AFTER acquiring lock (in case concurrent same-key request just committed!).
        if (idempotencyKey) {
          const afterLockReplay = await tx.job.findUnique({ where: { requestKey } });
          if (afterLockReplay) {
            const replayed = this.handleReplay(actor, afterLockReplay, requestHash);
            return {
              replayed: true,
              ...replayed,
              unitsToRun: [],
            };
          }
        }

        const currentUntil = lockedRows[0]?.until_at;
        if (currentUntil && currentUntil.getTime() > now.getTime()) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((currentUntil.getTime() - now.getTime()) / 1000),
          );
          // Rejected request MUST NOT extend cooldown!
          throw new HttpException(
            {
              code: 'REFRESH_COOLDOWN',
              message: `Bạn có thể cập nhật lại sau ${retryAfterSeconds} giây.`,
              retryAfterSeconds,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        // Create Job first.
        const job = await tx.job.create({
          data: {
            ownerId: actor.id,
            kind: JobKind.MANUAL_REFRESH,
            scopeKey: `${scopeType}:${scopeId!}`,
            requestKey,
            requestHash,
            state: JobState.QUEUED,
            startedAt: now,
            totals: {
              totalRows: uniqueProductIds.length,
              uniqueProducts: uniqueProductIds.length,
              total: uniqueProductIds.length,
              completed: 0,
              succeeded: 0,
              failed: 0,
              skipped: 0,
              pending: uniqueProductIds.length,
            },
          },
        });

        // Update cooldown timer atomically with job creation.
        await tx.cooldown.update({
          where: {
            ownerId_scopeType_scopeId: {
              ownerId: actor.id,
              scopeType,
              scopeId: scopeId!,
            },
          },
          data: {
            untilAt,
            lastJobId: job.id,
          },
        });

        // Reserve or attach to existing active fetch_units per unique product.
        const unitsToRun: string[] = [];
        for (let idx = 0; idx < uniqueProductIds.length; idx += 1) {
          const productId = uniqueProductIds[idx]!;
          const unit = await this.batchRunner.reserveFetchUnit(tx, {
            sourceId: source.id,
            productId,
            mode: FetchMode.FORCE_REFRESH,
            dueAt: now,
          });
          if (!unit.reused) {
            unitsToRun.push(unit.unitId);
          }

          const matchingWatchItem = activeWatchItems.find((w) => w.productId === productId);
          await tx.jobItem.create({
            data: {
              jobId: job.id,
              ordinal: idx + 1,
              itemId: matchingWatchItem?.id ?? null,
              productId,
              unitId: unit.unitId,
              status: JobItemStatus.PENDING,
            },
          });
        }

        return {
          replayed: false,
          jobId: job.id,
          state: job.state,
          total: uniqueProductIds.length,
          completed: 0,
          unitsToRun,
        };
      });
    } catch (error) {
      if (
        idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner = await this.prisma.job.findUnique({ where: { requestKey } });
        if (winner) {
          return this.handleReplay(actor, winner, requestHash);
        }
      }
      throw error;
    }

    if (!reserved.replayed && reserved.unitsToRun.length > 0) {
      // Execute batch runner outside the reservation transaction.
      await this.batchRunner.runQueuedUnits(reserved.unitsToRun);
    }

    // Read updated snapshot of the job to return accurate progress.
    const latestJob = await this.prisma.job.findUnique({ where: { id: reserved.jobId } });
    const totals = (latestJob?.totals ?? {}) as { total?: number; completed?: number };

    return {
      jobId: reserved.jobId,
      state: latestJob?.state ?? reserved.state,
      total: totals.total ?? reserved.total,
      completed: totals.completed ?? reserved.completed,
    };
  }

  private handleReplay(
    actor: Actor,
    existingJob: {
      id: string;
      ownerId: string | null;
      requestHash: string;
      state: JobState;
      totals: Prisma.JsonValue;
    },
    requestHash: string,
  ): RefreshResponse {
    if (existingJob.ownerId !== actor.id) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Job not found.' });
    }
    if (existingJob.requestHash !== requestHash) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key was reused with a different refresh payload.',
      });
    }
    const totals = (existingJob.totals ?? {}) as { total?: number; completed?: number };
    return {
      jobId: existingJob.id,
      state: existingJob.state,
      total: totals.total ?? 0,
      completed: totals.completed ?? 0,
    };
  }

  private async resolveScopedActiveItems(
    actor: Actor,
    scopeType: CooldownScopeType,
    scopeId: string,
  ) {
    const activeFilter: Prisma.WatchItemWhereInput = {
      ownerId: actor.id,
      OR: [
        { lifecycle: WatchLifecycle.TRACKING },
        { lifecycle: WatchLifecycle.PURCHASED, trackAfterPurchase: true },
      ],
    };

    if (scopeType === CooldownScopeType.PRODUCT) {
      return this.prisma.watchItem.findMany({
        where: { ...activeFilter, productId: scopeId },
        select: { id: true, productId: true },
      });
    }

    if (scopeType === CooldownScopeType.COLLECTION) {
      const col = await this.prisma.collection.findFirst({
        where: { id: scopeId, ownerId: actor.id },
      });
      if (!col) {
        throw new NotFoundException({
          code: 'SCOPE_NOT_FOUND',
          message: 'Collection not found for the current owner.',
        });
      }
      return this.prisma.watchItem.findMany({
        where: {
          ...activeFilter,
          memberships: { some: { ownerId: actor.id, collectionId: col.id } },
        },
        select: { id: true, productId: true },
      });
    }

    return this.prisma.watchItem.findMany({
      where: activeFilter,
      select: { id: true, productId: true },
    });
  }
}
