import {
  type DailyPoint,
  type PriceSource,
  type ProviderBatch,
  ProviderError,
  type ProviderItemStatus,
  type ProviderResult,
  type Quote,
} from '../price-provider';
import { normalizeItemId } from './input';

const ALLOWED_LIMIT_FIELDS = [
  'maxItems',
  'maxApiPerRequest',
  'apiFetched',
  'apiRemaining',
  'dbRemaining',
  'sourceRateLimited',
  'sourceCooldownSeconds',
  'maxDays',
  'maxPoints',
  'pointsReturned',
  'truncated',
  'remaining',
  'limit',
  'retryAfter',
] as const;

const KNOWN_STATUSES = new Set<ProviderItemStatus>([
  'success',
  'stale',
  'skipped',
  'not_found',
  'gone',
  'no_data',
  'missing',
  'invalid',
  'error',
  'unknown',
]);

const KNOWN_SOURCES = new Set<PriceSource>(['api', 'db', 'fallback', 'unknown']);
const SAFE_TOKEN_PATTERN = /^[a-z][a-z0-9_-]{0,79}$/i;
const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeToken(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SAFE_TOKEN_PATTERN.test(trimmed) ? trimmed : null;
}

function normalizeStatus(value: unknown): ProviderItemStatus {
  const token = safeToken(value)?.toLowerCase();
  if (token && KNOWN_STATUSES.has(token as ProviderItemStatus)) {
    return token as ProviderItemStatus;
  }
  return 'unknown';
}

function normalizeSource(value: unknown): PriceSource {
  const token = safeToken(value)?.toLowerCase();
  if (token && KNOWN_SOURCES.has(token as PriceSource)) {
    return token as PriceSource;
  }
  return 'unknown';
}

function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return TIMESTAMP_PATTERN.test(trimmed) ? trimmed : null;
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function parsePositiveVnd(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) {
      return null;
    }
    return String(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = /^([1-9]\d*)(?:\.0+)?$/.exec(trimmed);
    return match && match[1] ? match[1] : null;
  }
  return null;
}

export function extractLimits(rawLimits: unknown): Record<string, number | boolean> {
  if (!isRecord(rawLimits)) {
    return {};
  }
  const result: Record<string, number | boolean> = {};
  for (const field of ALLOWED_LIMIT_FIELDS) {
    const value = rawLimits[field];
    if (typeof value === 'boolean') {
      result[field] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      result[field] = value;
    }
  }
  return result;
}

function extractAllowlistedMetadata(
  info: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  const metadata: Record<string, string | number | boolean | null> = {};

  const shopId = normalizeItemId(info.shopId);
  if (shopId) metadata.shopId = shopId;

  if (typeof info.shopName === 'string' && info.shopName.trim()) {
    metadata.shopName = info.shopName.trim().slice(0, 255);
  }
  if (typeof info.productName === 'string' && info.productName.trim()) {
    metadata.productName = info.productName.trim().slice(0, 500);
  }
  if (typeof info.category === 'string' && info.category.trim()) {
    metadata.category = info.category.trim().slice(0, 255);
  }
  if (typeof info.imageUrl === 'string' && /^https:\/\//i.test(info.imageUrl.trim())) {
    metadata.imageUrl = info.imageUrl.trim().slice(0, 1000);
  }
  if (
    typeof info.productLink === 'string' &&
    /^https:\/\/(www\.)?shopee\.vn\//i.test(info.productLink.trim())
  ) {
    metadata.productLink = info.productLink.trim().slice(0, 1000);
  }
  if (
    typeof info.rating === 'number' &&
    Number.isFinite(info.rating) &&
    info.rating >= 0 &&
    info.rating <= 5
  ) {
    metadata.rating = info.rating;
  }
  if (typeof info.sales === 'number' && Number.isInteger(info.sales) && info.sales >= 0) {
    metadata.sales = info.sales;
  }
  if (typeof info.inStock === 'boolean') {
    metadata.inStock = info.inStock;
  }
  if (typeof info.flashSale === 'boolean') {
    metadata.flashSale = info.flashSale;
  }

  return metadata;
}

export function mapResolveResponse(body: unknown, receivedAt: string): string {
  if (!isRecord(body)) {
    throw new ProviderError('INVALID_RESPONSE', 'Resolve response must be a JSON object.', {
      receivedAt,
    });
  }
  const status = safeToken(body.status)?.toLowerCase();
  const info = isRecord(body.productInfo) ? body.productInfo : null;
  const resolvedId = info ? normalizeItemId(info.itemId) : null;
  if (status !== 'success' || !resolvedId) {
    throw new ProviderError('UNRESOLVED_SHORT_URL', 'AddLiveTag could not resolve short URL.', {
      receivedAt,
      limits: extractLimits(body.limits),
    });
  }
  return resolvedId;
}

