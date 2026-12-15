import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTarget, resolveDbUrls } from './db-target.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [action] = process.argv.slice(2);

if (action !== 'migrate' && action !== 'seed') {
  console.error(`Expected action "migrate" or "seed", got "${action ?? ''}"`);
  process.exit(1);
}

const { devUrl, testUrl } = resolveDbUrls(rootDir);

try {
  const devTarget = normalizeTarget(devUrl, 'DATABASE_URL');
  if (testUrl) {
    const testTarget = normalizeTarget(testUrl, 'TEST_DATABASE_URL');
    if (devTarget.key === testTarget.key) {
      throw new Error(
        `Refusing dev operation: DATABASE_URL matches TEST_DATABASE_URL (${devTarget.key})`,
      );
    }
  }
  if (devTarget.database === 'shopee_test' || devTarget.port === 5433) {
    throw new Error(`Refusing dev operation against test database target (${devTarget.key})`);
  }
  console.log(`Target development database: ${devTarget.key} (role=${devTarget.user})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const schemaPath = path.join(rootDir, 'apps', 'backend', 'prisma', 'schema.prisma');
const prismaBin = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');
const tsxBin = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');

const args =
  action === 'migrate'
    ? [prismaBin, 'migrate', 'deploy', '--schema', schemaPath]
    : [tsxBin, path.join(rootDir, 'apps', 'backend', 'prisma', 'seed.ts')];

const result = spawnSync(process.execPath, args, {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: devUrl,
  },
});

process.exit(result.status ?? 1);
