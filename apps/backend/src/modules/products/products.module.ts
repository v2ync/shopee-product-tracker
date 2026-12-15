import { forwardRef, Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { CatalogService } from './catalog.service';
import { ProductsController } from './products.controller';

@Module({
  imports: [forwardRef(() => PricingModule)],
  controllers: [ProductsController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class ProductsModule {}