export interface MapBatchOptions {
  receivedAt: string;
  httpStatus?: number | null;
  expectedShopIds?: Record<string, string>;
}

export function mapBatchResponse(
  body: unknown,
  requestedIds: readonly string[],
  options: MapBatchOptions,
): ProviderBatch<Quote> {
  const { receivedAt, httpStatus = null, expectedShopIds } = options;

  if (!isRecord(body)) {
    throw new ProviderError('INVALID_RESPONSE', 'Batch response must be a JSON object.', {
      receivedAt,
      httpStatus,
    });
  }

  const limits = extractLimits(body.limits);
  const envelopeStatus = safeToken(body.status)?.toLowerCase();
  if (envelopeStatus !== 'success' || !Array.isArray(body.products)) {
    throw new ProviderError('INVALID_RESPONSE', 'Batch response envelope is invalid.', {
      receivedAt,
      httpStatus,
      limits,
    });
  }

  const requestedSet = new Set(requestedIds);
  const byId = new Map<string, Record<string, unknown> | 'duplicate'>();

  for (const rawRow of body.products) {
    if (!isRecord(rawRow)) continue;
    const outerId = normalizeItemId(rawRow.itemId);
    const info = isRecord(rawRow.productInfo) ? rawRow.productInfo : null;
    const innerId = info ? normalizeItemId(info.itemId) : null;
    const keyId = outerId ?? innerId;
    if (!keyId || !requestedSet.has(keyId)) continue;

    if (byId.has(keyId)) {
      byId.set(keyId, 'duplicate');
    } else {
      byId.set(keyId, rawRow);
    }
  }

  const items: ProviderResult<Quote>[] = [];

  for (const id of requestedIds) {
    const entry = byId.get(id);
    if (!entry) {
      items.push({
        itemId: id,
        status: 'missing',
        reason: 'item_not_returned',
        receivedAt,
        data: null,
      });
      continue;
    }

    if (entry === 'duplicate') {
      items.push({
        itemId: id,
        status: 'invalid',
        reason: 'duplicate_item',
        receivedAt,
        data: null,
      });
      continue;
    }

    const outerId = normalizeItemId(entry.itemId);
    const info = isRecord(entry.productInfo) ? entry.productInfo : null;
    const innerId = info ? normalizeItemId(info.itemId) : null;

    if (outerId && innerId && outerId !== innerId) {
      items.push({
        itemId: id,
        status: 'invalid',
        reason: 'item_id_mismatch',
        receivedAt,
        data: null,
      });
      continue;
    }

    const rowStatus = normalizeStatus(entry.status);
    const rowReason = safeToken(entry.reason);
    const source = normalizeSource(entry.dataSource ?? info?.dataSource);
    const lastUpdateRaw = normalizeTimestamp(entry.lastUpdate ?? info?.lastUpdate);

    if (info && expectedShopIds?.[id]) {
      const returnedShopId = normalizeItemId(info.shopId);
      if (returnedShopId && returnedShopId !== expectedShopIds[id]) {
        items.push({
          itemId: id,
          status: 'invalid',
          reason: 'shop_id_mismatch',
          receivedAt,
          data: null,
        });
        continue;
      }
    }

    if (rowStatus !== 'success') {
      const stalePrice = info ? parsePositiveVnd(info.price) : null;
      const staleMetadata = info ? extractAllowlistedMetadata(info) : {};
      items.push({
        itemId: id,
        status: rowStatus,
        reason: rowReason,
        receivedAt,
        data:
          info && stalePrice
            ? {
                priceVnd: stalePrice,
                originalPriceVnd: parsePositiveVnd(info.originalPrice ?? info.priceBeforeDiscount),
                source,
                lastUpdateRaw,
                variantExternalId: null,
                priceKind: 'BASE',
                metadata: staleMetadata,
              }
            : null,
      });
      continue;
    }

    if (!info) {
      items.push({
        itemId: id,
        status: 'invalid',
        reason: 'missing_product_info',
        receivedAt,
        data: null,
      });
      continue;
    }

    const rawCurrency = info.currency;
    let currencyInferred = false;
    if (rawCurrency === undefined || rawCurrency === null || rawCurrency === '') {
      currencyInferred = true;
    } else if (typeof rawCurrency !== 'string' || rawCurrency.trim().toUpperCase() !== 'VND') {
      items.push({
        itemId: id,
        status: 'invalid',
        reason: 'unsupported_currency',
        receivedAt,
        data: null,
      });
      continue;
    }

    const priceVnd = parsePositiveVnd(info.price);
    if (!priceVnd) {
      items.push({
        itemId: id,
        status: 'invalid',
        reason: 'invalid_price',
        receivedAt,
        data: null,
      });
      continue;
    }

    const originalPriceVnd = parsePositiveVnd(info.originalPrice ?? info.priceBeforeDiscount);
    const variantExternalId = normalizeItemId(info.variantId ?? info.modelId);
    const metadata = extractAllowlistedMetadata(info);

    items.push({
      itemId: id,
      status: 'success',
      reason: rowReason,
      receivedAt,
      data: {
        priceVnd,
        originalPriceVnd,
        source,
        lastUpdateRaw,
        variantExternalId,
        // Flash flag alone is not enough to change the BASE series.
        priceKind: 'BASE',
        currencyInferred,
        metadata,
      },
    });
  }

  return {
    items,
    limits,
    truncated: limits.truncated === true,
    httpStatus,
    sanitizedBody: {
      status: envelopeStatus,
      limits,
      items: items.map((item) => ({
        itemId: item.itemId,
        status: item.status,
        reason: item.reason,
        source: item.data?.source ?? null,
        priceVnd: item.data?.priceVnd ?? null,
        lastUpdateRaw: item.data?.lastUpdateRaw ?? null,
      })),
    },
  };
}

