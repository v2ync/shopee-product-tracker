import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/bootstrap';
import { CLOCK, type Clock } from '../../src/common/clock';
import { PrismaService } from '../../src/common/prisma/prisma.service';

describe('bulk import preview, CSV/JSON parsing, and idempotent confirm', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let currentNow = new Date('2026-12-15T02:00:00.000Z');
  const fakeClock: Clock = { now: () => new Date(currentNow.getTime()) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CLOCK)
      .useValue(fakeClock)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = app.get(PrismaService);
    await seedDatabase(prisma as unknown as PrismaClient);
  });

  beforeEach(async () => {
    currentNow = new Date('2026-12-15T02:00:00.000Z');
    await prisma.jobItem.deleteMany();
    await prisma.job.deleteMany();
    await prisma.importRow.deleteMany();
    await prisma.importPreview.deleteMany();
    await prisma.purchase.deleteMany();
    await prisma.membership.deleteMany();
    await prisma.itemTag.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.requestReceipt.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('confirms the same preview once under concurrency and handles full+short duplicate, invalid row, and valid second product', async () => {
    const textInput = [
      'https://shopee.vn/product/88201679/45703342049',
      'https://s.shopee.vn/fixture-a',
      'https://evil.example/not-shopee',
      'https://shopee.vn/product/38003654/1589295236',
    ].join('\n');

    const previewRes = await request(app.getHttpServer())
      .post('/api/v1/imports/preview')
      .send({ text: textInput })
      .expect(201);

    const previewId = previewRes.body.data.previewId as string;
    expect(previewRes.body.data.counts).toMatchObject({
      total: 4,
      new: 2,
      duplicate: 1,
      invalid: 1,
    });

    // Preview must NOT write any watch items!
    expect(await prisma.watchItem.count()).toBe(0);

    // Out-of-range row number must be rejected.
    await request(app.getHttpServer())
      .post(`/api/v1/imports/${previewId}/confirm`)
      .set('Idempotency-Key', 'bad-range')
      .send({ rowNumbers: [1, 99] })
      .expect(400);

    // Two concurrent confirms for the same preview must create ONLY ONE job and return the SAME jobId!
    const confirmKey = 'confirm-once-key-1';
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/imports/${previewId}/confirm`)
        .set('Idempotency-Key', confirmKey)
        .send({ rowNumbers: [1, 2, 3, 4] }),
      request(app.getHttpServer())
        .post(`/api/v1/imports/${previewId}/confirm`)
        .set('Idempotency-Key', confirmKey)
        .send({ rowNumbers: [1, 2, 3, 4] }),
    ]);

    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(r1.body.data.jobId).toBe(r2.body.data.jobId);

    // Check GET /jobs/:id reports input row total separately from unique products and per-row reasons.
    const jobRes = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${r1.body.data.jobId}`)
      .expect(200);

    expect(jobRes.body.data.totals).toMatchObject({
      totalRows: 4,
      uniqueProducts: 2,
    });
    expect(jobRes.body.data.items).toHaveLength(4);
    expect(jobRes.body.data.items[2].status).toBe('FAILED');
    expect(jobRes.body.data.items[2].reason).toBeTruthy();

    // Two valid watch items created despite duplicate full+short URLs and 1 invalid row.
    expect(await prisma.watchItem.count()).toBe(2);
  });

  it('parses UTF-8 BOM CSV with quoted commas, rejects malformed JSON, and rejects expired preview', async () => {
    const bomCsv =
      '\uFEFFinput,variant,targetPriceVnd\r\n' +
      '"https://shopee.vn/product/38003654/1589295236","Đen, bản 128GB",150000\r\n' +
      '9007199254740993,,250000\r\n';

    const csvPreview = await request(app.getHttpServer())
      .post('/api/v1/imports/preview')
      .send({ csv: bomCsv })
      .expect(201);

    expect(csvPreview.body.data.rows).toHaveLength(2);
    expect(csvPreview.body.data.rows[0]).toMatchObject({
      rowNumber: 1,
      status: 'NEW',
      externalId: '1589295236',
      options: { variant: 'Đen, bản 128GB', targetVnd: '150000' },
    });
    expect(csvPreview.body.data.rows[1]).toMatchObject({
      rowNumber: 2,
      status: 'NEW',
      externalId: '9007199254740993',
      options: { targetVnd: '250000' },
    });

    // Malformed JSON rejected with 400 INVALID_INPUT.
    const badJson = await request(app.getHttpServer())
      .post('/api/v1/imports/preview')
      .send({ jsonText: '{"not":"an-array"}' })
      .expect(400);
    expect(badJson.body.error.code).toBe('INVALID_INPUT');

    // Expire preview by advancing clock 31 minutes -> confirm must fail!
    currentNow = new Date(currentNow.getTime() + 31 * 60 * 1000);
    const expiredRes = await request(app.getHttpServer())
      .post(`/api/v1/imports/${csvPreview.body.data.previewId}/confirm`)
      .set('Idempotency-Key', 'expired-confirm')
      .send({ rowNumbers: [1] })
      .expect(422);
    expect(expiredRes.body.error.code).toBe('PREVIEW_EXPIRED');
  });
});
