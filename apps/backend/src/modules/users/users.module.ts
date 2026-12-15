import { Global, Module } from '@nestjs/common';
import { ActorGuard } from './actor.guard';
import { ActorService } from './actor.service';

@Global()
@Module({
  providers: [ActorService, ActorGuard],
  exports: [ActorService, ActorGuard],
})
export class UsersModule {}
