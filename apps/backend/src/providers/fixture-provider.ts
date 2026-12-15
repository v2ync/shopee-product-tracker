import { Injectable } from '@nestjs/common';
import {
  type DailyPoint,
  type GetHistoryOptions,
  type GetPricesOptions,
  type PriceProvider,
  type ProviderBatch,
  ProviderError,
  type ProviderResult,
  type Quote,
} from './price-provider';
import { isValidatedShortUrl, normalizeItemId } from './addlivetag/input';

interface FixtureProductSpec {
  shopId: string;
  shopName: string;
  productName: string;
  imageUrl: string;
  priceVnd: string;
  originalPriceVnd?: string;
  rating: number;
  sales: number;
  inStock: boolean;
  status?: ProviderResult<Quote>['status'];
  reason?: string | null;
  source?: Quote['source'];
  lastUpdateRaw?: string;
  history: DailyPoint[];
}

const DEFAULT_SHORT_URLS: Record<string, string> = {
  'https://s.shopee.vn/fixture-a': '45703342049',
  'https://vn.shp.ee/fixture-a': '45703342049',
  'https://s.shopee.vn/demo-kb': '1589295236',
};

const DEFAULT_PRODUCTS: Record<string, FixtureProductSpec> = {
  '1589295236': {
    shopId: '38003654',
    shopName: 'Official Demo Shop',
    productName: 'Demo Mechanical Keyboard',
    imageUrl: 'https://cf.shopee.vn/file/demo-1589295236',
    priceVnd: '169000',
    originalPriceVnd: '219000',
    rating: 4.9,
    sales: 1250,
    inStock: true,
    lastUpdateRaw: '2026-12-14 15:48:51',
    history: [
      {
        date: '2026-12-12',
        priceVnd: '189000',
        currency: 'VND',
        recordedTimeRaw: '2026-12-12 10:00:00',
      },
      {
        date: '2026-12-13',
        priceVnd: '179000',
        currency: 'VND',
        recordedTimeRaw: '2026-12-13 10:00:00',
      },
      {
        date: '2026-12-14',
        priceVnd: '169000',
        currency: 'VND',
        recordedTimeRaw: '2026-12-14 15:48:51',
      },
    ],
  },
  '45703342049': {
    shopId: '88201679',
    shopName: 'Fixture A Store',
    productName: 'Logitech M185 Wireless Mouse',
    imageUrl: 'https://cf.shopee.vn/file/demo-45703342049',
    priceVnd: '269000',
    originalPriceVnd: '349000',
    rating: 4.8,
    sales: 3420,
    inStock: true,
    lastUpdateRaw: '2026-12-14 16:00:00',
    history: [
      {
        date: '2026-12-12',
        priceVnd: '289000',
        currency: 'VND',
        recordedTimeRaw: '2026-12-12 12:00:00',
      },
      {
        date: '2026-12-14',
        priceVnd: '269000',
        currency: 'VND',
        recordedTimeRaw: '2026-12-14 16:00:00',
      },
    ],
  },
  '7770000001': {
    shopId: '777001',
    shopName: 'Fixture C Stale Store',
    productName: 'Fixture C Stale Product',
    imageUrl: 'https://cf.shopee.vn/file/demo-7770000001',
    priceVnd: '299000',
    rating: 4.5,
    sales: 100,
    inStock: true,
    status: 'stale',
    reason: 'api_fetch_failed',
    source: 'fallback',
    lastUpdateRaw: '2026-12-10 08:00:00',
    history: [],
  },
};

const DEFAULT_MISSING_IDS = new Set(['7770000002']);

@Injectable()
export class FixturePriceProvider implements PriceProvider {
  readonly code = 'ADDLIVETAG';
  private readonly shortUrls = new Map<string, string>(Object.entries(DEFAULT_SHORT_URLS));
  private readonly products = new Map<string, FixtureProductSpec>(Object.entries(DEFAULT_PRODUCTS));
  private readonly missingIds = new Set<string>(DEFAULT_MISSING_IDS);

  setShortUrl(shortUrl: string, itemId: string): void {
    this.shortUrls.set(shortUrl, itemId);
  }

  setProduct(itemId: string, spec: FixtureProductSpec): void {
    this.missingIds.delete(itemId);
    this.products.set(itemId, spec);
  }

  async resolveShortUrl(url: string): Promise<string> {
    const receivedAt = new Date().toISOString();
    if (!isValidatedShortUrl(url)) {
      throw new ProviderError('INVALID_SHORT_URL', 'Short URL failed host/path validation.', {
        receivedAt,
      });
    }
    const parsed = new URL(url);
    const key = `${parsed.origin}${parsed.pathname.replace(/\/$/, '')}`;
    const resolved = this.shortUrls.get(key);
    if (!resolved) {
      throw new ProviderError('UNRESOLVED_SHORT_URL', 'Fixture short URL not mapped.', {
        receivedAt,
      });
    }
    return resolved;
  }

