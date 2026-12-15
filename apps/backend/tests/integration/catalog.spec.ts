import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { CatalogService } from '../../src/modules/products/catalog.service';
import { FixturePriceProvider } from '../../src/providers/fixture-provider';

describe('catalog identity and subject resolution', () => {
  const prisma = new PrismaService();
  let catalogService: CatalogService;
  let provider: FixturePriceProvider;

  beforeAll(async () => {
    const identity = await prisma.$queryRaw<Array<{ db: string; usr: string }>>`
      SELECT current_database() AS db, current_user AS usr
    `;
    expect(identity[0]).toEqual({ db: 'shopee_test', usr: 'shopee_test' });
    await seedDatabase(prisma as unknown as PrismaClient);
    provider = new FixturePriceProvider();
    catalogService = new CatalogService(prisma, provider);
  });

  beforeEach(async () => {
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
    await prisma.$disconnect();
  });

  it('upserts one listing concurrently', async () => {
    const [first, second] = await Promise.all([
      catalogService.resolveSubject({
        input: 'https://shopee.vn/product/88201679/45703342049',
        metadata: {
          shopId: '88201679',
          shopName: 'Fixture A Store',
          productName: 'Logitech M185 Wireless Mouse',
        },
      }),
      catalogService.resolveSubject({
        input: 'https://shopee.vn/product/88201679/45703342049',
        metadata: {
          shopId: '88201679',
          shopName: 'Fixture A Store',
          productName: 'Logitech M185 Wireless Mouse',
        },
      }),
    ]);

    expect(first.resolved).toBe(true);
    expect(second.resolved).toBe(true);
    if (!first.resolved || !second.resolved) throw new Error('Expected resolved');

    expect(first.product.id).toBe(second.product.id);
    expect(first.subject.id).toBe(second.subject.id);

    const productCount = await prisma.product.count({
      where: { platform: 'SHOPEE', externalId: '45703342049' },
    });
    const subjectCount = await prisma.subject.count({
      where: { productId: first.product.id, scopeKey: 'listing' },
    });
    expect(productCount).toBe(1);
    expect(subjectCount).toBe(1);
  });

  it('keeps products with identical names but different external IDs separate and preserves metadata against null overwrites', async () => {
    const a = await catalogService.resolveSubject({
      input: '9007199254740993',
      metadata: {
        shopId: '1001',
        shopName: 'Shop Alpha',
        productName: 'Same Name Mouse',
        imageUrl: 'https://cf.shopee.vn/file/a.jpg',
      },
    });
    const b = await catalogService.resolveSubject({
      input: '9007199254740994',
      metadata: {
        shopId: '1001',
        shopName: 'Shop Alpha',
        productName: 'Same Name Mouse',
      },
    });

    expect(a.resolved && b.resolved).toBe(true);
    if (!a.resolved || !b.resolved) throw new Error('Expected resolved');
    expect(a.product.id).not.toBe(b.product.id);
    expect(a.product.externalId).toBe('9007199254740993');

    // Re-resolve with null/missing metadata (e.g. error response) must NOT wipe existing metadata.
    const refreshed = await catalogService.resolveSubject({
      input: '9007199254740993',
      metadata: {
        productName: null,
        imageUrl: null,
      },
    });
    expect(refreshed.resolved).toBe(true);
    if (!refreshed.resolved) throw new Error('Expected resolved');
    expect(refreshed.product.name).toBe('Same Name Mouse');
    expect(refreshed.product.imageUrl).toBe('https://cf.shopee.vn/file/a.jpg');
  });

  it('keeps unresolved SKU intent distinct from listing and blocks returning a listing quote as a variant price', async () => {
    const unresolved = await catalogService.resolveSubject({
      input: 'https://shopee.vn/product/38003654/1589295236',
      requestedVariant: 'Đen XL',
    });
    expect(unresolved.resolved).toBe(true);
    if (!unresolved.resolved) throw new Error('Expected resolved');
    expect(unresolved.matchState).toBe('UNRESOLVED');
    expect(unresolved.subject.kind).toBe('LISTING');
    expect(unresolved.requestedVariant).toBe('Đen XL');

    const variantRes = await catalogService.resolveSubject({
      input: 'https://shopee.vn/product/38003654/1589295236',
      variantExternalId: '777888999',
      variantLabel: 'Đen XL',
    });
    expect(variantRes.resolved).toBe(true);
    if (!variantRes.resolved) throw new Error('Expected resolved');
    expect(variantRes.matchState).toBe('MATCHED');
    expect(variantRes.subject.kind).toBe('VARIANT');
    expect(variantRes.subject.scopeKey).toBe('sku/777888999');

    // Guard must refuse assigning a listing-level quote (variantExternalId=null) as a VARIANT price.
    expect(() =>
      catalogService.assertQuoteApplicableToSubject(variantRes.subject, {
        priceVnd: '169000',
        source: 'api',
        lastUpdateRaw: '2026-12-14 15:48:51',
        variantExternalId: null,
        priceKind: 'BASE',
        metadata: {},
      }),
    ).toThrow(/VARIANT_PRICE_UNAVAILABLE|listing-level/i);
  });
});
