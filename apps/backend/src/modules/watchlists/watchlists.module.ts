import { forwardRef, Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { ProductsModule } from '../products/products.module';
import { TrackingModule } from '../tracking/tracking.module';
import { CollectionsController } from './collections.controller';
import { CollectionsService } from './collections.service';
import { ImportService } from './import.service';
import { ImportsController } from './imports.controller';
import { LifecycleService } from './lifecycle.service';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';
import { WatchItemsController } from './watch-items.controller';
import { WatchItemsService } from './watch-items.service';

@Module({
  imports: [ProductsModule, PricingModule, forwardRef(() => TrackingModule)],
  controllers: [WatchItemsController, CollectionsController, TagsController, ImportsController],
  providers: [CollectionsService, TagsService, LifecycleService, WatchItemsService, ImportService],
  exports: [CollectionsService, TagsService, LifecycleService, WatchItemsService, ImportService],
})
export class WatchlistsModule {}
