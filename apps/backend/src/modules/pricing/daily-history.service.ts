import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Platform, PriceKind, PriceQuality, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isCalendarDate } from '../../providers/addlivetag/mapper';
import {
  type DailyPoint,
  PRICE_PROVIDER,
  type PriceProvider,
} from '../../providers/price-provider';
import { CatalogService } from '../products/catalog.service';
import {
  computeDailyStatistics,
  computeObservedStatistics,
  inclusiveCalendarDays,
} from './statistics';

const HISTORY_CHUNK_SIZE = 20;
const MAX_HISTORY_DAYS = 730;

export interface SyncDailyHistoryResult {
  syncedItemIds: string[];
  partialItemIds: string[];
  failedItemIds: Array<{ itemId: string; status: string; reason: string | null }>;
  pointsUpserted: number;
}

export interface ProductHistoryQuery {
  subjectId?: string;
  source?: string;
  kind?: PriceKind;
  resolution?: 'daily' | 'observed';
  from?: string;
  to?: string;
  days?: number;
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(date: Date, deltaDays: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + deltaDays),
  );
}

@Injectable()
export class DailyHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogService: CatalogService,
    @Inject(PRICE_PROVIDER) private readonly provider: PriceProvider,
  ) {}

  async syncDailyHistory(
    rawItemIds: readonly string[],
    opts: { days: number; sourceCode?: string },
  ): Promise<SyncDailyHistoryResult> {
    if (!Number.isInteger(opts.days) || opts.days < 1 || opts.days > MAX_HISTORY_DAYS) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: `days must be an integer between 1 and ${MAX_HISTORY_DAYS}.`,
      });
    }

    const uniqueIds = [...new Set(rawItemIds)];
    const sourceCode = opts.sourceCode ?? this.provider.code;
    const result: SyncDailyHistoryResult = {
      syncedItemIds: [],
      partialItemIds: [],
      failedItemIds: [],
      pointsUpserted: 0,
    };

    for (let offset = 0; offset < uniqueIds.length; offset += HISTORY_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(offset, offset + HISTORY_CHUNK_SIZE);
      await this.fetchChunkWithSplitting(chunk, opts.days, sourceCode, result);
    }

    return result;
  }

  private async fetchChunkWithSplitting(
    chunk: string[],
    days: number,
    sourceCode: string,
    acc: SyncDailyHistoryResult,
  ): Promise<void> {
    const batch = await this.provider.getHistory(chunk, { days });

    if (batch.truncated && chunk.length > 1) {
      const mid = Math.ceil(chunk.length / 2);
      await this.fetchChunkWithSplitting(chunk.slice(0, mid), days, sourceCode, acc);
      await this.fetchChunkWithSplitting(chunk.slice(mid), days, sourceCode, acc);
      return;
    }

    if (batch.truncated && chunk.length === 1) {
      acc.partialItemIds.push(chunk[0]!);
    }

    for (const item of batch.items) {
      if (item.status !== 'success' || !item.data) {
        if (item.status !== 'no_data') {
          acc.failedItemIds.push({
            itemId: item.itemId,
            status: item.status,
            reason: item.reason,
          });
        }
        continue;
      }

      const upserted = await this.persistDailyPointsForItem(
        item.itemId,
        item.data,
        new Date(item.receivedAt),
        sourceCode,
        batch.truncated,
      );
      acc.syncedItemIds.push(item.itemId);
      acc.pointsUpserted += upserted;
    }
  }

  async persistDailyPointsForItem(
    externalId: string,
    points: readonly DailyPoint[],
    observedAt: Date,
    sourceCode = 'ADDLIVETAG',
    truncated = false,
  ): Promise<number> {
    if (points.length === 0) return 0;

    // Ensure product & listing subject exist.
    const product = await this.prisma.product.findUnique({
      where: { platform_externalId: { platform: Platform.SHOPEE, externalId } },
      include: { subjects: { where: { scopeKey: 'listing' } } },
    });

    let listingSubjectId = product?.subjects[0]?.id;
    if (!listingSubjectId) {
      const resolved = await this.catalogService.resolveSubject({ input: externalId });
      if (!resolved.resolved) return 0;
      listingSubjectId = resolved.listingSubject.id;
    }

    // Deduplicate points by calendar date (keep last entry per date).
    const deduped = new Map<string, DailyPoint>();
    for (const pt of points) {
      if (!isCalendarDate(pt.date)) continue;
      deduped.set(pt.date, pt);
    }

    return this.prisma.$transaction(async (tx) => {
      const series = await this.catalogService.ensureSeries(
        listingSubjectId,
        sourceCode,
        PriceKind.BASE,
        'VND',
        tx,
      );

      let count = 0;
      for (const pt of deduped.values()) {
        const priceDate = new Date(`${pt.date}T00:00:00.000Z`);
        const priceVnd = BigInt(pt.priceVnd);
        const originalVnd = pt.originalPriceVnd ? BigInt(pt.originalPriceVnd) : null;
        const quality = pt.suspect ? PriceQuality.SUSPECT : PriceQuality.UNVERIFIED;

        const existing = await tx.dailyPrice.findUnique({
          where: { seriesId_priceDate: { seriesId: series.id, priceDate } },
        });

        if (!existing) {
          await tx.dailyPrice.create({
            data: {
              seriesId: series.id,
              priceDate,
              priceVnd,
              originalVnd,
              sourceTimeRaw: pt.recordedTimeRaw,
              observedAt,
              quality,
              flags: (truncated ? { partial: true } : {}) as Prisma.InputJsonValue,
            },
          });
          count += 1;
        } else if (existing.priceVnd !== priceVnd) {
          const prevFlags =
            existing.flags && typeof existing.flags === 'object' && !Array.isArray(existing.flags)
              ? (existing.flags as Record<string, unknown>)
              : {};
          await tx.dailyPrice.update({
            where: { id: existing.id },
            data: {
              priceVnd,
              originalVnd: originalVnd ?? existing.originalVnd,
              sourceTimeRaw: pt.recordedTimeRaw ?? existing.sourceTimeRaw,
              observedAt,
              quality,
              flags: {
                ...prevFlags,
                revised: true,
                previousPriceVnd: existing.priceVnd.toString(),
                ...(truncated ? { partial: true } : {}),
              } as Prisma.InputJsonValue,
            },
          });
          count += 1;
        } else {
          // Identical price on same date -> idempotent no-op.
          count += 1;
        }
      }

      return count;
    });
  }

  async getProductHistory(productId: string, query: ProductHistoryQuery) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { subjects: true },
    });
    if (!product) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Product not found.',
      });
    }

    let subject = product.subjects.find((s) => s.scopeKey === 'listing');
    if (query.subjectId) {
      const matched = product.subjects.find((s) => s.id === query.subjectId);
      if (!matched) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'Requested subjectId does not belong to this product.',
        });
      }
      subject = matched;
    }

    if (!subject) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'No subject found for this product.',
      });
    }

    const resolution = query.resolution ?? 'daily';
    const sourceCode = query.source ?? 'ADDLIVETAG';
    const priceKind = query.kind ?? PriceKind.BASE;

    const { fromDate, toDate, days } = this.resolveDateRange(query);

    const dataSource = await this.prisma.dataSource.findUnique({ where: { code: sourceCode } });
    const series = dataSource
      ? await this.prisma.priceSeries.findUnique({
          where: {
            subjectId_sourceId_priceKind_currency: {
              subjectId: subject.id,
              sourceId: dataSource.id,
              priceKind,
              currency: 'VND',
            },
          },
        })
      : null;

    if (resolution === 'observed') {
      const windowStart = new Date(`${fromDate}T00:00:00.000Z`);
      const windowEnd = new Date(`${toDate}T23:59:59.999Z`);
      const expectedMs = Math.max(0, windowEnd.getTime() - windowStart.getTime() + 1);

      if (!series) {
        return {
          productId: product.id,
          subjectId: subject.id,
          subjectKind: subject.kind,
          resolution: 'observed' as const,
          source: sourceCode,
          priceKind,
          currency: 'VND',
          range: { from: fromDate, to: toDate, days },
          points: [],
          gaps: [],
          coverage: { coveredMs: 0, expectedMs, ratio: 0 },
          stats: null,
          truncated: false,
        };
      }

      const [inWindow, carryIn] = await Promise.all([
        this.prisma.priceHistory.findMany({
          where: {
            seriesId: series.id,
            receivedAt: { gte: windowStart, lte: windowEnd },
            quality: { notIn: [PriceQuality.SUSPECT, PriceQuality.REJECTED] },
          },
          orderBy: [{ receivedAt: 'asc' }, { seq: 'asc' }],
        }),
        this.prisma.priceHistory.findFirst({
          where: {
            seriesId: series.id,
            receivedAt: { lt: windowStart },
            quality: { notIn: [PriceQuality.SUSPECT, PriceQuality.REJECTED] },
          },
          orderBy: [{ receivedAt: 'desc' }, { seq: 'desc' }],
        }),
      ]);

      const observedCalc = computeObservedStatistics({
        points: inWindow.map((p) => ({ receivedAt: p.receivedAt, priceVnd: p.priceVnd })),
        carryInPoint: carryIn
          ? { receivedAt: carryIn.receivedAt, priceVnd: carryIn.priceVnd }
          : null,
        gaps: [],
        windowStart,
        windowEnd: new Date(windowEnd.getTime() + 1),
        lastValidCheckAt: series.lastSuccessAt ?? series.lastCheckAt,
      });

      return {
        productId: product.id,
        subjectId: subject.id,
        subjectKind: subject.kind,
        resolution: 'observed' as const,
        source: sourceCode,
        priceKind,
        currency: 'VND',
        range: { from: fromDate, to: toDate, days },
        points: inWindow.map((p) => ({
          id: p.id,
          seq: p.seq.toString(),
          priceVnd: p.priceVnd.toString(),
          originalVnd: p.originalVnd ? p.originalVnd.toString() : null,
          receivedAt: p.receivedAt.toISOString(),
          sourceTimeRaw: p.sourceTimeRaw,
          sourceAt: p.sourceAt ? p.sourceAt.toISOString() : null,
          provenance: p.provenance,
          quality: p.quality,
          afterGap: p.afterGap,
        })),
        gaps: [],
        coverage: observedCalc.coverage,
        stats: observedCalc.stats,
        truncated: false,
      };
    }

    const rows = series
      ? await this.prisma.dailyPrice.findMany({
          where: {
            seriesId: series.id,
            priceDate: {
              gte: new Date(`${fromDate}T00:00:00.000Z`),
              lte: new Date(`${toDate}T00:00:00.000Z`),
            },
            quality: { notIn: [PriceQuality.SUSPECT, PriceQuality.REJECTED] },
          },
          orderBy: { priceDate: 'asc' },
        })
      : [];

    const samples = rows.map((row) => ({
      date: formatUtcDate(row.priceDate),
      priceVnd: row.priceVnd,
    }));

    const { coverage, stats } = computeDailyStatistics(samples, fromDate, toDate);
    const truncated = rows.some((row) => {
      const f = row.flags as Record<string, unknown> | null;
      return f?.partial === true;
    });

    return {
      productId: product.id,
      subjectId: subject.id,
      subjectKind: subject.kind,
      resolution: 'daily' as const,
      source: sourceCode,
      priceKind,
      currency: 'VND',
      range: { from: fromDate, to: toDate, days },
      points: rows.map((row) => ({
        date: formatUtcDate(row.priceDate),
        priceVnd: row.priceVnd.toString(),
        originalVnd: row.originalVnd ? row.originalVnd.toString() : null,
        sourceTimeRaw: row.sourceTimeRaw,
        observedAt: row.observedAt.toISOString(),
        quality: row.quality,
      })),
      gaps: [],
      coverage,
      stats,
      truncated,
    };
  }

  private resolveDateRange(query: ProductHistoryQuery): {
    fromDate: string;
    toDate: string;
    days: number;
  } {
    if (query.from || query.to) {
      if (!query.from || !query.to || !isCalendarDate(query.from) || !isCalendarDate(query.to)) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'Both from and to must be valid YYYY-MM-DD calendar dates.',
        });
      }
      const days = inclusiveCalendarDays(query.from, query.to);
      if (days < 1 || days > MAX_HISTORY_DAYS) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: `Date range must be between 1 and ${MAX_HISTORY_DAYS} days.`,
        });
      }
      return { fromDate: query.from, toDate: query.to, days };
    }

    const days = query.days ?? 90;
    if (!Number.isInteger(days) || days < 1 || days > MAX_HISTORY_DAYS) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: `days must be an integer between 1 and ${MAX_HISTORY_DAYS}.`,
      });
    }

    const today = new Date();
    const toDate = formatUtcDate(today);
    const fromDate = formatUtcDate(addDaysUtc(today, -(days - 1)));
    return { fromDate, toDate, days };
  }
}
