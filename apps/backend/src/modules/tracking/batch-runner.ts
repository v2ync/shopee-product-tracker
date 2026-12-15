import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
  FetchMode,
  FetchOperation,
  FetchUnitState,
  JobItemStatus,
  JobState,
  Prisma,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  PRICE_PROVIDER,
  type PriceProvider,
  ProviderError,
  type Quote,
} from '../../providers/price-provider';
import { ObservationsService } from '../pricing/observations.service';
import { LifecycleService } from '../watchlists/lifecycle.service';

const BATCH_CHUNK_SIZE = 20;
const LEASE_MS = 120_000;

export interface ReserveUnitResult {
  unitId: string;
  productId: string;
  reused: boolean;
}

@Injectable()
export class BatchRunner implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly observationsService: ObservationsService,
    private readonly lifecycleService: LifecycleService,
    @Inject(PRICE_PROVIDER) private readonly provider: PriceProvider,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async onModuleInit(): Promise<void> {
    // Only recover interrupted work when DB is reachable; never crash test overrides with mock Prisma.
    if (typeof this.prisma.fetchUnit?.findMany === 'function') {
      await this.recoverInterruptedUnits().catch(() => undefined);
    }
  }

  async recoverInterruptedUnits(): Promise<{ unitsRecovered: number; jobsMarkedPartial: number }> {
    const runningUnits = await this.prisma.fetchUnit.findMany({
      where: { state: FetchUnitState.RUNNING },
      select: { id: true },
    });

    if (runningUnits.length === 0) {
      return { unitsRecovered: 0, jobsMarkedPartial: 0 };
    }

    const unitIds = runningUnits.map((u) => u.id);

    return this.prisma.$transaction(async (tx) => {
      await tx.fetchUnit.updateMany({
        where: { id: { in: unitIds }, state: FetchUnitState.RUNNING },
        data: {
          state: FetchUnitState.RETRY_WAIT,
          leaseUntil: null,
          lastError: 'interrupted_by_restart',
        },
      });

      const affectedItems = await tx.jobItem.findMany({
        where: {
          unitId: { in: unitIds },
          status: { in: [JobItemStatus.PENDING, JobItemStatus.RUNNING] },
        },
        select: { id: true, jobId: true },
      });

      if (affectedItems.length > 0) {
        await tx.jobItem.updateMany({
          where: { id: { in: affectedItems.map((i) => i.id) } },
          data: {
            status: JobItemStatus.FAILED,
            reason: 'interrupted_by_restart_retryable',
          },
        });
      }

      const affectedJobIds = [...new Set(affectedItems.map((i) => i.jobId))];
      let jobsMarkedPartial = 0;
      for (const jobId of affectedJobIds) {
        const res = await tx.job.updateMany({
          where: { id: jobId, state: { in: [JobState.QUEUED, JobState.RUNNING] } },
          data: {
            state: JobState.PARTIAL,
            reason: 'interrupted_by_restart_retryable',
            finishedAt: this.clock.now(),
          },
        });
        jobsMarkedPartial += res.count;
      }

      return { unitsRecovered: unitIds.length, jobsMarkedPartial };
    });
  }

  async reserveFetchUnit(
    tx: Prisma.TransactionClient,
    params: {
      sourceId: string;
      productId: string;
      mode: FetchMode;
      dueAt: Date;
    },
  ): Promise<ReserveUnitResult> {
    const activeKey = `${params.sourceId}:${params.productId}:${FetchOperation.PRICE_CHECK}`;

    // Atomic conflict-free insert matching partial unique index fetch_units_active_key_live_idx
    // so concurrent transactions NEVER abort PostgreSQL transaction state with P2002/25P02.
    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO fetch_units (
        id, source_id, product_id, operation, active_key, state, claim_version, attempts, due_at, mode, created_at, updated_at
      )
      VALUES (
        gen_random_uuid(),
        ${params.sourceId}::uuid,
        ${params.productId}::uuid,
        ${FetchOperation.PRICE_CHECK}::"FetchOperation",
        ${activeKey},
        ${FetchUnitState.QUEUED}::"FetchUnitState",
        0,
        0,
        ${params.dueAt},
        ${params.mode}::"FetchMode",
        NOW(),
        NOW()
      )
      ON CONFLICT (active_key) WHERE state IN ('QUEUED', 'RUNNING', 'RETRY_WAIT') DO NOTHING
      RETURNING id
    `;

    if (inserted.length > 0 && inserted[0]) {
      return { unitId: inserted[0].id, productId: params.productId, reused: false };
    }

    const existing = await tx.fetchUnit.findFirstOrThrow({
      where: {
        activeKey,
        state: { in: [FetchUnitState.QUEUED, FetchUnitState.RUNNING, FetchUnitState.RETRY_WAIT] },
      },
    });

    if (
      params.mode === FetchMode.FORCE_REFRESH &&
      existing.mode === FetchMode.CACHE_OK &&
      existing.state === FetchUnitState.QUEUED
    ) {
      await tx.fetchUnit.update({
        where: { id: existing.id },
        data: { mode: FetchMode.FORCE_REFRESH },
      });
    }

    return { unitId: existing.id, productId: params.productId, reused: true };
  }

  async runQueuedUnits(
    unitIds: readonly string[],
    opts?: { skipDemandCheck?: boolean },
  ): Promise<void> {
    const uniqueUnitIds = [...new Set(unitIds)];
    if (uniqueUnitIds.length === 0) return;

    // Fetch queued/retryable units and group sequentially in chunks of <= 20 by mode.
    const candidateUnits = await this.prisma.fetchUnit.findMany({
      where: {
        id: { in: uniqueUnitIds },
        state: { in: [FetchUnitState.QUEUED, FetchUnitState.RETRY_WAIT] },
      },
      include: {
        source: true,
        product: { include: { shop: true } },
      },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
    });

    if (candidateUnits.length === 0) return;

    // Group by mode (FORCE_REFRESH vs CACHE_OK) so clear_cache is ONLY sent for FORCE_REFRESH!
    const byMode = new Map<FetchMode, typeof candidateUnits>();
    for (const unit of candidateUnits) {
      const list = byMode.get(unit.mode) ?? [];
      list.push(unit);
      byMode.set(unit.mode, list);
    }

    let rateLimited = false;

    for (const [mode, units] of byMode.entries()) {
      for (let offset = 0; offset < units.length; offset += BATCH_CHUNK_SIZE) {
        const chunk = units.slice(offset, offset + BATCH_CHUNK_SIZE);

        if (rateLimited) {
          for (const unit of chunk) {
            await this.markUnitDeferred(unit.id, 'source_rate_limited');
          }
          continue;
        }

        // Re-check demand and claim each unit atomically BEFORE calling provider outside transaction!
        const claimed: Array<{
          unitId: string;
          productId: string;
          externalId: string;
          shopExternalId: string | null;
          sourceCode: string;
          claimVersion: number;
          attemptNo: number;
        }> = [];

        for (const unit of chunk) {
          if (!opts?.skipDemandCheck) {
            const hasDemand = await this.lifecycleService.hasActiveProductDemand(unit.productId);
            if (!hasDemand) {
              await this.cancelUnitNoDemand(unit.id);
              continue;
            }
          }

          const claimRes = await this.claimUnit(unit.id);
          if (claimRes) {
            claimed.push({
              unitId: unit.id,
              productId: unit.productId,
              externalId: unit.product.externalId,
              shopExternalId: unit.product.shop?.externalId ?? null,
              sourceCode: unit.source.code,
              claimVersion: claimRes.claimVersion,
              attemptNo: claimRes.attempts,
            });
          }
        }

        if (claimed.length === 0) continue;

        const externalIds = claimed.map((c) => c.externalId);
        const expectedShopIds: Record<string, string> = {};
        for (const c of claimed) {
          if (c.shopExternalId) expectedShopIds[c.externalId] = c.shopExternalId;
        }

        // Network/Provider call strictly OUTSIDE any DB transaction!
        let batchResult;
        try {
          batchResult = await this.provider.getPrices(externalIds, {
            refresh: mode === FetchMode.FORCE_REFRESH,
            maxApi: claimed.length,
            expectedShopIds,
          });
        } catch (error) {
          const errCode = error instanceof ProviderError ? error.code : 'PROVIDER_ERROR';
          const httpStatus = error instanceof ProviderError ? error.httpStatus : null;
          if (errCode === 'RATE_LIMITED' || errCode === 'AUTH_REJECTED') {
            rateLimited = true;
          }
          const receivedAt = this.clock.now();
          for (const c of claimed) {
            await this.recordUnitFailure(c, httpStatus, errCode, receivedAt);
          }
          continue;
        }

        const capturedAt = this.clock.now();
        if (batchResult.sanitizedBody) {
          const rawKey = `${claimed[0]!.unitId}:${claimed[0]!.attemptNo}:${capturedAt.getTime()}`;
          await this.observationsService
            .saveRawPayload(rawKey, capturedAt, batchResult.sanitizedBody)
            .catch(() => undefined);
        }

        if (
          batchResult.limits.sourceRateLimited === true ||
          batchResult.limits.apiRemaining === 0
        ) {
          rateLimited = true;
        }

        const resultByExternalId = new Map(batchResult.items.map((item) => [item.itemId, item]));

        // Persist each unit in its OWN short transaction so one bad item never breaks the batch!
        for (const c of claimed) {
          const itemResult = resultByExternalId.get(c.externalId);
          const itemStatus = itemResult?.status ?? 'missing';
          const reason = itemResult?.reason ?? (itemResult ? null : 'item_not_returned');
          const quote: Quote | null = itemResult?.data ?? null;
          const receivedAt = this.clock.now();

          await this.prisma.$transaction(async (tx) => {
            const outcome = await this.observationsService.recordResult(tx, {
              unitId: c.unitId,
              claimVersion: c.claimVersion,
              attemptNo: c.attemptNo,
              productId: c.productId,
              sourceCode: c.sourceCode,
              httpStatus: batchResult.httpStatus ?? 200,
              itemStatus,
              reason,
              receivedAt,
              quote,
            });

            const succeeded =
              outcome.assessment?.decision === 'ACCEPT' ||
              outcome.assessment?.decision === 'UNCHANGED';

            await tx.fetchUnit.updateMany({
              where: { id: c.unitId, claimVersion: c.claimVersion },
              data: {
                state: succeeded ? FetchUnitState.SUCCEEDED : FetchUnitState.FAILED,
                leaseUntil: null,
                lastError: succeeded ? null : (reason ?? outcome.reason ?? itemStatus),
              },
            });

            await tx.jobItem.updateMany({
              where: {
                unitId: c.unitId,
                status: { in: [JobItemStatus.PENDING, JobItemStatus.RUNNING] },
              },
              data: {
                status: succeeded ? JobItemStatus.SUCCEEDED : JobItemStatus.FAILED,
                reason: succeeded ? null : (reason ?? outcome.reason ?? itemStatus),
              },
            });
          });
        }

        // Reconcile parent job states for all claimed units.
        await this.reconcileJobsForUnits(claimed.map((c) => c.unitId));
      }
    }
  }

  async runSingleProductSync(
    productId: string,
    mode: FetchMode = FetchMode.CACHE_OK,
  ): Promise<void> {
    const source = await this.prisma.dataSource.findUnique({ where: { code: this.provider.code } });
    if (!source) return;

    const reserved = await this.prisma.$transaction((tx) =>
      this.reserveFetchUnit(tx, {
        sourceId: source.id,
        productId,
        mode,
        dueAt: this.clock.now(),
      }),
    );

    if (!reserved.reused) {
      await this.runQueuedUnits([reserved.unitId], { skipDemandCheck: true });
    }
  }

  private async claimUnit(
    unitId: string,
  ): Promise<{ claimVersion: number; attempts: number } | null> {
    const now = this.clock.now();
    const leaseUntil = new Date(now.getTime() + LEASE_MS);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.fetchUnit.findUnique({ where: { id: unitId } });
      if (
        !current ||
        (current.state !== FetchUnitState.QUEUED && current.state !== FetchUnitState.RETRY_WAIT)
      ) {
        return null;
      }

      const nextClaimVersion = current.claimVersion + 1;
      const nextAttempts = current.attempts + 1;

      const updated = await tx.fetchUnit.updateMany({
        where: {
          id: unitId,
          state: { in: [FetchUnitState.QUEUED, FetchUnitState.RETRY_WAIT] },
          claimVersion: current.claimVersion,
        },
        data: {
          state: FetchUnitState.RUNNING,
          claimVersion: nextClaimVersion,
          attempts: nextAttempts,
          leaseUntil,
        },
      });

      if (updated.count === 0) return null;

      await tx.jobItem.updateMany({
        where: { unitId, status: JobItemStatus.PENDING },
        data: { status: JobItemStatus.RUNNING },
      });

      return { claimVersion: nextClaimVersion, attempts: nextAttempts };
    });
  }

  private async cancelUnitNoDemand(unitId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.fetchUnit.updateMany({
        where: { id: unitId, state: { in: [FetchUnitState.QUEUED, FetchUnitState.RETRY_WAIT] } },
        data: { state: FetchUnitState.CANCELLED, lastError: 'no_active_demand' },
      });
      await tx.jobItem.updateMany({
        where: { unitId, status: { in: [JobItemStatus.PENDING, JobItemStatus.RUNNING] } },
        data: { status: JobItemStatus.SKIPPED, reason: 'no_active_demand' },
      });
    });
    await this.reconcileJobsForUnits([unitId]);
  }

  private async markUnitDeferred(unitId: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.fetchUnit.updateMany({
        where: { id: unitId, state: FetchUnitState.QUEUED },
        data: { state: FetchUnitState.RETRY_WAIT, lastError: reason },
      });
      await tx.jobItem.updateMany({
        where: { unitId, status: JobItemStatus.PENDING },
        data: { status: JobItemStatus.FAILED, reason },
      });
    });
    await this.reconcileJobsForUnits([unitId]);
  }

  private async recordUnitFailure(
    claimed: {
      unitId: string;
      productId: string;
      sourceCode: string;
      claimVersion: number;
      attemptNo: number;
    },
    httpStatus: number | null,
    reason: string,
    receivedAt: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.observationsService.recordResult(tx, {
        unitId: claimed.unitId,
        claimVersion: claimed.claimVersion,
        attemptNo: claimed.attemptNo,
        productId: claimed.productId,
        sourceCode: claimed.sourceCode,
        httpStatus,
        itemStatus: 'error',
        reason,
        receivedAt,
        quote: null,
      });

      await tx.fetchUnit.updateMany({
        where: { id: claimed.unitId, claimVersion: claimed.claimVersion },
        data: {
          state: FetchUnitState.FAILED,
          leaseUntil: null,
          lastError: reason,
        },
      });

      await tx.jobItem.updateMany({
        where: {
          unitId: claimed.unitId,
          status: { in: [JobItemStatus.PENDING, JobItemStatus.RUNNING] },
        },
        data: { status: JobItemStatus.FAILED, reason },
      });
    });

    await this.reconcileJobsForUnits([claimed.unitId]);
  }

  private async reconcileJobsForUnits(unitIds: readonly string[]): Promise<void> {
    const linked = await this.prisma.jobItem.findMany({
      where: { unitId: { in: [...unitIds] } },
      select: { jobId: true },
    });
    const jobIds = [...new Set(linked.map((l) => l.jobId))];

    for (const jobId of jobIds) {
      await this.reconcileJob(jobId);
    }
  }

  async reconcileJob(jobId: string): Promise<void> {
    const items = await this.prisma.jobItem.findMany({ where: { jobId } });
    if (items.length === 0) return;

    const total = items.length;
    const succeeded = items.filter((i) => i.status === JobItemStatus.SUCCEEDED).length;
    const failed = items.filter(
      (i) => i.status === JobItemStatus.FAILED || i.status === JobItemStatus.UNRESOLVED,
    ).length;
    const skipped = items.filter((i) => i.status === JobItemStatus.SKIPPED).length;
    const pending = items.filter(
      (i) => i.status === JobItemStatus.PENDING || i.status === JobItemStatus.RUNNING,
    ).length;
    const completed = succeeded + failed + skipped;

    const uniqueProducts = new Set(items.map((i) => i.productId).filter(Boolean)).size;

    let state: JobState;
    if (pending > 0) {
      state = JobState.RUNNING;
    } else if (failed === total) {
      state = JobState.FAILED;
    } else if (failed > 0) {
      state = JobState.PARTIAL;
    } else {
      state = JobState.SUCCEEDED;
    }

    await this.prisma.job.update({
      where: { id: jobId },
      data: {
        state,
        totals: {
          totalRows: total,
          uniqueProducts,
          total,
          completed,
          succeeded,
          failed,
          skipped,
          pending,
        },
        finishedAt: pending === 0 ? this.clock.now() : null,
      },
    });
  }
}
