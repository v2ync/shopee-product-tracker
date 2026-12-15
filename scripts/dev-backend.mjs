import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(rootDir, 'apps', 'backend');
const tscBin = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');

// Initial compile with tsc preserves NestJS emitDecoratorMetadata (which esbuild/tsx strips).
const initialBuild = spawnSync(process.execPath, [tscBin, '-p', 'tsconfig.build.json'], {
  cwd: backendDir,
  stdio: 'inherit',
});
if (initialBuild.status !== 0) {
  process.exit(initialBuild.status ?? 1);
}

const tscWatch = spawn(
  process.execPath,
  [tscBin, '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'],
  { cwd: backendDir, stdio: 'inherit' },
);
const server = spawn(process.execPath, ['--watch', 'dist/main.js'], {
  cwd: backendDir,
  stdio: 'inherit',
});

function shutdown() {
  tscWatch.kill();
  server.kill();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => {
  tscWatch.kill();
  process.exit(code ?? 0);
});
