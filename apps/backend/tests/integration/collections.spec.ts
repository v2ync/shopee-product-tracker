import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { systemClock } from '../../src/common/clock';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { CatalogService } from '../../src/modules/products/catalog.service';
import type { Actor } from '../../src/modules/users/actor.interface';
import { CollectionsService } from '../../src/modules/watchlists/collections.service';
import { LifecycleService } from '../../src/modules/watchlists/lifecycle.service';
import { TagsService } from '../../src/modules/watchlists/tags.service';
import { WatchItemsService } from '../../src/modules/watchlists/watch-items.service';
import { FixturePriceProvider } from '../../src/providers/fixture-provider';

describe('collections, memberships, tags, and cross-owner isolation', () => {
  const prisma = new PrismaService();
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
      where: { login: 'collections-test-owner-b' },
      update: { enabled: true },
      create: { login: 'collections-test-owner-b', role: 'USER', enabled: true },
    });
    actorA = { id: userA.id, login: userA.login, role: userA.role };
    actorB = { id: userB.id, login: userB.login, role: userB.role };

    const provider = new FixturePriceProvider();
    catalogService = new CatalogService(prisma, provider);
    collectionsService = new CollectionsService(prisma);
    tagsService = new TagsService(prisma);
    lifecycleService = new LifecycleService(prisma, systemClock);
    watchItemsService = new WatchItemsService(
      prisma,
      catalogService,
      collectionsService,
      tagsService,
      lifecycleService,
      systemClock,
    );
  });

  beforeEach(async () => {
    await prisma.membership.deleteMany();
    await prisma.itemTag.deleteMany();
    await prisma.purchase.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.collection.deleteMany({ where: { isDefault: false } });
    await prisma.tag.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('attaches one watch item to two collections, detaches one without deleting the item, and keeps mute/pin independent of demand', async () => {
    const col1 = await collectionsService.create(actorA, { name: 'Tech Wishlist' });
    const col2 = await collectionsService.create(actorA, { name: 'Sale Hunting' });

    const created = await watchItemsService.addItem(actorA, {
      input: 'https://shopee.vn/product/88201679/45703342049',
      collectionIds: [col1.id, col2.id],
      priority: 'NORMAL',
    });
    expect(created.kind).toBe('watch_item');
    if (created.kind !== 'watch_item') throw new Error('expected watch_item');

    // Pin and mute must not alter priority or active demand.
    const updated = await watchItemsService.updateItem(actorA, created.item.id, {
      isPinned: true,
      isFavorite: true,
      muted: true,
    });
    expect(updated.priority).toBe('NORMAL');
    expect(updated.isPinned).toBe(true);
    expect(updated.muted).toBe(true);

    const demand = await lifecycleService.activeDemand(created.item.subjectId);
    expect(demand.hasDemand).toBe(true);
    expect(demand.highestPriority).toBe('NORMAL');

    // Detaching from col1 keeps item alive and still in col2.
    await collectionsService.detachItem(actorA, col1.id, created.item.id);
    const afterDetach = await watchItemsService.getItem(actorA, created.item.id);
    expect(afterDetach.collectionIds).toEqual([col2.id]);

    // Deleting default collection must be refused.
    const defaultCol = await collectionsService.ensureDefault(actorA.id);
    await expect(collectionsService.remove(actorA, defaultCol.id)).rejects.toThrow();

    // Cross-owner attach/detach must fail with 404.
    const colB = await collectionsService.create(actorB, { name: 'B List' });
    await expect(collectionsService.attachItem(actorB, colB.id, created.item.id)).rejects.toThrow();
    await expect(collectionsService.attachItem(actorA, colB.id, created.item.id)).rejects.toThrow();
  });
});
