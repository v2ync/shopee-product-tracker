import { Body, Controller, Headers, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ActorGuard } from '../users/actor.guard';
import type { Actor } from '../users/actor.interface';
import { CurrentActor } from '../users/current-actor.decorator';
import { RequestRefreshDto } from './dto/tracking.dto';
import { RefreshService } from './refresh.service';

@ApiTags('refreshes')
@Controller('refreshes')
@UseGuards(ActorGuard)
export class TrackingController {
  constructor(private readonly refreshService: RefreshService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Request manual price refresh for a product, collection, or all items' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiAcceptedResponse({ description: 'Refresh job accepted or replayed' })
  @ApiConflictResponse({ description: 'Idempotency-Key conflict with different payload' })
  @ApiTooManyRequestsResponse({ description: 'Cooldown active (60s/180s/300s)' })
  @ApiNotFoundResponse({ description: 'Scope not found or no active tracked items' })
  async requestRefresh(
    @CurrentActor() actor: Actor,
    @Body() dto: RequestRefreshDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    const result = await this.refreshService.requestRefresh(
      actor,
      { scope: dto.scope, scopeId: dto.scopeId },
      idempotencyKey,
    );
    return { data: result };
  }
}