export function mapHistoryResponse(
  body: unknown,
  requestedIds: readonly string[],
  options: { receivedAt: string; httpStatus?: number | null },
): ProviderBatch<DailyPoint[]> {
  const { receivedAt, httpStatus = null } = options;

  if (!isRecord(body)) {
    throw new ProviderError('INVALID_RESPONSE', 'History response must be a JSON object.', {
      receivedAt,
      httpStatus,
    });
  }

  const limits = extractLimits(body.limits);
  const envelopeStatus = safeToken(body.status)?.toLowerCase();
  if (envelopeStatus !== 'success' || !Array.isArray(body.items)) {
    throw new ProviderError('INVALID_RESPONSE', 'History response envelope is invalid.', {
      receivedAt,
      httpStatus,
      limits,
    });
  }

  const requestedSet = new Set(requestedIds);
  const byId = new Map<string, Record<string, unknown> | 'duplicate'>();

  for (const rawRow of body.items) {
    if (!isRecord(rawRow)) continue;
    const keyId = normalizeItemId(rawRow.itemId);
    if (!keyId || !requestedSet.has(keyId)) continue;
    if (byId.has(keyId)) {
      byId.set(keyId, 'duplicate');
    } else {
      byId.set(keyId, rawRow);
    }
  }

  const items: ProviderResult<DailyPoint[]>[] = [];

  for (const id of requestedIds) {
    const entry = byId.get(id);
    if (!entry) {
      items.push({
        itemId: id,
        status: 'missing',
        reason: 'item_not_returned',
        receivedAt,
        data: null,
      });
      continue;
    }

    if (entry === 'duplicate') {
      items.push({
        itemId: id,
        status: 'invalid',
        reason: 'duplicate_item',
        receivedAt,
        data: null,
      });
      continue;
    }

    const rowStatus = normalizeStatus(entry.status);
    const rowReason = safeToken(entry.reason);

    if (rowStatus !== 'success') {
      items.push({
        itemId: id,
        status: rowStatus,
        reason: rowReason,
        receivedAt,
        data: null,
      });
      continue;
    }

    const priceContainer = isRecord(entry.price) ? entry.price : null;
    const rawPoints =
      priceContainer && Array.isArray(priceContainer.points) ? priceContainer.points : null;
    if (!rawPoints) {
      items.push({
        itemId: id,
        status: 'no_data',
        reason: rowReason ?? 'missing_points',
        receivedAt,
        data: [],
      });
      continue;
    }

    const points: DailyPoint[] = [];
    for (const rawPoint of rawPoints) {
      if (!isRecord(rawPoint)) continue;
      if (!isCalendarDate(rawPoint.date)) continue;
      const priceVnd = parsePositiveVnd(rawPoint.price);
      if (!priceVnd) continue;
      const rawCurrency = rawPoint.currency;
      if (rawCurrency !== undefined && rawCurrency !== null) {
        if (typeof rawCurrency !== 'string' || rawCurrency.trim().toUpperCase() !== 'VND') {
          continue;
        }
      }
      const point: DailyPoint = {
        date: rawPoint.date,
        priceVnd,
        currency: 'VND',
        recordedTimeRaw: normalizeTimestamp(rawPoint.recordedTime),
      };
      const orig = parsePositiveVnd(rawPoint.originalPrice);
      if (orig) point.originalPriceVnd = orig;
      if (rawPoint.suspect === true) point.suspect = true;
      points.push(point);
    }

    items.push({
      itemId: id,
      status: 'success',
      reason: rowReason,
      receivedAt,
      data: points,
    });
  }

  return {
    items,
    limits,
    truncated: limits.truncated === true,
    httpStatus,
    sanitizedBody: {
      status: envelopeStatus,
      limits,
      itemCount: items.length,
    },
  };
}
