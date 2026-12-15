import { ProviderError } from '../price-provider';

const FULL_HOSTS = new Set(['shopee.vn', 'www.shopee.vn']);
const SHORT_HOSTS = new Set(['s.shopee.vn', 'vn.shp.ee']);
const POSITIVE_ID_PATTERN = /^[1-9]\d*$/;
const PRODUCT_PATH_PATTERN = /^\/product\/([1-9]\d*)\/([1-9]\d*)\/?$/;
const SLUG_PATH_PATTERN = /-i\.([1-9]\d*)\.([1-9]\d*)\/?$/;
const SHORT_PATH_PATTERN = /^\/[a-z0-9_-]+\/?$/i;

export type ParsedDirectInput = {
  kind: 'direct';
  platform: 'SHOPEE';
  itemId: string;
  shopId: string | null;
  canonicalUrl: string;
  sanitizedInput: string;
};

export type ParsedShortInput = {
  kind: 'short';
  platform: 'SHOPEE';
  shortUrl: string;
  sanitizedInput: string;
};

export type ParsedInvalidInput = {
  kind: 'invalid';
  reason: string;
};

export type ParsedInput = ParsedDirectInput | ParsedShortInput | ParsedInvalidInput;

export function normalizeItemId(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) {
      return null;
    }
    return String(value);
  }
  if (typeof value !== 'string') {
    return null;
  }
  return POSITIVE_ID_PATTERN.test(value) ? value : null;
}

export function isValidatedShortUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    SHORT_HOSTS.has(url.hostname.toLowerCase()) &&
    SHORT_PATH_PATTERN.test(url.pathname)
  );
}

export function buildCanonicalShopeeUrl(itemId: string, shopId: string | null): string {
  if (shopId) {
    return `https://shopee.vn/product/${shopId}/${itemId}`;
  }
  return `https://shopee.vn/product/0/${itemId}`;
}

export function parseInput(raw: unknown): ParsedInput {
  if (typeof raw !== 'string') {
    return { kind: 'invalid', reason: 'invalid_input' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'invalid', reason: 'empty_input' };
  }

  if (POSITIVE_ID_PATTERN.test(trimmed)) {
    return {
      kind: 'direct',
      platform: 'SHOPEE',
      itemId: trimmed,
      shopId: null,
      canonicalUrl: buildCanonicalShopeeUrl(trimmed, null),
      sanitizedInput: trimmed,
    };
  }

  // Reject whitespace-containing raw IDs or malformed URLs quickly.
  if (/\s/.test(trimmed)) {
    return { kind: 'invalid', reason: 'invalid_input' };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { kind: 'invalid', reason: 'invalid_url' };
  }

  if (url.protocol !== 'https:') {
    return { kind: 'invalid', reason: 'https_required' };
  }
  if (url.username || url.password) {
    return { kind: 'invalid', reason: 'credentials_not_allowed' };
  }
  if (url.port) {
    return { kind: 'invalid', reason: 'port_not_allowed' };
  }

  const hostname = url.hostname.toLowerCase();

  if (SHORT_HOSTS.has(hostname)) {
    if (!SHORT_PATH_PATTERN.test(url.pathname)) {
      return { kind: 'invalid', reason: 'invalid_short_url_path' };
    }
    const cleanedShort = `https://${hostname}${url.pathname.replace(/\/$/, '')}`;
    return {
      kind: 'short',
      platform: 'SHOPEE',
      shortUrl: cleanedShort,
      sanitizedInput: cleanedShort,
    };
  }

  if (!FULL_HOSTS.has(hostname)) {
    return { kind: 'invalid', reason: 'unsupported_host' };
  }

  const productMatch = PRODUCT_PATH_PATTERN.exec(url.pathname);
  if (productMatch && productMatch[1] && productMatch[2]) {
    const shopId = productMatch[1];
    const itemId = productMatch[2];
    const canonicalUrl = buildCanonicalShopeeUrl(itemId, shopId);
    return {
      kind: 'direct',
      platform: 'SHOPEE',
      shopId,
      itemId,
      canonicalUrl,
      sanitizedInput: canonicalUrl,
    };
  }

  const slugMatch = SLUG_PATH_PATTERN.exec(url.pathname);
  if (slugMatch && slugMatch[1] && slugMatch[2]) {
    const shopId = slugMatch[1];
    const itemId = slugMatch[2];
    const canonicalUrl = buildCanonicalShopeeUrl(itemId, shopId);
    return {
      kind: 'direct',
      platform: 'SHOPEE',
      shopId,
      itemId,
      canonicalUrl,
      sanitizedInput: canonicalUrl,
    };
  }

  return { kind: 'invalid', reason: 'missing_item_id' };
}

