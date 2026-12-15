import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareTestDatabase, resolveDbUrls } from './db-target.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [suite, ...extraArgs] = process.argv.slice(2);

if (suite !== 'integration' && suite !== 'e2e') {
  console.error(`Expected suite "integration" or "e2e", got "${suite ?? ''}"`);
  process.exit(1);
}

const { testUrl, devUrl } = resolveDbUrls(rootDir);

try {
  await prepareTestDatabase({ testUrl, devUrl });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const vitestBin = path.join(rootDir, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(
  process.execPath,
  [
    vitestBin,
    'run',
    '--config',
    'apps/backend/vitest.config.ts',
    `apps/backend/tests/${suite}`,
    ...extraArgs,
  ],
  {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: testUrl,
      TEST_DATABASE_URL: testUrl,
      NODE_ENV: 'test',
      PROVIDER_MODE: 'fixture',
    },
  },
);

process.exit(result.status ?? 1);
