import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const testsOnly = process.argv.includes('--tests-only');
const steps = testsOnly
  ? [
      ['run', 'test:unit'],
      ['run', 'test:integration'],
      ['run', 'test:e2e'],
    ]
  : [
      ['run', 'format:check'],
      ['run', 'typecheck'],
      ['run', 'lint'],
      ['run', 'build'],
      ['run', 'test:unit'],
      ['run', 'test:integration'],
      ['run', 'test:e2e'],
    ];

for (const args of steps) {
  console.log(`\n==> npm ${args.join(' ')}`);
  const res = spawnSync(npmCmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}
