import fs from 'node:fs';
import path from 'node:path';

export type NodeEnv = 'development' | 'test' | 'production';
export type ProviderMode = 'fixture' | 'live';

export interface AppEnv {
  nodeEnv: NodeEnv;
  host: string;
  port: number;
  providerMode: ProviderMode;
  addLiveTagApiKey?: string;
  appTimezone: string;
  backupDirectory: string;
  databaseUrl?: string;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const VALID_NODE_ENVS = new Set<NodeEnv>(['development', 'test', 'production']);
const VALID_PROVIDER_MODES = new Set<ProviderMode>(['fixture', 'live']);

export function loadRootEnv(filename = '.env'): void {
  const candidates = [
    path.resolve(process.cwd(), filename),
    path.resolve(__dirname, '../../../..', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

export function parseEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  const nodeEnvRaw = (raw.NODE_ENV ?? 'development').trim() as NodeEnv;
  if (!VALID_NODE_ENVS.has(nodeEnvRaw)) {
    throw new Error(`Invalid NODE_ENV: expected development, test, or production`);
  }

  const host = (raw.HOST ?? '127.0.0.1').trim();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error(
      `Invalid HOST: local Owner mode requires a loopback host (127.0.0.1, localhost, or ::1)`,
    );
  }

  const portRaw = (raw.PORT ?? '3000').trim();
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: expected an integer between 1 and 65535`);
  }

  const providerModeRaw = (raw.PROVIDER_MODE ?? 'fixture').trim() as ProviderMode;
  if (!VALID_PROVIDER_MODES.has(providerModeRaw)) {
    throw new Error(`Invalid PROVIDER_MODE: expected fixture or live`);
  }

  const apiKey = raw.ADDLIVETAG_API_KEY?.trim() || undefined;
  if (providerModeRaw === 'live' && !apiKey) {
    throw new Error(`Missing ADDLIVETAG_API_KEY: required when PROVIDER_MODE=live`);
  }

  return {
    nodeEnv: nodeEnvRaw,
    host,
    port,
    providerMode: providerModeRaw,
    addLiveTagApiKey: apiKey,
    appTimezone: (raw.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh').trim(),
    backupDirectory: (raw.BACKUP_DIRECTORY ?? './backups').trim(),
    databaseUrl: raw.DATABASE_URL?.trim() || undefined,
  };
}