export function extractInputsFromText(text: string): string[] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const tokens: string[] = [];

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Extract URLs or standalone IDs if the line looks like free-form chat text.
    const urlMatches = line.match(/https?:\/\/[^\s<>()[\]"']+/gi);
    if (urlMatches && urlMatches.length > 0) {
      for (const candidate of urlMatches) {
        const stripped = candidate.replace(/[.,;!?)\]]+$/, '');
        if (stripped) tokens.push(stripped);
      }
      continue;
    }

    tokens.push(line.replace(/^[([{"']+|[.,;!?)\]"']+$/g, ''));
  }

  return tokens;
}

export interface ResolvedInputRow {
  ordinal: number;
  status: 'resolved' | 'unresolved' | 'invalid';
  sanitizedInput: string | null;
  itemId: string | null;
  shopId: string | null;
  canonicalUrl: string | null;
  shortUrl: string | null;
  reason: string | null;
}

export interface BatchResolutionResult {
  rows: ResolvedInputRow[];
  uniqueItemIds: string[];
  expectedShopIds: Record<string, string>;
}

export async function parseAndResolveInputs(
  rawInputs: readonly unknown[],
  resolveShortUrl: (shortUrl: string) => Promise<string>,
): Promise<BatchResolutionResult> {
  const shortCache = new Map<string, { itemId: string | null; reason: string | null }>();
  const rows: ResolvedInputRow[] = [];
  const uniqueIds = new Set<string>();
  const expectedShopIds: Record<string, string> = {};

  for (let idx = 0; idx < rawInputs.length; idx += 1) {
    const ordinal = idx + 1;
    const parsed = parseInput(rawInputs[idx]);

    if (parsed.kind === 'invalid') {
      rows.push({
        ordinal,
        status: 'invalid',
        sanitizedInput: null,
        itemId: null,
        shopId: null,
        canonicalUrl: null,
        shortUrl: null,
        reason: parsed.reason,
      });
      continue;
    }

    if (parsed.kind === 'direct') {
      uniqueIds.add(parsed.itemId);
      if (parsed.shopId && !(parsed.itemId in expectedShopIds)) {
        expectedShopIds[parsed.itemId] = parsed.shopId;
      }
      rows.push({
        ordinal,
        status: 'resolved',
        sanitizedInput: parsed.sanitizedInput,
        itemId: parsed.itemId,
        shopId: parsed.shopId,
        canonicalUrl: parsed.canonicalUrl,
        shortUrl: null,
        reason: null,
      });
      continue;
    }

    // Short URL: only call resolveShortUrl once per unique validated short URL.
    let resolved = shortCache.get(parsed.shortUrl);
    if (!resolved) {
      try {
        const resolvedId = await resolveShortUrl(parsed.shortUrl);
        const validId = normalizeItemId(resolvedId);
        if (!validId) {
          resolved = { itemId: null, reason: 'UNRESOLVED_SHORT_URL' };
        } else {
          resolved = { itemId: validId, reason: null };
        }
      } catch (error) {
        const reason = error instanceof ProviderError ? error.code : 'UNRESOLVED_SHORT_URL';
        resolved = { itemId: null, reason };
      }
      shortCache.set(parsed.shortUrl, resolved);
    }

    if (resolved.itemId) {
      uniqueIds.add(resolved.itemId);
      rows.push({
        ordinal,
        status: 'resolved',
        sanitizedInput: parsed.sanitizedInput,
        itemId: resolved.itemId,
        shopId: null,
        canonicalUrl: buildCanonicalShopeeUrl(resolved.itemId, null),
        shortUrl: parsed.shortUrl,
        reason: null,
      });
    } else {
      rows.push({
        ordinal,
        status: 'unresolved',
        sanitizedInput: parsed.sanitizedInput,
        itemId: null,
        shopId: null,
        canonicalUrl: null,
        shortUrl: parsed.shortUrl,
        reason: resolved.reason ?? 'UNRESOLVED_SHORT_URL',
      });
    }
  }

  return {
    rows,
    uniqueItemIds: [...uniqueIds],
    expectedShopIds,
  };
}
