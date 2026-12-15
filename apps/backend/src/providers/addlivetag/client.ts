import { redactString } from '../../common/redact';
import { ProviderError } from '../price-provider';
import { isValidatedShortUrl, normalizeItemId } from './input';

const ADDLIVETAG_ORIGIN = 'https://data.addlivetag.com';
const ROUTES = {
  resolve: '/product-data/product-data.php',
  batch: '/product-data/product-data-batch.php',
  history: '/price-tracking/history.php',
} as const;

export interface AddLiveTagClientOptions {
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}

export interface AddLiveTagHttpResult {
  httpStatus: number;
  receivedAt: string;
  body: unknown;
}

export function parseRetryAfterHeader(header: string | null, nowMs: number): number {
  if (!header) {
    return 60;
  }
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (Number.isSafeInteger(parsed)) {
      return Math.max(0, parsed);
    }
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - nowMs) / 1000));
  }
  return 60;
}

export class AddLiveTagClient {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(options: AddLiveTagClientOptions) {
    if (typeof options.apiKey !== 'string' || !/^[!-~]+$/.test(options.apiKey)) {
      throw new ProviderError('AUTH_REJECTED', 'Missing or invalid ADDLIVETAG_API_KEY.', {
        receivedAt: new Date((options.now ?? Date.now)()).toISOString(),
      });
    }
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.now = options.now ?? Date.now;
  }

  async resolveShortUrl(shortUrl: string): Promise<AddLiveTagHttpResult> {
    if (!isValidatedShortUrl(shortUrl)) {
      throw new ProviderError('INVALID_SHORT_URL', 'Short URL failed host/path validation.', {
        receivedAt: new Date(this.now()).toISOString(),
      });
    }
    const parsed = new URL(shortUrl);
    const sanitized = `${parsed.origin}${parsed.pathname.replace(/\/$/, '')}`;
    return this.request('resolve', { url: sanitized });
  }

  async getBatch(
    ids: readonly string[],
    opts: { refresh: boolean; maxApi: number },
  ): Promise<AddLiveTagHttpResult> {
    if (ids.length === 0 || ids.some((id) => normalizeItemId(id) !== id)) {
      throw new ProviderError('INVALID_ARGUMENT', 'Batch item IDs must be valid numeric strings.', {
        receivedAt: new Date(this.now()).toISOString(),
      });
    }
    const maxApi = Math.max(0, Math.floor(opts.maxApi));
    const params: Record<string, string> = {
      item_ids: ids.join(','),
      max_api: String(maxApi),
    };
    if (opts.refresh) {
      params.clear_cache = '1';
    }
    return this.request('batch', params);
  }

  async getHistory(ids: readonly string[], opts: { days: number }): Promise<AddLiveTagHttpResult> {
    if (ids.length === 0 || ids.some((id) => normalizeItemId(id) !== id)) {
      throw new ProviderError(
        'INVALID_ARGUMENT',
        'History item IDs must be valid numeric strings.',
        {
          receivedAt: new Date(this.now()).toISOString(),
        },
      );
    }
    if (!Number.isInteger(opts.days) || opts.days < 1 || opts.days > 730) {
      throw new ProviderError('INVALID_ARGUMENT', 'History days must be an integer in 1..730.', {
        receivedAt: new Date(this.now()).toISOString(),
      });
    }
    return this.request('history', {
      item_ids: ids.join(','),
      type: 'price',
      days: String(opts.days),
    });
  }

  private async request(
    endpoint: keyof typeof ROUTES,
    parameters: Record<string, string>,
  ): Promise<AddLiveTagHttpResult> {
    const url = new URL(ROUTES[endpoint], ADDLIVETAG_ORIGIN);
    url.search = new URLSearchParams(parameters).toString();

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: 'GET',
          headers: { 'X-API-Key': this.apiKey },
          redirect: 'error',
          signal: controller.signal,
        });
      } catch (error) {
        const receivedAt = new Date(this.now()).toISOString();
        if (timedOut || controller.signal.aborted) {
          throw new ProviderError('TIMEOUT', 'AddLiveTag request timed out.', { receivedAt });
        }
        const safeMessage = redactString(
          error instanceof Error ? error.message : 'Network request failed.',
          [this.apiKey],
        );
        throw new ProviderError('NETWORK_ERROR', `AddLiveTag network error: ${safeMessage}`, {
          receivedAt,
        });
      }

      const httpStatus = response.status;
      const nowMs = this.now();
      const receivedAt = new Date(nowMs).toISOString();

      if (httpStatus === 401 || httpStatus === 403) {
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderError('AUTH_REJECTED', 'AddLiveTag rejected the configured API key.', {
          receivedAt,
          httpStatus,
        });
      }

      if (httpStatus === 429) {
        const retryAfterSeconds = parseRetryAfterHeader(response.headers.get('Retry-After'), nowMs);
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderError('RATE_LIMITED', 'AddLiveTag rate limit reached.', {
          receivedAt,
          httpStatus,
          retryAfterSeconds,
        });
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderError('HTTP_ERROR', `AddLiveTag returned HTTP ${httpStatus}.`, {
          receivedAt,
          httpStatus,
        });
      }

      try {
        const body: unknown = await response.json();
        return {
          httpStatus,
          receivedAt: new Date(this.now()).toISOString(),
          body,
        };
      } catch {
        const bodyReceivedAt = new Date(this.now()).toISOString();
        if (timedOut || controller.signal.aborted) {
          throw new ProviderError('TIMEOUT', 'AddLiveTag timed out while reading response body.', {
            receivedAt: bodyReceivedAt,
            httpStatus,
          });
        }
        throw new ProviderError('INVALID_JSON', 'AddLiveTag returned invalid JSON.', {
          receivedAt: bodyReceivedAt,
          httpStatus,
        });
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
