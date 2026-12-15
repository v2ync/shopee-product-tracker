import { forwardRef, Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { WatchlistsModule } from '../watchlists/watchlists.module';
import { BatchRunner } from './batch-runner';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { RefreshService } from './refresh.service';
import { TrackingController } from './tracking.controller';

@Module({
  imports: [PricingModule, forwardRef(() => WatchlistsModule)],
  controllers: [JobsController, TrackingController],
  providers: [JobsService, BatchRunner, RefreshService],
  exports: [JobsService, BatchRunner, RefreshService],
})
export class TrackingModule {}