  async getPrices(ids: string[], opts: GetPricesOptions): Promise<ProviderBatch<Quote>> {
    const receivedAt = new Date().toISOString();
    const items: ProviderResult<Quote>[] = ids.map((id) => {
      if (normalizeItemId(id) !== id) {
        return { itemId: id, status: 'invalid', reason: 'invalid_item_id', receivedAt, data: null };
      }
      if (this.missingIds.has(id)) {
        return {
          itemId: id,
          status: 'missing',
          reason: 'item_not_returned',
          receivedAt,
          data: null,
        };
      }

      const spec = this.products.get(id) ?? this.synthesizeProduct(id);
      if (opts.expectedShopIds?.[id] && spec.shopId !== opts.expectedShopIds[id]) {
        return {
          itemId: id,
          status: 'invalid',
          reason: 'shop_id_mismatch',
          receivedAt,
          data: null,
        };
      }

      const status = spec.status ?? 'success';
      const source: Quote['source'] = spec.source ?? (opts.refresh ? 'api' : 'db');
      return {
        itemId: id,
        status,
        reason: spec.reason ?? null,
        receivedAt,
        data: {
          priceVnd: spec.priceVnd,
          originalPriceVnd: spec.originalPriceVnd ?? null,
          source,
          lastUpdateRaw: spec.lastUpdateRaw ?? '2026-12-14 15:48:51',
          variantExternalId: null,
          priceKind: 'BASE',
          currencyInferred: true,
          metadata: {
            shopId: spec.shopId,
            shopName: spec.shopName,
            productName: spec.productName,
            imageUrl: spec.imageUrl,
            productLink: `https://shopee.vn/product/${spec.shopId}/${id}`,
            rating: spec.rating,
            sales: spec.sales,
            inStock: spec.inStock,
          },
        },
      };
    });

    return {
      items,
      limits: {
        apiRemaining: 148,
        dbRemaining: 500,
        sourceRateLimited: false,
      },
      truncated: false,
      httpStatus: 200,
      sanitizedBody: {
        status: 'success',
        mode: 'fixture',
        items: items.map((item) => ({
          itemId: item.itemId,
          status: item.status,
          reason: item.reason,
          source: item.data?.source ?? null,
          priceVnd: item.data?.priceVnd ?? null,
        })),
      },
    };
  }

  async getHistory(ids: string[], opts: GetHistoryOptions): Promise<ProviderBatch<DailyPoint[]>> {
    const receivedAt = new Date().toISOString();
    const items: ProviderResult<DailyPoint[]>[] = ids.map((id) => {
      if (this.missingIds.has(id)) {
        return {
          itemId: id,
          status: 'missing',
          reason: 'item_not_returned',
          receivedAt,
          data: null,
        };
      }
      const spec = this.products.get(id) ?? this.synthesizeProduct(id);
      const sliced = spec.history.slice(-opts.days);
      return {
        itemId: id,
        status: sliced.length > 0 ? 'success' : 'no_data',
        reason: sliced.length > 0 ? null : 'no_history_points',
        receivedAt,
        data: sliced,
      };
    });

    return {
      items,
      limits: { truncated: false },
      truncated: false,
      httpStatus: 200,
      sanitizedBody: {
        status: 'success',
        mode: 'fixture',
        days: opts.days,
        itemCount: items.length,
      },
    };
  }

  private synthesizeProduct(id: string): FixtureProductSpec {
    const suffix = id.slice(-4);
    const shopId = '900001';
    const basePrice = 100_000 + (Number(suffix) % 500) * 1_000;
    return {
      shopId,
      shopName: 'Fixture Demo Shop',
      productName: `Fixture Product #${id}`,
      imageUrl: `https://cf.shopee.vn/file/fixture-${id}`,
      priceVnd: String(basePrice),
      rating: 4.7,
      sales: 120,
      inStock: true,
      lastUpdateRaw: '2026-12-14 12:00:00',
      history: [
        {
          date: '2026-12-13',
          priceVnd: String(basePrice + 10_000),
          currency: 'VND',
          recordedTimeRaw: '2026-12-13 12:00:00',
        },
        {
          date: '2026-12-14',
          priceVnd: String(basePrice),
          currency: 'VND',
          recordedTimeRaw: '2026-12-14 12:00:00',
        },
      ],
    };
  }
}
