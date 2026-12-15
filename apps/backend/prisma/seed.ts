import { PrismaClient } from '@prisma/client';

export const LOCAL_OWNER_LOGIN = 'local-owner';
export const ADDLIVETAG_SOURCE_CODE = 'ADDLIVETAG';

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

  return { owner, dataSource };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedDatabase(prisma)
    .then(({ owner, dataSource }) => {
      console.log(
        `Seeded owner=${owner.login} (${owner.id}) and dataSource=${dataSource.code} (${dataSource.id})`,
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
