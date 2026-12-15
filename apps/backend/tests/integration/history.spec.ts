import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/bootstrap';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { DailyHistoryService } from '../../src/modules/pricing/daily-history.service';
import { CatalogService } from '../../src/modules/products/catalog.service';
import {
  type DailyPoint,
  PRICE_PROVIDER,
  type PriceProvider,
  type ProviderBatch,
} from '../../src/providers/price-provider';

describe('daily price history, chunking, and restart persistence', () => {
  const prisma = new PrismaService();
  let app: INestApplication;
  let catalogService: CatalogService;
  let historyService: DailyHistoryService;

  const mockHistoryHandler = vi.fn<PriceProvider['getHistory']>();
  const mockProvider: PriceProvider = {
    code: 'ADDLIVETAG',
    resolveShortUrl: async () => '45703342049',
    getPrices: async () => ({ items: [], limits: {}, truncated: false }),
    getHistory: (ids, opts) => mockHistoryHandler(ids, opts),
  };

  async function bootApp(): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PRICE_PROVIDER)
      .useValue(mockProvider)
      .compile();

    const instance = moduleRef.createNestApplication();
    configureApp(instance);
    await instance.init();
    await instance.listen(0, '127.0.0.1');
    return instance;
  }

  beforeAll(async () => {
    const identity = await prisma.$queryRaw<Array<{ db: string; usr: string }>>`
      SELECT current_database() AS db, current_user AS usr
    `;
    expect(identity[0]).toEqual({ db: 'shopee_test', usr: 'shopee_test' });
    await seedDatabase(prisma as unknown as PrismaClient);
    app = await bootApp();
    catalogService = app.get(CatalogService);
    historyService = app.get(DailyHistoryService);
  });

  beforeEach(async () => {
    mockHistoryHandler.mockReset();
    await prisma.priceCheck.deleteMany();
    await prisma.priceSeries.updateMany({ data: { latestValidPointId: null } });
    await prisma.priceHistory.deleteMany();
    await prisma.fetchUnit.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.dailyPrice.deleteMany();
    await prisma.priceSeries.deleteMany();
    await prisma.subject.deleteMany();
    await prisma.variant.deleteMany();
    await prisma.product.deleteMany();
    await prisma.shop.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('does not fill missing day', async () => {
    const resolved = await catalogService.resolveSubject({
      input: 'https://shopee.vn/product/38003654/1589295236',
    });
    if (!resolved.resolved) throw new Error('Expected resolved');

    const batchPayload: ProviderBatch<DailyPoint[]> = {
      items: [
        {
          itemId: '1589295236',
          status: 'success',
          reason: null,
          receivedAt: '2026-12-15T01:00:00.000Z',
          data: [
            {
              date: '2026-12-12',
              priceVnd: '100000',
              currency: 'VND',
              recordedTimeRaw: '2026-12-12 09:00:00',
            },
            {
              date: '2026-12-14',
              priceVnd: '140000',
              currency: 'VND',
              recordedTimeRaw: '2026-12-14 09:00:00',
            },
          ],
        },
      ],
      limits: { truncated: false },
      truncated: false,
    };
    mockHistoryHandler.mockResolvedValue(batchPayload);

    // Send the same history payload twice (including duplicate item IDs in input).
    await historyService.syncDailyHistory(['1589295236', '1589295236'], { days: 3 });
    await historyService.syncDailyHistory(['1589295236'], { days: 3 });

    const countInDb = await prisma.dailyPrice.count();
    expect(countInDb).toBe(2);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/products/${resolved.product.id}/history`)
      .query({
        subjectId: resolved.subject.id,
        resolution: 'daily',
        from: '2026-12-12',
        to: '2026-12-14',
      })
      .expect(200);

    expect(res.body.data.resolution).toBe('daily');
    expect(res.body.data.points).toHaveLength(2);
    expect(res.body.data.coverage).toMatchObject({
      coveredDays: 2,
      expectedDays: 3,
    });
    expect(res.body.data.stats).toMatchObject({
      minVnd: '100000',
      maxVnd: '140000',
      avgVnd: '120000',
      medianVnd: '120000',
      pointCount: 2,
    });

    // Observed resolution must stay separate and empty when no observations exist yet.
    const observedRes = await request(app.getHttpServer())
      .get(`/api/v1/products/${resolved.product.id}/history`)
      .query({
        subjectId: resolved.subject.id,
        resolution: 'observed',
        from: '2026-12-12',
        to: '2026-12-14',
      })
      .expect(200);
    expect(observedRes.body.data.resolution).toBe('observed');
    expect(observedRes.body.data.points).toEqual([]);
  });

  it('chunks by 20, halves truncated batches until single item partial, validates 730-day cap, rejects mismatched subject, and survives app restart', async () => {
    // 1. Validate days > 730 rejected, days = 730 accepted.
    await expect(historyService.syncDailyHistory(['1589295236'], { days: 731 })).rejects.toThrow();

    // 2. Chunking >20 items + binary splitting when truncated down to single item partial.
    const ids = Array.from({ length: 22 }, (_, i) => String(5000000 + i));
    for (const id of ids) {
      await catalogService.resolveSubject({ input: id });
    }

    const callSizes: number[] = [];
    mockHistoryHandler.mockImplementation(async (batchIds) => {
      callSizes.push(batchIds.length);
      // Simulate truncation whenever item '5000020' is in the batch.
      const hasHeavyItem = batchIds.includes('5000020');
      return {
        items: batchIds.map((itemId) => ({
          itemId,
          status: 'success',
          reason: null,
          receivedAt: '2026-12-15T01:00:00.000Z',
          data: [
            {
              date: '2026-12-14',
              priceVnd: itemId === '5000020' ? '333000' : '150000',
              currency: 'VND',
              recordedTimeRaw: '2026-12-14 12:00:00',
            },
          ],
        })),
        limits: { truncated: hasHeavyItem },
        truncated: hasHeavyItem,
      };
    });

    const syncResult = await historyService.syncDailyHistory(ids, { days: 730 });
    expect(callSizes[0]).toBe(20);
    // Second chunk of 2 ([5000020, 5000021]) is truncated -> splits into [5000020] (partial) and [5000021] (complete).
    expect(callSizes).toEqual([20, 2, 1, 1]);
    expect(syncResult.partialItemIds).toEqual(['5000020']);

    // 3. Querying subject belonging to another product must be rejected.
    const productA = await prisma.product.findUniqueOrThrow({
      where: { platform_externalId: { platform: 'SHOPEE', externalId: '5000000' } },
      include: { subjects: true },
    });
    const productB = await prisma.product.findUniqueOrThrow({
      where: { platform_externalId: { platform: 'SHOPEE', externalId: '5000020' } },
      include: { subjects: true },
    });

    const badSubjectRes = await request(app.getHttpServer())
      .get(`/api/v1/products/${productA.id}/history`)
      .query({ subjectId: productB.subjects[0]!.id, resolution: 'daily', days: 7 })
      .expect(400);
    expect(badSubjectRes.body.error.code).toBe('INVALID_INPUT');

    // Over 730 days via HTTP query rejected.
    await request(app.getHttpServer())
      .get(`/api/v1/products/${productB.id}/history`)
      .query({ resolution: 'daily', days: 731 })
      .expect(400);

    // 4. Close app and reopen against the same test DB; verify data persists accurately.
    await app.close();
    app = await bootApp();
    catalogService = app.get(CatalogService);
    historyService = app.get(DailyHistoryService);

    const afterRestart = await request(app.getHttpServer())
      .get(`/api/v1/products/${productB.id}/history`)
      .query({
        resolution: 'daily',
        from: '2026-12-14',
        to: '2026-12-14',
      })
      .expect(200);

    expect(afterRestart.body.data.points).toEqual([
      expect.objectContaining({ date: '2026-12-14', priceVnd: '333000' }),
    ]);

    const productDetail = await request(app.getHttpServer())
      .get(`/api/v1/products/${productB.id}`)
      .expect(200);
    expect(productDetail.body.data.externalId).toBe('5000020');
  });

  it('returns observed resolution separately from daily and computes duration-weighted average', async () => {
    const resolved = await catalogService.resolveSubject({
      input: 'https://shopee.vn/product/38003654/1589295236',
    });
    if (!resolved.resolved) throw new Error('Expected resolved');

    const series = await catalogService.ensureSeries(resolved.subject.id, 'ADDLIVETAG');
    const h = (hour: number) => new Date(`2026-12-15T${String(hour).padStart(2, '0')}:00:00.000Z`);

    // Same day daily price (450k) must stay completely separate from observed stats!
    await historyService.persistDailyPointsForItem(
      '1589295236',
      [{ date: '2026-12-15', priceVnd: '450000', currency: 'VND', recordedTimeRaw: null }],
      h(14),
    );

    // Observed points: 08-10h 500k (2h), 10-12h 400k (2h), 12-14h 600k (2h), lastSuccessAt = 14h -> avg = 500k!
    await prisma.priceHistory.createMany({
      data: [
        {
          seriesId: series.id,
          seq: 1n,
          priceVnd: 500_000n,
          receivedAt: h(8),
          provenance: 'API',
          quality: 'UNVERIFIED',
          sampleKey: 'obs-test-1',
        },
        {
          seriesId: series.id,
          seq: 2n,
          priceVnd: 400_000n,
          receivedAt: h(10),
          provenance: 'API',
          quality: 'UNVERIFIED',
          sampleKey: 'obs-test-2',
        },
        {
          seriesId: series.id,
          seq: 3n,
          priceVnd: 600_000n,
          receivedAt: h(12),
          provenance: 'API',
          quality: 'UNVERIFIED',
          sampleKey: 'obs-test-3',
        },
      ],
    });
    await prisma.priceSeries.update({
      where: { id: series.id },
      data: { lastSuccessAt: h(14), lastCheckAt: h(14) },
    });

    const obsRes = await request(app.getHttpServer())
      .get(`/api/v1/products/${resolved.product.id}/history`)
      .query({
        subjectId: resolved.subject.id,
        resolution: 'observed',
        from: '2026-12-15',
        to: '2026-12-15',
      })
      .expect(200);

    expect(obsRes.body.data.resolution).toBe('observed');
    expect(obsRes.body.data.points).toHaveLength(3);
    expect(obsRes.body.data.stats).toMatchObject({
      minVnd: '400000',
      maxVnd: '600000',
      avgVnd: '500000',
      pointCount: 3,
    });
  });
});
