import { Prisma, PrismaClient } from '@prisma/client';

export const LOCAL_OWNER_LOGIN = 'local-owner';
export const ADDLIVETAG_SOURCE_CODE = 'ADDLIVETAG';
export const DEFAULT_COLLECTION_NAME = 'Watchlist mặc định';

export function normalizeLabel(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function ensureDefaultCollection(
  prisma: PrismaClient | Prisma.TransactionClient,
  ownerId: string,
) {
  const existing = await prisma.collection.findFirst({
    where: { ownerId, isDefault: true },
  });
  if (existing) {
    return existing;
  }

  try {
    return await prisma.collection.create({
      data: {
        ownerId,
        name: DEFAULT_COLLECTION_NAME,
        normalizedName: normalizeLabel(DEFAULT_COLLECTION_NAME),
        isDefault: true,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return prisma.collection.findFirstOrThrow({ where: { ownerId, isDefault: true } });
    }
    throw error;
  }
}

export async function seedDatabase(prisma: PrismaClient) {
  const owner = await prisma.user.upsert({
    where: { login: LOCAL_OWNER_LOGIN },
    update: {},
    create: {
      login: LOCAL_OWNER_LOGIN,
      role: 'OWNER',
      enabled: true,
    },
  });

  const dataSource = await prisma.dataSource.upsert({
    where: { code: ADDLIVETAG_SOURCE_CODE },
    update: {},
    create: {
      code: ADDLIVETAG_SOURCE_CODE,
      enabled: true,
      capabilities: {
        batch: true,
        history: true,
        variantPricing: false,
      },
    },
  });

  // Seed default collection idempotently for all existing users.
  const allUsers = await prisma.user.findMany({ select: { id: true } });
  let defaultCollection = await ensureDefaultCollection(prisma, owner.id);
  for (const user of allUsers) {
    if (user.id !== owner.id) {
      await ensureDefaultCollection(prisma, user.id);
    }
  }
  defaultCollection = await ensureDefaultCollection(prisma, owner.id);

  return { owner, dataSource, defaultCollection };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedDatabase(prisma)
    .then(({ owner, dataSource, defaultCollection }) => {
      console.log(
        `Seeded owner=${owner.login} (${owner.id}), dataSource=${dataSource.code} (${dataSource.id}), defaultCollection=${defaultCollection.id}`,
      );
    })
    .catch((error: unknown) => {
      console.error('Seed failed:', error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
