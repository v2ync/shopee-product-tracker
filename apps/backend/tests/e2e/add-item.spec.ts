import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/bootstrap';
import { PrismaService } from '../../src/common/prisma/prisma.service';

describe('Quick Add and Advanced Add watch-items', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = app.get(PrismaService);
    await seedDatabase(prisma as unknown as PrismaClient);
  });

  beforeEach(async () => {
    await prisma.purchase.deleteMany();
    await prisma.membership.deleteMany();
    await prisma.itemTag.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.collection.deleteMany({ where: { isDefault: false } });
    await prisma.tag.deleteMany();
    await prisma.requestReceipt.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('supports Quick Add with NORMAL priority, duplicate add across collections without overwriting customizations, and separates UNRESOLVED SKU from LISTING', async () => {
    // 1. Quick Add -> default collection, NORMAL priority, LISTING matchState.
    const quickRes = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .set('Idempotency-Key', 'quick-add-1')
      .send({ input: 'https://shopee.vn/product/38003654/1589295236' })
      .expect(201);

    expect(quickRes.body.data).toMatchObject({
      lifecycle: 'TRACKING',
      priority: 'NORMAL',
      matchState: 'LISTING',
    });
    const listingItemId = quickRes.body.data.id as string;

    // Customize priority and target on the listing item.
    await request(app.getHttpServer())
      .patch(`/api/v1/watch-items/${listingItemId}`)
      .send({ priority: 'HIGH', targetVnd: '145000', note: 'My custom note' })
      .expect(200);

    // 2. Adding the same product again into a new collection must attach membership WITHOUT overwriting priority/target/note.
    const col2Res = await request(app.getHttpServer())
      .post('/api/v1/collections')
      .send({ name: 'Second List' })
      .expect(201);
    const col2Id = col2Res.body.data.id as string;

    const dupAddRes = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: 'https://shopee.vn/product/38003654/1589295236',
        collectionIds: [col2Id],
        priority: 'LOW',
        targetVnd: '199000',
        note: 'Should not overwrite',
      })
      .expect(201);

    expect(dupAddRes.body.data.id).toBe(listingItemId);
    expect(dupAddRes.body.data.priority).toBe('HIGH');
    expect(dupAddRes.body.data.targetVnd).toBe('145000');
    expect(dupAddRes.body.data.note).toBe('My custom note');
    expect(dupAddRes.body.data.collectionIds).toContain(col2Id);
    expect(dupAddRes.body.data.collectionIds).toHaveLength(2);

    // 3. Advanced Add with unresolved variant text must be a SEPARATE watch item (UNRESOLVED) and never report listing quote as currentPriceVnd.
    const tagRes = await request(app.getHttpServer())
      .post('/api/v1/tags')
      .send({ name: 'Keyboard' })
      .expect(201);

    const advancedRes = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({
        input: 'https://shopee.vn/product/38003654/1589295236',
        variant: 'Đen XL',
        targetVnd: '150000',
        priority: 'HIGH',
        collectionIds: [col2Id],
        tagIds: [tagRes.body.data.id],
        notifyEnabled: true,
        saleOptIn: true,
      })
      .expect(201);

    expect(advancedRes.body.data.id).not.toBe(listingItemId);
    expect(advancedRes.body.data).toMatchObject({
      lifecycle: 'TRACKING',
      matchState: 'UNRESOLVED',
      requestedVariant: 'Đen XL',
      currentPriceVnd: null,
      alertEligible: false,
      reason: 'VARIANT_PRICE_UNAVAILABLE',
    });
  });
});
