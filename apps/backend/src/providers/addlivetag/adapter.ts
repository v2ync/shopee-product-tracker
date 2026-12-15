import {
  type DailyPoint,
  type GetHistoryOptions,
  type GetPricesOptions,
  type PriceProvider,
  type ProviderBatch,
  type Quote,
} from '../price-provider';
import { AddLiveTagClient } from './client';
import { mapBatchResponse, mapHistoryResponse, mapResolveResponse } from './mapper';

export class AddLiveTagAdapter implements PriceProvider {
  readonly code = 'ADDLIVETAG';

  constructor(private readonly client: AddLiveTagClient) {}

  async resolveShortUrl(url: string): Promise<string> {
    const res = await this.client.resolveShortUrl(url);
    return mapResolveResponse(res.body, res.receivedAt);
  }

  async getPrices(ids: string[], opts: GetPricesOptions): Promise<ProviderBatch<Quote>> {
    const res = await this.client.getBatch(ids, {
      refresh: opts.refresh,
      maxApi: opts.maxApi,
    });
    return mapBatchResponse(res.body, ids, {
      receivedAt: res.receivedAt,
      httpStatus: res.httpStatus,
      expectedShopIds: opts.expectedShopIds,
    });
  }

  async getHistory(ids: string[], opts: GetHistoryOptions): Promise<ProviderBatch<DailyPoint[]>> {
    const res = await this.client.getHistory(ids, { days: opts.days });
    return mapHistoryResponse(res.body, ids, {
      receivedAt: res.receivedAt,
      httpStatus: res.httpStatus,
    });
  }
}
