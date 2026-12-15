import { forwardRef, Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module';
import { DailyHistoryService } from './daily-history.service';
import { ObservationsService } from './observations.service';

@Module({
  imports: [forwardRef(() => ProductsModule)],
  providers: [DailyHistoryService, ObservationsService],
  exports: [DailyHistoryService, ObservationsService],
})
export class PricingModule {}
