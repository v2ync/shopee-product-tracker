import { Module } from '@nestjs/common';
import { PrismaModule } from './common/prisma/prisma.module';
import { HealthController } from './modules/monitoring/health.controller';
import { UsersModule } from './modules/users/users.module';
import { ProvidersModule } from './providers/providers.module';

@Module({
  imports: [PrismaModule, UsersModule, ProvidersModule],
  controllers: [HealthController],
})
export class AppModule {}
