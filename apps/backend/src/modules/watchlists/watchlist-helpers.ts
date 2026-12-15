import { Prisma, type PrismaClient } from '@prisma/client';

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
