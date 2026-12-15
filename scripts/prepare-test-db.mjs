import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareTestDatabase, resolveDbUrls } from './db-target.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { testUrl, devUrl } = resolveDbUrls(rootDir);

function runPrismaMigrateDeploy(targetUrl) {
  const schemaPath = path.join(rootDir, 'apps', 'backend', 'prisma', 'schema.prisma');
  const prismaBin = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
  const result = spawnSync(
    process.execPath,
    [prismaBin, 'migrate', 'deploy', '--schema', schemaPath],
    {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        DATABASE_URL: targetUrl,
        NODE_ENV: 'test',
        PROVIDER_MODE: 'fixture',
      },
    },
  );
  if (result.status !== 0) {
    throw new Error(`prisma migrate deploy failed with exit code ${result.status ?? 1}`);
  }
}

try {
  const target = await prepareTestDatabase({
    testUrl,
    devUrl,
    runMigrate: runPrismaMigrateDeploy,
  });
  console.log(`Test database ready: ${target.key} (role=${target.user})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
