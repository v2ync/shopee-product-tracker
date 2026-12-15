import { Global, Module } from '@nestjs/common';
import { parseEnv } from '../config/env';
import { AddLiveTagAdapter } from './addlivetag/adapter';
import { AddLiveTagClient } from './addlivetag/client';
import { FixturePriceProvider } from './fixture-provider';
import { PRICE_PROVIDER, type PriceProvider } from './price-provider';

@Global()
@Module({
  providers: [
    FixturePriceProvider,
    {
      provide: PRICE_PROVIDER,
      inject: [FixturePriceProvider],
      useFactory: (fixtureProvider: FixturePriceProvider): PriceProvider => {
        const env = parseEnv(process.env);
        if (env.providerMode === 'live') {
          const client = new AddLiveTagClient({
            apiKey: env.addLiveTagApiKey!,
          });
          return new AddLiveTagAdapter(client);
        }
        return fixtureProvider;
      },
    },
  ],
  exports: [PRICE_PROVIDER, FixturePriceProvider],
})
export class ProvidersModule {}
