import { Module } from '@nestjs/common';
import { HealthController } from './modules/monitoring/health.controller';

@Module({
  controllers: [HealthController],
})
export class AppModule {}
