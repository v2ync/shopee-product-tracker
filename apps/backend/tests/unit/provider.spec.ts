import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AddLiveTagAdapter } from '../../src/providers/addlivetag/adapter';
import { AddLiveTagClient } from '../../src/providers/addlivetag/client';
import {
  normalizeItemId,
  parseAndResolveInputs,
  parseInput,
} from '../../src/providers/addlivetag/input';
import { mapBatchResponse, mapHistoryResponse } from '../../src/providers/addlivetag/mapper';
import { FixturePriceProvider } from '../../src/providers/fixture-provider';
import { ProviderError } from '../../src/providers/price-provider';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/addlivetag');

function readFixture(name: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), 'utf8'));
}

describe('AddLiveTag input parser', () => {
  it('keeps large item id', () => {
    const largeId = '9007199254740993';
    expect(normalizeItemId(largeId)).toBe(largeId);
    expect(parseInput(largeId)).toMatchObject({
      kind: 'direct',
      platform: 'SHOPEE',
      itemId: largeId,
      shopId: null,
    });

    // Unsafe JS number (> Number.MAX_SAFE_INTEGER) must be rejected.
    const unsafeNumber = Number('9007199254740993');
    expect(normalizeItemId(unsafeNumber)).toBeNull();
    expect(parseInput(unsafeNumber)).toEqual({ kind: 'invalid', reason: 'invalid_input' });
  });

  it('parses valid direct URLs, slugs, and short URLs while rejecting malicious inputs', () => {
    expect(parseInput('https://shopee.vn/product/38003654/1589295236?sp_atk=abc#top')).toEqual({
      kind: 'direct',
      platform: 'SHOPEE',
      shopId: '38003654',
      itemId: '1589295236',
      canonicalUrl: 'https://shopee.vn/product/38003654/1589295236',
      sanitizedInput: 'https://shopee.vn/product/38003654/1589295236',
    });

    expect(
      parseInput('https://www.shopee.vn/Ban-phim-co-i.38003654.9007199254740993?xptdk=1'),
    ).toEqual({
      kind: 'direct',
      platform: 'SHOPEE',
      shopId: '38003654',
      itemId: '9007199254740993',
      canonicalUrl: 'https://shopee.vn/product/38003654/9007199254740993',
      sanitizedInput: 'https://shopee.vn/product/38003654/9007199254740993',
    });

    expect(parseInput('https://s.shopee.vn/9pN2xAbC?utm_source=chat')).toEqual({
      kind: 'short',
      platform: 'SHOPEE',
      shortUrl: 'https://s.shopee.vn/9pN2xAbC',
      sanitizedInput: 'https://s.shopee.vn/9pN2xAbC',
    });

    expect(parseInput('https://vn.shp.ee/DemoCode123/')).toEqual({
      kind: 'short',
      platform: 'SHOPEE',
      shortUrl: 'https://vn.shp.ee/DemoCode123',
      sanitizedInput: 'https://vn.shp.ee/DemoCode123',
    });

    const invalidInputs = [
      '',
      '0',
      '01234',
      '123 456',
      'http://shopee.vn/product/123/456',
      'https://evil-shopee.vn/product/123/456',
      'https://shopee.vn.evil.com/product/123/456',
      'https://s.shopee.vn.evil.com/abc',
      'https://shopee.vn:8443/product/123/456',
      'https://user:pass@shopee.vn/product/123/456',
      'https://user@s.shopee.vn/abc',
      'https://shopee.vn/ao-thun-khong-co-ma',
      'https://shopee.vn/product/0/1589295236',
      'https://shopee.vn/product/123/0',
      'https://s.shopee.vn/a/b/c',
    ];

    for (const raw of invalidInputs) {
      expect(parseInput(raw).kind, `Expected invalid for ${raw}`).toBe('invalid');
    }
  });

  it('preserves row ordinals, resolves validated short URLs once, and deduplicates item IDs', async () => {
    const resolveShortUrl = vi.fn(async (url: string) => {
      if (url === 'https://s.shopee.vn/shortA') return '45703342049';
      throw new ProviderError('UNRESOLVED_SHORT_URL', 'Could not resolve short URL', {
        receivedAt: '2026-12-15T01:00:00.000Z',
      });
    });

    const result = await parseAndResolveInputs(
      [
        'https://shopee.vn/product/88201679/45703342049',
        'https://s.shopee.vn/shortA',
        'https://s.shopee.vn/shortA',
        'https://evil.example/product/1/2',
        'https://vn.shp.ee/brokenShort',
      ],
      resolveShortUrl,
    );

    expect(resolveShortUrl).toHaveBeenCalledTimes(2);
    expect(resolveShortUrl).toHaveBeenNthCalledWith(1, 'https://s.shopee.vn/shortA');
    expect(resolveShortUrl).toHaveBeenNthCalledWith(2, 'https://vn.shp.ee/brokenShort');

    expect(result.rows.map((r) => r.ordinal)).toEqual([1, 2, 3, 4, 5]);
    expect(result.rows[0]).toMatchObject({
      ordinal: 1,
      status: 'resolved',
      itemId: '45703342049',
      shopId: '88201679',
    });
    expect(result.rows[1]).toMatchObject({ ordinal: 2, status: 'resolved', itemId: '45703342049' });
    expect(result.rows[2]).toMatchObject({ ordinal: 3, status: 'resolved', itemId: '45703342049' });
    expect(result.rows[3]).toMatchObject({ ordinal: 4, status: 'invalid' });
    expect(result.rows[4]).toMatchObject({
      ordinal: 5,
      status: 'unresolved',
      reason: 'UNRESOLVED_SHORT_URL',
    });
    expect(result.uniqueItemIds).toEqual(['45703342049']);
  });
});

