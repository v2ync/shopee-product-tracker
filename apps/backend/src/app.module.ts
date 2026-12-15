import { Module } from '@nestjs/common';
import { ClockModule } from './common/clock';
import { PrismaModule } from './common/prisma/prisma.module';
import { HealthController } from './modules/monitoring/health.controller';
import { PricingModule } from './modules/pricing/pricing.module';
import { ProductsModule } from './modules/products/products.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { UsersModule } from './modules/users/users.module';
import { WatchlistsModule } from './modules/watchlists/watchlists.module';
import { ProvidersModule } from './providers/providers.module';

@Module({
  imports: [
    ClockModule,
    PrismaModule,
    UsersModule,
    ProvidersModule,
    ProductsModule,
    PricingModule,
    WatchlistsModule,
    TrackingModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
