declare module '*db-target.mjs' {
  export interface NormalizedDbTarget {
    host: string;
    port: number;
    database: string;
    user: string;
    key: string;
  }

  export interface LiveIdentity {
    database: string;
    user: string;
  }

  export interface PrepareTestDbOptions {
    testUrl: string;
    devUrl?: string;
    allowedDb?: string;
    allowedUser?: string;
    allowedPort?: number;
    verifyConnection?: (url: string) => Promise<LiveIdentity>;
    runMigrate?: (url: string) => Promise<void> | void;
  }

  export function readEnvFileMap(filePath: string): Record<string, string>;
  export function resolveDbUrls(rootDir?: string): { testUrl: string; devUrl: string };
  export function normalizeTarget(urlString: string, label?: string): NormalizedDbTarget;
  export function assertSafeTestTarget(
    options: Omit<PrepareTestDbOptions, 'verifyConnection' | 'runMigrate'>,
  ): NormalizedDbTarget;
  export function verifyLiveTestConnection(testUrl: string): Promise<LiveIdentity>;
  export function prepareTestDatabase(options: PrepareTestDbOptions): Promise<NormalizedDbTarget>;
}
