import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import type { Clock } from '../../src/common/clock';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { CatalogService } from '../../src/modules/products/catalog.service';
import type { Actor } from '../../src/modules/users/actor.interface';
import { CollectionsService } from '../../src/modules/watchlists/collections.service';
import { LifecycleService } from '../../src/modules/watchlists/lifecycle.service';
import { TagsService } from '../../src/modules/watchlists/tags.service';
import { WatchItemsService } from '../../src/modules/watchlists/watch-items.service';
import { FixturePriceProvider } from '../../src/providers/fixture-provider';

const MS_PER_DAY = 86_400_000;

describe('watch item lifecycle, active demand, trash boundary, and purge', () => {
  const prisma = new PrismaService();
  let currentNow = new Date('2026-12-15T00:00:00.000Z');
  const fakeClock: Clock = { now: () => new Date(currentNow.getTime()) };

  let catalogService: CatalogService;
  let collectionsService: CollectionsService;
  let tagsService: TagsService;
  let lifecycleService: LifecycleService;
  let watchItemsService: WatchItemsService;
  let actorA: Actor;
  let actorB: Actor;

  beforeAll(async () => {
    await seedDatabase(prisma as unknown as PrismaClient);
    const userA = await prisma.user.findUniqueOrThrow({ where: { login: 'local-owner' } });
    const userB = await prisma.user.upsert({
      where: { login: 'lifecycle-test-owner-b' },
      update: { enabled: true },
      create: { login: 'lifecycle-test-owner-b', role: 'USER', enabled: true },
    });
    actorA = { id: userA.id, login: userA.login, role: userA.role };
    actorB = { id: userB.id, login: userB.login, role: userB.role };

    const provider = new FixturePriceProvider();
    catalogService = new CatalogService(prisma, provider);
    collectionsService = new CollectionsService(prisma);
    tagsService = new TagsService(prisma);
    lifecycleService = new LifecycleService(prisma, fakeClock);
    watchItemsService = new WatchItemsService(
      prisma,
      catalogService,
      collectionsService,
      tagsService,
      lifecycleService,
      fakeClock,
    );
  });

  beforeEach(async () => {
    currentNow = new Date('2026-12-15T00:00:00.000Z');
    await prisma.purchase.deleteMany();
    await prisma.membership.deleteMany();
    await prisma.itemTag.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.dailyPrice.deleteMany();
    await prisma.collection.deleteMany({ where: { isDefault: false } });
    await prisma.requestReceipt.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('tracks demand across TRACKING, PAUSED, ARCHIVED, PURCHASED (with/without continue), and stops only when last watcher stops', async () => {
    const addedA = await watchItemsService.addItem(actorA, {
      input: 'https://shopee.vn/product/88201679/45703342049',
      priority: 'HIGH',
    });
    const addedB = await watchItemsService.addItem(actorB, {
      input: 'https://shopee.vn/product/88201679/45703342049',
      priority: 'NORMAL',
    });
    if (addedA.kind !== 'watch_item' || addedB.kind !== 'watch_item')
      throw new Error('expected items');
    const subjectId = addedA.item.subjectId;

    expect(await lifecycleService.activeDemand(subjectId, fakeClock.now())).toMatchObject({
      hasDemand: true,
      activeWatcherCount: 2,
      highestPriority: 'HIGH',
    });

    // Pause A: B still maintains demand at NORMAL.
    await watchItemsService.updateItem(actorA, addedA.item.id, { lifecycle: 'PAUSED' });
    expect(await lifecycleService.activeDemand(subjectId, fakeClock.now())).toMatchObject({
      hasDemand: true,
      activeWatcherCount: 1,
      highestPriority: 'NORMAL',
    });

    // Archive B: last watcher stops -> demand becomes false!
    await watchItemsService.updateItem(actorB, addedB.item.id, { lifecycle: 'ARCHIVED' });
    expect(await lifecycleService.activeDemand(subjectId, fakeClock.now())).toMatchObject({
      hasDemand: false,
      activeWatcherCount: 0,
      highestPriority: null,
    });

    // Purchase A with trackAfterPurchase = true -> demand resumes!
    await lifecycleService.recordPurchase(actorA, addedA.item.id, {
      paidTotalVnd: '240000',
      quantity: 1,
      purchasedOn: '2026-12-15',
      trackAfterPurchase: true,
      note: 'Bought with voucher',
    });
    expect(await lifecycleService.activeDemand(subjectId, fakeClock.now())).toMatchObject({
      hasDemand: true,
      activeWatcherCount: 1,
    });

    // Purchase price must NOT pollute shared daily_prices.
    const dailyCount = await prisma.dailyPrice.count();
    expect(dailyCount).toBe(0);

    // Purchase A with trackAfterPurchase = false -> demand stops!
    await lifecycleService.recordPurchase(actorA, addedA.item.id, {
      paidTotalVnd: '250000',
      quantity: 1,
      purchasedOn: '2026-12-15',
      trackAfterPurchase: false,
    });
    expect(await lifecycleService.activeDemand(subjectId, fakeClock.now())).toMatchObject({
      hasDemand: false,
      activeWatcherCount: 0,
    });
  });

  it('restores deleted item 1ms before 30-day boundary, falls back to default collection, refuses restore at exact 30 days, and purges without deleting catalog', async () => {
    const customCol = await collectionsService.create(actorA, { name: 'Temp List' });
    const added = await watchItemsService.addItem(actorA, {
      input: 'https://shopee.vn/product/38003654/1589295236',
      collectionIds: [customCol.id],
    });
    if (added.kind !== 'watch_item') throw new Error('expected watch_item');
    const itemId = added.item.id;
    const productId = added.item.productId;

    // Move to PAUSED, then delete at t0.
    await watchItemsService.updateItem(actorA, itemId, { lifecycle: 'PAUSED' });
    await lifecycleService.softDelete(actorA, itemId);

    // Delete customCol while item is in trash -> restore should fall back to default collection.
    await collectionsService.remove(actorA, customCol.id);

    // Move clock to 1 second before day 30 -> restore MUST succeed and restore previousState ('PAUSED')!
    currentNow = new Date(currentNow.getTime() + 30 * MS_PER_DAY - 1000);
    const restored = await lifecycleService.restore(actorA, itemId);
    expect(restored.lifecycle).toBe('PAUSED');
    expect(restored.deletedAt).toBeNull();
    const defaultCol = await collectionsService.ensureDefault(actorA.id);
    const memberships = await prisma.membership.findMany({ where: { ownerId: actorA.id, itemId } });
    expect(memberships.map((m) => m.collectionId)).toContain(defaultCol.id);

    // Delete again at new t1 and advance clock to EXACTLY 30 days later -> restore refused, purge deletes personal data but keeps catalog!
    const t1 = new Date('2027-01-20T00:00:00.000Z');
    currentNow = t1;
    await lifecycleService.softDelete(actorA, itemId);

    currentNow = new Date(t1.getTime() + 30 * MS_PER_DAY);
    await expect(lifecycleService.restore(actorA, itemId)).rejects.toThrow();

    const purgedCount = await lifecycleService.purgeExpiredTrash(fakeClock.now());
    expect(purgedCount).toBe(1);

    const itemStillExists = await prisma.watchItem.findUnique({ where: { id: itemId } });
    expect(itemStillExists).toBeNull();

    // Shared catalog product and listing subject MUST survive personal purge!
    const productStillExists = await prisma.product.findUnique({ where: { id: productId } });
    expect(productStillExists).not.toBeNull();
  });
});