describe('AddLiveTag mapper and transport', () => {
  it('rejects wrong shop', () => {
    const parsed = parseInput('https://shopee.vn/product/123/1002');
    expect(parsed.kind).toBe('direct');
    if (parsed.kind !== 'direct') throw new Error('expected direct');

    const batch = mapBatchResponse(
      readFixture('batch-invalid-cases.json'),
      ['1001', '1002', '1003', '1004', '1005'],
      {
        receivedAt: '2026-12-15T01:00:00.000Z',
        expectedShopIds: { [parsed.itemId]: parsed.shopId! },
      },
    );

    // 1001: outer itemId != productInfo.itemId
    expect(batch.items[0]).toMatchObject({
      itemId: '1001',
      status: 'invalid',
      reason: 'item_id_mismatch',
      data: null,
    });

    // 1002: link shop 123 != productInfo.shopId 456
    expect(batch.items[1]).toMatchObject({
      itemId: '1002',
      status: 'invalid',
      reason: 'shop_id_mismatch',
      data: null,
    });

    // 1003: non-integer price 169000.5 rejected
    expect(batch.items[2]).toMatchObject({
      itemId: '1003',
      status: 'invalid',
      reason: 'invalid_price',
      data: null,
    });

    // 1004: string "500k" rejected
    expect(batch.items[3]).toMatchObject({
      itemId: '1004',
      status: 'invalid',
      reason: 'invalid_price',
      data: null,
    });

    // 1005: non-VND currency isolated
    expect(batch.items[4]).toMatchObject({
      itemId: '1005',
      status: 'invalid',
      reason: 'unsupported_currency',
      data: null,
    });
  });

  it('maps missing rows without shifting ids', () => {
    const requestedIds = ['1589295236', '3333333333', '45703342049'];
    const batch = mapBatchResponse(readFixture('batch-reordered-missing.json'), requestedIds, {
      receivedAt: '2026-12-15T01:00:00.000Z',
    });

    expect(batch.items.map((i) => i.itemId)).toEqual(requestedIds);
    expect(batch.items[0]).toMatchObject({
      itemId: '1589295236',
      status: 'success',
      data: { priceVnd: '169000', source: 'db' },
    });
    expect(batch.items[1]).toMatchObject({
      itemId: '3333333333',
      status: 'missing',
      reason: 'item_not_returned',
      data: null,
    });
    expect(batch.items[2]).toMatchObject({
      itemId: '45703342049',
      status: 'success',
      data: { priceVnd: '250000', source: 'api' },
    });
    // null apiRemaining must NOT become 0
    expect(batch.limits).toEqual({ dbRemaining: 500 });
    expect('apiRemaining' in batch.limits).toBe(false);
  });

  it('strips affiliate fields and retains allowlisted metadata', () => {
    const batch = mapBatchResponse(
      readFixture('batch-minimal.json'),
      ['1589295236', '45703342049'],
      {
        receivedAt: '2026-12-15T01:00:00.000Z',
      },
    );

    const first = batch.items[0]!;
    expect(first.status).toBe('success');
    expect(first.data?.priceVnd).toBe('169000');
    expect(first.data?.metadata).toMatchObject({
      shopId: '38003654',
      shopName: 'Official Demo Shop',
      productName: 'Demo Mechanical Keyboard',
      imageUrl: 'https://cf.shopee.vn/file/demo-img-1',
      productLink: 'https://shopee.vn/product/38003654/1589295236',
      rating: 4.9,
      sales: 1200,
      inStock: true,
    });
    expect('affiliateLink' in (first.data?.metadata ?? {})).toBe(false);
    expect('affiliateId' in (first.data?.metadata ?? {})).toBe(false);

    expect(batch.items[1]).toMatchObject({
      itemId: '45703342049',
      status: 'stale',
      reason: 'api_fetch_failed',
    });
  });

  it('honors retry date', async () => {
    const nowMs = Date.parse('2026-12-15T01:00:00.000Z');
    const retryDateHeader = 'Tue, 15 Dec 2026 01:02:05 GMT'; // +125 seconds

    const fetchMock = vi.fn(async () => {
      return new Response('Too Many Requests', {
        status: 429,
        headers: { 'Retry-After': retryDateHeader },
      });
    });

    const client = new AddLiveTagClient({
      apiKey: 'SENTINEL_SECRET_KEY_123',
      fetchImpl: fetchMock as unknown as typeof fetch,
      now: () => nowMs,
    });

    await expect(
      client.getBatch(['1589295236'], { refresh: false, maxApi: 1 }),
    ).rejects.toMatchObject({
      name: 'ProviderError',
      code: 'RATE_LIMITED',
      httpStatus: 429,
      retryAfterSeconds: 125,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never forwards secret on redirect', async () => {
    const secret = 'SENTINEL_SECRET_API_KEY_DO_NOT_LEAK';
    let capturedInit: RequestInit | undefined;

    const fetchMock = vi.fn(async (_input: URL | string, init?: RequestInit) => {
      capturedInit = init;
      if (init?.redirect === 'error') {
        throw new TypeError(`fetch failed: redirect blocked for ${secret}`);
      }
      return new Response(JSON.stringify({ status: 'success', products: [] }), { status: 200 });
    });

    const client = new AddLiveTagClient({
      apiKey: secret,
      fetchImpl: fetchMock as unknown as typeof fetch,
      now: () => Date.parse('2026-12-15T01:00:00.000Z'),
    });

    let caught: unknown;
    try {
      await client.getBatch(['1589295236'], { refresh: false, maxApi: 1 });
    } catch (error) {
      caught = error;
    }

    expect(capturedInit?.redirect).toBe('error');
    expect(caught).toBeInstanceOf(ProviderError);
    expect(JSON.stringify(caught)).not.toContain(secret);
    expect((caught as Error).message).not.toContain(secret);
  });

  it('captures method, host, query, clear_cache gating, and timeout during body read', async () => {
    const calls: Array<{ url: URL; init: RequestInit | undefined }> = [];
    const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
      const url = input instanceof URL ? input : new URL(input);
      calls.push({ url, init });
      return new Response(JSON.stringify(readFixture('batch-fixture-c.json')), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const adapter = new AddLiveTagAdapter(
      new AddLiveTagClient({
        apiKey: 'SENTINEL_KEY_ABC',
        fetchImpl: fetchMock as unknown as typeof fetch,
        now: () => Date.parse('2026-12-15T01:00:00.000Z'),
      }),
    );

    const firstBatch = await adapter.getPrices(['1589295236', '45703342049', '999000111'], {
      refresh: false,
      maxApi: 3,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init?.method).toBe('GET');
    expect(calls[0]!.url.origin).toBe('https://data.addlivetag.com');
    expect(calls[0]!.url.pathname).toBe('/product-data/product-data-batch.php');
    expect(calls[0]!.url.searchParams.get('item_ids')).toBe('1589295236,45703342049,999000111');
    expect(calls[0]!.url.searchParams.get('max_api')).toBe('3');
    expect(calls[0]!.url.searchParams.has('clear_cache')).toBe(false);

    // Fixture C: 3 items -> exactly 1 valid usable price, 1 stale, 1 missing
    const usable = firstBatch.items.filter(
      (i) => i.status === 'success' && i.data?.priceVnd !== null,
    );
    expect(usable).toHaveLength(1);
    expect(firstBatch.items[0]!.status).toBe('success');
    expect(firstBatch.items[1]!.status).toBe('stale');
    expect(firstBatch.items[2]!.status).toBe('missing');
    expect(JSON.stringify(firstBatch)).not.toContain('SENTINEL_KEY_ABC');

    // Refresh=true must include clear_cache=1
    await adapter.getPrices(['1589295236'], { refresh: true, maxApi: 1 });
    expect(calls[1]!.url.searchParams.get('clear_cache')).toBe('1');

    // Timeout during body read
    const hangingFetch = vi.fn(async (_url: URL | string, init?: RequestInit) => {
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
          }),
        body: { cancel: async () => undefined },
      } as unknown as Response;
    });

    const slowClient = new AddLiveTagClient({
      apiKey: 'SENTINEL_KEY_ABC',
      fetchImpl: hangingFetch as unknown as typeof fetch,
      timeoutMs: 25,
    });

    await expect(
      slowClient.getBatch(['1589295236'], { refresh: false, maxApi: 1 }),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });

  it('maps truncated history responses and fixture provider offline defaults', async () => {
    const historyBatch = mapHistoryResponse(readFixture('history-truncated.json'), ['1589295236'], {
      receivedAt: '2026-12-15T01:00:00.000Z',
    });
    expect(historyBatch.truncated).toBe(true);
    expect(historyBatch.items[0]?.data).toEqual([
      {
        date: '2026-12-14',
        priceVnd: '169000',
        currency: 'VND',
        recordedTimeRaw: '2026-12-14 15:48:51',
      },
    ]);

    const fixtureProvider = new FixturePriceProvider();
    const resolved = await fixtureProvider.resolveShortUrl('https://s.shopee.vn/fixture-a');
    expect(resolved).toBe('45703342049');

    const prices = await fixtureProvider.getPrices(['1589295236', '45703342049', '999999999999'], {
      refresh: true,
      maxApi: 3,
    });
    expect(prices.items).toHaveLength(3);
    expect(prices.items[0]?.status).toBe('success');
    expect(prices.items[0]?.data?.source).toBe('api');
  });
});
