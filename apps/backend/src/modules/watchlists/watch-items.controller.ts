import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ActorGuard } from '../users/actor.guard';
import type { Actor } from '../users/actor.interface';
import { CurrentActor } from '../users/current-actor.decorator';
import {
  BulkPatchWatchItemsDto,
  CreateWatchItemDto,
  ListWatchItemsQueryDto,
  RecordPurchaseDto,
  UpdateWatchItemDto,
} from './dto/watchlists.dto';
import { LifecycleService } from './lifecycle.service';
import { WatchItemsService } from './watch-items.service';

@ApiTags('watch-items')
@Controller('watch-items')
@UseGuards(ActorGuard)
export class WatchItemsController {
  constructor(
    private readonly watchItemsService: WatchItemsService,
    private readonly lifecycleService: LifecycleService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Quick Add or Advanced Add a product to personal watchlist' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ description: 'Watch item created or attached to collections' })
  @ApiAcceptedResponse({ description: 'Short URL unresolved yet; retryable job persisted' })
  @ApiBadRequestResponse({ description: 'Invalid input or DTO' })
  @ApiConflictResponse({ description: 'Idempotency conflict or item in trash requiring restore' })
  async create(
    @CurrentActor() actor: Actor,
    @Body() dto: CreateWatchItemDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.watchItemsService.addItem(actor, dto, idempotencyKey);
    res.status(result.statusCode);
    if (result.kind === 'pending_job') {
      return {
        data: {
          jobId: result.jobId,
          state: result.state,
          reason: result.reason,
        },
      };
    }
    return { data: result.item };
  }

  @Get()
  @ApiOperation({ summary: 'List personal watch items with filtering and sorting' })
  @ApiOkResponse({ description: 'Paginated list of watch items' })
  async list(@CurrentActor() actor: Actor, @Query() query: ListWatchItemsQueryDto) {
    return this.watchItemsService.listItems(actor, query);
  }

  @Patch('bulk')
  @ApiOperation({ summary: 'Atomically update multiple watch items owned by current actor' })
  @ApiOkResponse({ description: 'Updated watch items' })
  @ApiNotFoundResponse({ description: 'One or more watch items not found for current actor' })
  async bulkPatch(@CurrentActor() actor: Actor, @Body() dto: BulkPatchWatchItemsDto) {
    const items = await this.watchItemsService.bulkPatch(actor, dto);
    return { data: items };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single personal watch item' })
  @ApiOkResponse({ description: 'Watch item details' })
  @ApiNotFoundResponse({ description: 'Watch item not found' })
  async detail(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const item = await this.watchItemsService.getItem(actor, id);
    return { data: item };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a personal watch item' })
  @ApiOkResponse({ description: 'Updated watch item' })
  @ApiNotFoundResponse({ description: 'Watch item not found' })
  async update(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWatchItemDto,
  ) {
    const item = await this.watchItemsService.updateItem(actor, id, dto);
    return { data: item };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Move a watch item to the 30-day personal trash' })
  @ApiNoContentResponse({ description: 'Watch item moved to trash' })
  @ApiNotFoundResponse({ description: 'Watch item not found' })
  async remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.lifecycleService.softDelete(actor, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore a watch item from trash within 30 days' })
  @ApiOkResponse({ description: 'Watch item restored' })
  @ApiNotFoundResponse({ description: 'Watch item not found' })
  async restore(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.lifecycleService.restore(actor, id);
    const item = await this.watchItemsService.getItem(actor, id);
    return { data: item };
  }

  @Post(':id/purchases')
  @ApiOperation({ summary: 'Record a personal purchase for a watch item' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ description: 'Purchase recorded' })
  async recordPurchase(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordPurchaseDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    const purchase = await this.lifecycleService.recordPurchase(actor, id, dto, idempotencyKey);
    return { data: purchase };
  }
}
