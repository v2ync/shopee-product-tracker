import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_OWNER_LOGIN, ADDLIVETAG_SOURCE_CODE, seedDatabase } from '../../prisma/seed';

describe('database seed idempotency', () => {
  const prisma = new PrismaClient();

  beforeAll(async () => {
    const identity = await prisma.$queryRaw<Array<{ db: string; usr: string }>>`
      SELECT current_database() AS db, current_user AS usr
    `;
    expect(identity[0]).toEqual({ db: 'shopee_test', usr: 'shopee_test' });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('seeds one owner twice', async () => {
    const first = await seedDatabase(prisma);
    const second = await seedDatabase(prisma);

    expect(first.owner.id).toBe(second.owner.id);
    expect(first.owner.login).toBe(LOCAL_OWNER_LOGIN);
    expect(first.owner.role).toBe('OWNER');
    expect(first.owner.enabled).toBe(true);

    expect(first.dataSource.id).toBe(second.dataSource.id);
    expect(first.dataSource.code).toBe(ADDLIVETAG_SOURCE_CODE);
    expect(first.dataSource.enabled).toBe(true);

    expect(first.defaultCollection.id).toBe(second.defaultCollection.id);
    expect(first.defaultCollection.isDefault).toBe(true);

    const ownerCount = await prisma.user.count({ where: { login: LOCAL_OWNER_LOGIN } });
    const sourceCount = await prisma.dataSource.count({ where: { code: ADDLIVETAG_SOURCE_CODE } });
    const defaultCollectionCount = await prisma.collection.count({
      where: { ownerId: first.owner.id, isDefault: true },
    });
    expect(ownerCount).toBe(1);
    expect(sourceCount).toBe(1);
    expect(defaultCollectionCount).toBe(1);
  });
});
