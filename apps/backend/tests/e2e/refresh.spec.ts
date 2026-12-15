import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/bootstrap';
import { CLOCK, type Clock } from '../../src/common/clock';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { ActorService } from '../../src/modules/users/actor.service';
import type { Actor } from '../../src/modules/users/actor.interface';
import {
  PRICE_PROVIDER,
  type PriceProvider,
  type ProviderBatch,
  type Quote,
} from '../../src/providers/price-provider';

describe('manual refresh deduplication, cooldown boundaries, observations, and dynamic views', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let currentNow = new Date('2026-12-15T08:00:00.000Z');
  const fakeClock: Clock = { now: () => new Date(currentNow.getTime()) };
  let ownerA: Actor;
  let ownerB: Actor;
  let currentActor: Actor;

  const getPricesMock = vi.fn<PriceProvider['getPrices']>();
  const mockProvider: PriceProvider = {
    code: 'ADDLIVETAG',
    resolveShortUrl: async () => '45703342049',
    getPrices: (ids, opts) => getPricesMock(ids, opts),
    getHistory: async (ids) => ({
      items: ids.map((id) => ({
        itemId: id,
        status: 'no_data' as const,
        reason: null,
        receivedAt: currentNow.toISOString(),
        data: [],
      })),
      limits: {},
      truncated: false,
    }),
  };

  function makeApiQuote(
    itemId: string,
    priceVnd: string,
    receivedAt: Date,
  ): ProviderBatch<Quote>['items'][number] {
    return {
      itemId,
      status: 'success',
      reason: null,
      receivedAt: receivedAt.toISOString(),
      data: {
        priceVnd,
        source: 'api',
        lastUpdateRaw: '2026-12-15 08:00:00',
        variantExternalId: null,
        priceKind: 'BASE',
        metadata: {
          shopId: '38003654',
          productName: `Product ${itemId}`,
          inStock: true,
        },
      },
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CLOCK)
      .useValue(fakeClock)
      .overrideProvider(PRICE_PROVIDER)
      .useValue(mockProvider)
      .overrideProvider(ActorService)
      .useValue({ resolveActor: async () => currentActor })
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = app.get(PrismaService);
    const seeded = await seedDatabase(prisma as unknown as PrismaClient);
    ownerA = { id: seeded.owner.id, login: seeded.owner.login, role: seeded.owner.role };

    const userB = await prisma.user.upsert({
      where: { login: 'refresh-test-owner-b' },
      update: { enabled: true },
      create: { login: 'refresh-test-owner-b', role: 'USER', enabled: true },
    });
    ownerB = { id: userB.id, login: userB.login, role: userB.role };
    currentActor = ownerA;
  });

  beforeEach(async () => {
    currentNow = new Date('2026-12-15T08:00:00.000Z');
    currentActor = ownerA;
    getPricesMock.mockReset();
    getPricesMock.mockImplementation(async (ids) => ({
      items: ids.map((id) => makeApiQuote(id, '200000', currentNow)),
      limits: { apiRemaining: 145, sourceRateLimited: false },
      truncated: false,
      httpStatus: 200,
      sanitizedBody: { status: 'success', count: ids.length },
    }));

    await prisma.cooldown.deleteMany();
    await prisma.rawPayload.deleteMany();
    await prisma.priceCheck.deleteMany();
    await prisma.priceSeries.updateMany({ data: { latestValidPointId: null } });
    await prisma.priceHistory.deleteMany();
    await prisma.jobItem.deleteMany();
    await prisma.job.deleteMany();
    await prisma.fetchUnit.deleteMany();
    await prisma.purchase.deleteMany();
    await prisma.membership.deleteMany();
    await prisma.itemTag.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.collection.deleteMany({ where: { isDefault: false } });
    await prisma.requestReceipt.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('shares concurrent refresh job, returns 409 on body conflict, and enforces exact ±1s cooldowns for 60/180/300 without extending timer on 429', async () => {
    const colRes = await request(app.getHttpServer())
      .post('/api/v1/collections')
      .send({ name: 'Refresh List' })
      .expect(201);
    const colId = colRes.body.data.id as string;

    // Add item (initial call uses fixture/mock; reset mock call count right after).
    const addRes = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: 'https://shopee.vn/product/38003654/1589295236',
        collectionIds: [colId],
      })
      .expect(201);
    const productId = addRes.body.data.productId as string;

    // Reset counts so we measure ONLY the refresh request!
    await prisma.priceCheck.deleteMany();
    getPricesMock.mockClear();

    // 1. Concurrent identical requests with same Idempotency-Key -> same jobId, 1 provider call, 1 price_check!
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/refreshes')
        .set('Idempotency-Key', 'idem-prod-1')
        .send({ scope: 'PRODUCT', scopeId: productId }),
      request(app.getHttpServer())
        .post('/api/v1/refreshes')
        .set('Idempotency-Key', 'idem-prod-1')
        .send({ scope: 'PRODUCT', scopeId: productId }),
    ]);

    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(r1.body.data.jobId).toBe(r2.body.data.jobId);
    expect(getPricesMock).toHaveBeenCalledTimes(1);
    expect(await prisma.priceCheck.count()).toBe(1);

    // 2. Same Idempotency-Key with DIFFERENT body -> 409 IDEMPOTENCY_CONFLICT.
    const conflictRes = await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-prod-1')
      .send({ scope: 'ALL' })
      .expect(409);
    expect(conflictRes.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

    // 3. PRODUCT cooldown boundary: +59s -> 429 (and rejected request must NOT extend timer!); +60s -> 202!
    currentNow = new Date('2026-12-15T08:00:59.000Z');
    const prodBlocked = await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-prod-59s')
      .send({ scope: 'PRODUCT', scopeId: productId })
      .expect(429);
    expect(prodBlocked.body.error.code).toBe('REFRESH_COOLDOWN');
    expect(prodBlocked.body.error.retryAfterSeconds).toBe(1);
    expect(prodBlocked.headers['retry-after']).toBe('1');

    // At +60s (1s after the rejected call): MUST succeed -> proves 429 did NOT extend timer!
    currentNow = new Date('2026-12-15T08:01:00.000Z');
    await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-prod-60s')
      .send({ scope: 'PRODUCT', scopeId: productId })
      .expect(202);

    // 4. COLLECTION cooldown boundary: 180s -> +179s returns 429, +180s returns 202!
    currentNow = new Date('2026-12-15T08:10:00.000Z');
    await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-col-0')
      .send({ scope: 'COLLECTION', scopeId: colId })
      .expect(202);

    currentNow = new Date('2026-12-15T08:12:59.000Z'); // +179s
    const colBlocked = await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-col-179s')
      .send({ scope: 'COLLECTION', scopeId: colId })
      .expect(429);
    expect(colBlocked.body.error.retryAfterSeconds).toBe(1);

    currentNow = new Date('2026-12-15T08:13:00.000Z'); // +180s
    await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-col-180s')
      .send({ scope: 'COLLECTION', scopeId: colId })
      .expect(202);

    // 5. ALL cooldown boundary: 300s -> +299s returns 429, +300s returns 202!
    currentNow = new Date('2026-12-15T08:20:00.000Z');
    await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-all-0')
      .send({ scope: 'ALL' })
      .expect(202);

    currentNow = new Date('2026-12-15T08:24:59.000Z'); // +299s
    const allBlocked = await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-all-299s')
      .send({ scope: 'ALL' })
      .expect(429);
    expect(allBlocked.body.error.retryAfterSeconds).toBe(1);

    currentNow = new Date('2026-12-15T08:25:00.000Z'); // +300s
    await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'idem-all-300s')
      .send({ scope: 'ALL' })
      .expect(202);
  });

  it('handles mid-batch partial failures (Fixture C), dynamic views PRICE_DROP and TARGET_REACHED, and isolates jobs across owners', async () => {
    const colRes = await request(app.getHttpServer())
      .post('/api/v1/collections')
      .send({ name: 'Fixture C Batch' })
      .expect(201);
    const colId = colRes.body.data.id as string;

    // Create 3 items: valid listing (target 175000), unresolved variant (target 300000), and stale/missing product.
    getPricesMock.mockImplementation(async (ids) => ({
      items: ids.map((id) => makeApiQuote(id, '200000', currentNow)),
      limits: { apiRemaining: 140 },
      truncated: false,
      httpStatus: 200,
    }));

    const item1Res = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: 'https://shopee.vn/product/38003654/1589295236',
        targetVnd: '175000',
        collectionIds: [colId],
      })
      .expect(201);
    const item1Id = item1Res.body.data.id as string;

    const unresolvedRes = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: 'https://shopee.vn/product/38003654/1589295236',
        variant: 'Đen XL',
        targetVnd: '300000',
        collectionIds: [colId],
      })
      .expect(201);
    const unresolvedId = unresolvedRes.body.data.id as string;

    const item2Res = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: '7770000001',
        collectionIds: [colId],
      })
      .expect(201);

    const item3Res = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: '7770000002',
        collectionIds: [colId],
      })
      .expect(201);

    expect(item2Res.body.data.id).toBeTruthy();
    expect(item3Res.body.data.id).toBeTruthy();

    // Now advance time and simulate Fixture C batch response:
    // 1589295236 drops from 200000 -> 169000 (API), 7770000001 is stale, 7770000002 is missing!
    currentNow = new Date('2026-12-15T09:00:00.000Z');
    getPricesMock.mockResolvedValueOnce({
      items: [
        makeApiQuote('1589295236', '169000', currentNow),
        {
          itemId: '7770000001',
          status: 'stale',
          reason: 'api_fetch_failed',
          receivedAt: currentNow.toISOString(),
          data: {
            priceVnd: '100000',
            source: 'fallback',
            lastUpdateRaw: '2026-12-10 08:00:00',
            variantExternalId: null,
            priceKind: 'BASE',
            metadata: {},
          },
        },
        {
          itemId: '7770000002',
          status: 'missing',
          reason: 'item_not_returned',
          receivedAt: currentNow.toISOString(),
          data: null,
        },
      ],
      limits: { apiRemaining: 137 },
      truncated: false,
      httpStatus: 200,
    });

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'fixture-c-batch')
      .send({ scope: 'COLLECTION', scopeId: colId })
      .expect(202);

    const jobRes = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${refreshRes.body.data.jobId}`)
      .expect(200);
    expect(jobRes.body.data.state).toBe('PARTIAL');

    // Missing item 7770000002 must NOT be marked REMOVED automatically!
    const missingProd = await prisma.product.findUniqueOrThrow({
      where: { platform_externalId: { platform: 'SHOPEE', externalId: '7770000002' } },
    });
    expect(missingProd.availability).not.toBe('REMOVED');

    // Dynamic view PRICE_DROP: includes item1 (200k -> 169k continuous), excludes unresolvedId!
    const dropView = await request(app.getHttpServer())
      .get('/api/v1/watch-items')
      .query({ view: 'PRICE_DROP' })
      .expect(200);
    const dropIds = dropView.body.data.map((i: { id: string }) => i.id);
    expect(dropIds).toContain(item1Id);
    expect(dropIds).not.toContain(unresolvedId);

    // Dynamic view TARGET_REACHED: includes item1 (169k <= 175k with fresh API proof), excludes unresolvedId!
    const targetView = await request(app.getHttpServer())
      .get('/api/v1/watch-items')
      .query({ view: 'TARGET_REACHED' })
      .expect(200);
    const targetIds = targetView.body.data.map((i: { id: string }) => i.id);
    expect(targetIds).toContain(item1Id);
    expect(targetIds).not.toContain(unresolvedId);

    // If the latest point is marked afterGap=true (drop across a gap), PRICE_DROP must exclude it!
    await prisma.priceHistory.updateMany({
      where: { priceVnd: 169_000n },
      data: { afterGap: true },
    });
    const dropAfterGap = await request(app.getHttpServer())
      .get('/api/v1/watch-items')
      .query({ view: 'PRICE_DROP' })
      .expect(200);
    expect(dropAfterGap.body.data.map((i: { id: string }) => i.id)).not.toContain(item1Id);

    // Owner B cannot inspect Owner A's refresh job (even if Owner B watches the same product).
    currentActor = ownerB;
    await request(app.getHttpServer())
      .get(`/api/v1/jobs/${refreshRes.body.data.jobId}`)
      .expect(404);
    currentActor = ownerA;
  });

  it('deduplicates overlapping single-product and collection refreshes on an active fetch unit and marks interrupted running units retryable on restart', async () => {
    const colRes = await request(app.getHttpServer())
      .post('/api/v1/collections')
      .send({ name: 'Overlap Col' })
      .expect(201);
    const colId = colRes.body.data.id as string;

    const addRes = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: 'https://shopee.vn/product/38003654/1589295236',
        collectionIds: [colId],
      })
      .expect(201);
    const productId = addRes.body.data.productId as string;

    // Simulate an in-flight provider call so single-product refresh and collection refresh overlap deterministically!
    let signalProviderEntered!: () => void;
    const providerEntered = new Promise<void>((resolve) => {
      signalProviderEntered = resolve;
    });
    let releaseProvider!: () => void;
    const providerGate = new Promise<void>((resolve) => {
      releaseProvider = resolve;
    });

    getPricesMock.mockClear();
    getPricesMock.mockImplementationOnce(async (ids) => {
      signalProviderEntered();
      await providerGate;
      return {
        items: ids.map((id) => makeApiQuote(id, '195000', currentNow)),
        limits: { apiRemaining: 130 },
        truncated: false,
        httpStatus: 200,
      };
    });

    const singlePromise = request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'overlap-single')
      .send({ scope: 'PRODUCT', scopeId: productId })
      .then((res) => res);

    // Wait deterministically until the first request has claimed the unit and entered the provider call!
    await providerEntered;

    const collectionRes = await request(app.getHttpServer())
      .post('/api/v1/refreshes')
      .set('Idempotency-Key', 'overlap-collection')
      .send({ scope: 'COLLECTION', scopeId: colId });

    releaseProvider();
    const singleRes = await singlePromise;

    expect(singleRes.status).toBe(202);
    expect(collectionRes.status).toBe(202);
    // Both jobs shared the exact same active fetch unit -> provider called ONLY ONCE!
    expect(getPricesMock).toHaveBeenCalledTimes(1);

    // Simulate interrupted RUNNING unit left behind by a crash/restart.
    const source = await prisma.dataSource.findUniqueOrThrow({ where: { code: 'ADDLIVETAG' } });
    const stuckUnit = await prisma.fetchUnit.create({
      data: {
        sourceId: source.id,
        productId,
        operation: 'PRICE_CHECK',
        activeKey: `${source.id}:${productId}:PRICE_CHECK`,
        state: 'RUNNING',
        claimVersion: 1,
        attempts: 1,
        dueAt: currentNow,
        mode: 'FORCE_REFRESH',
      },
    });
    const stuckJob = await prisma.job.create({
      data: {
        ownerId: ownerA.id,
        kind: 'MANUAL_REFRESH',
        scopeKey: `PRODUCT:${productId}`,
        requestKey: `stuck-job-${Date.now()}`,
        requestHash: 'hash',
        state: 'RUNNING',
        items: {
          create: {
            ordinal: 1,
            productId,
            unitId: stuckUnit.id,
            status: 'RUNNING',
          },
        },
      },
    });

    const { BatchRunner } = await import('../../src/modules/tracking/batch-runner');
    const runner = app.get(BatchRunner);
    const recovered = await runner.recoverInterruptedUnits();
    expect(recovered.unitsRecovered).toBe(1);
    expect(recovered.jobsMarkedPartial).toBe(1);

    const recoveredJobRes = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${stuckJob.id}`)
      .expect(200);
    expect(recoveredJobRes.body.data.state).toBe('PARTIAL');
    expect(recoveredJobRes.body.data.reason).toBe('interrupted_by_restart_retryable');
  });
});
