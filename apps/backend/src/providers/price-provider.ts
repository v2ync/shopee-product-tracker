export type PriceSource = 'api' | 'db' | 'fallback' | 'unknown';

export type ProviderItemStatus =
  | 'success'
  | 'stale'
  | 'skipped'
  | 'not_found'
  | 'gone'
  | 'no_data'
  | 'missing'
  | 'invalid'
  | 'error'
  | 'unknown';

export type PriceKind = 'BASE' | 'FLASH' | 'UNKNOWN';

export interface ProviderResult<T> {
  itemId: string;
  status: ProviderItemStatus;
  reason: string | null;
  receivedAt: string;
  data: T | null;
}

export interface ProviderBatch<T> {
  items: ProviderResult<T>[];
  limits: Record<string, number | boolean>;
  truncated: boolean;
  httpStatus?: number | null;
  sanitizedBody?: Record<string, unknown> | null;
}

export interface Quote {
  priceVnd: string | null;
  originalPriceVnd?: string | null;
  source: PriceSource;
  lastUpdateRaw: string | null;
  variantExternalId: string | null;
  priceKind: PriceKind;
  currencyInferred?: boolean;
  metadata: Record<string, string | number | boolean | null>;
}

export interface DailyPoint {
  date: string;
  priceVnd: string;
  currency: 'VND';
  recordedTimeRaw: string | null;
  originalPriceVnd?: string | null;
  suspect?: boolean;
}

export interface GetPricesOptions {
  refresh: boolean;
  maxApi: number;
  expectedShopIds?: Record<string, string>;
}

export interface GetHistoryOptions {
  days: number;
}

export interface PriceProvider {
  readonly code: string;
  resolveShortUrl(url: string): Promise<string>;
  getPrices(ids: string[], opts: GetPricesOptions): Promise<ProviderBatch<Quote>>;
  getHistory(ids: string[], opts: GetHistoryOptions): Promise<ProviderBatch<DailyPoint[]>>;
}

export const PRICE_PROVIDER = Symbol('PRICE_PROVIDER');

export type ProviderErrorCode =
  | 'AUTH_REJECTED'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_JSON'
  | 'INVALID_RESPONSE'
  | 'UNRESOLVED_SHORT_URL'
  | 'INVALID_SHORT_URL'
  | 'INVALID_ARGUMENT';

export interface ProviderErrorOptions {
  receivedAt: string;
  httpStatus?: number | null;
  retryAfterSeconds?: number | null;
  limits?: Record<string, number | boolean>;
}

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly receivedAt: string;
  readonly httpStatus: number | null;
  readonly retryAfterSeconds: number | null;
  readonly limits: Record<string, number | boolean>;

  constructor(code: ProviderErrorCode, message: string, options: ProviderErrorOptions) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.receivedAt = options.receivedAt;
    this.httpStatus = options.httpStatus ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.limits = options.limits ?? {};
  }
}
