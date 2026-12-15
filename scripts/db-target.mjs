import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function readEnvFileMap(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

export function resolveDbUrls(rootDir = process.cwd()) {
  const envTest = readEnvFileMap(path.join(rootDir, '.env.test'));
  const envDev = readEnvFileMap(path.join(rootDir, '.env'));
  const testUrl = (
    process.env.TEST_DATABASE_URL ||
    envTest.TEST_DATABASE_URL ||
    envDev.TEST_DATABASE_URL ||
    ''
  ).trim();
  const devUrl = (process.env.DATABASE_URL || envDev.DATABASE_URL || '').trim();
  return { testUrl, devUrl };
}

export function normalizeTarget(urlString, label = 'DATABASE_URL') {
  if (!urlString || !urlString.trim()) {
    throw new Error(`Missing ${label}`);
  }
  let parsed;
  try {
    parsed = new URL(urlString.trim());
  } catch {
    throw new Error(`Invalid PostgreSQL URL in ${label}`);
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`Unsupported protocol in ${label}: expected postgresql://`);
  }

  const rawHost = parsed.hostname.toLowerCase();
  if (!LOOPBACK_HOSTS.has(rawHost)) {
    throw new Error(`Refusing non-loopback host in ${label}: ${rawHost}`);
  }

  const host = '127.0.0.1';
  const port = Number(parsed.port || '5432');
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const user = decodeURIComponent(parsed.username || '');

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port in ${label}`);
  }
  if (!database) {
    throw new Error(`Missing database name in ${label}`);
  }
  if (!user) {
    throw new Error(`Missing role/user in ${label}`);
  }

  return { host, port, database, user, key: `${host}:${port}/${database}` };
}

export function assertSafeTestTarget({
  testUrl,
  devUrl = '',
  allowedDb = 'shopee_test',
  allowedUser = 'shopee_test',
  allowedPort = 5433,
}) {
  const testTarget = normalizeTarget(testUrl, 'TEST_DATABASE_URL');

  if (devUrl && devUrl.trim()) {
    const devTarget = normalizeTarget(devUrl, 'DATABASE_URL');
    if (testTarget.key === devTarget.key) {
      throw new Error(
        `Refusing test operation: TEST_DATABASE_URL matches development database target (${testTarget.key})`,
      );
    }
  }

  if (testTarget.port !== allowedPort) {
    throw new Error(
      `Refusing test operation: expected port ${allowedPort}, got ${testTarget.port}`,
    );
  }
  if (testTarget.database !== allowedDb) {
    throw new Error(
      `Refusing test operation: expected database "${allowedDb}", got "${testTarget.database}"`,
    );
  }
  if (testTarget.user !== allowedUser) {
    throw new Error(
      `Refusing test operation: expected role "${allowedUser}", got "${testTarget.user}"`,
    );
  }

  return testTarget;
}

export async function verifyLiveTestConnection(testUrl) {
  const client = new pg.Client({ connectionString: testUrl });
  await client.connect();
  try {
    const result = await client.query(
      'SELECT current_database() AS database, current_user AS "user"',
    );
    const row = result.rows[0];
    return { database: String(row?.database ?? ''), user: String(row?.user ?? '') };
  } finally {
    await client.end();
  }
}

export async function prepareTestDatabase({
  testUrl,
  devUrl = '',
  allowedDb = 'shopee_test',
  allowedUser = 'shopee_test',
  allowedPort = 5433,
  verifyConnection = verifyLiveTestConnection,
  runMigrate,
}) {
  const target = assertSafeTestTarget({
    testUrl,
    devUrl,
    allowedDb,
    allowedUser,
    allowedPort,
  });

  const live = await verifyConnection(testUrl);
  if (live.database !== allowedDb) {
    throw new Error(
      `Refusing test operation: live current_database()="${live.database}" does not match "${allowedDb}"`,
    );
  }
  if (live.user !== allowedUser) {
    throw new Error(
      `Refusing test operation: live current_user="${live.user}" does not match "${allowedUser}"`,
    );
  }

  if (runMigrate) {
    await runMigrate(testUrl);
  }

  return target;
}
