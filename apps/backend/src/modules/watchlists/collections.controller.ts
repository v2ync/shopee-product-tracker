import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ActorGuard } from '../users/actor.guard';
import type { Actor } from '../users/actor.interface';
import { CurrentActor } from '../users/current-actor.decorator';
import { CollectionsService } from './collections.service';
import { NamedResourceDto } from './dto/watchlists.dto';

@ApiTags('collections')
@Controller('collections')
@UseGuards(ActorGuard)
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List personal collections' })
  @ApiOkResponse({ description: 'List of collections' })
  async list(@CurrentActor() actor: Actor) {
    return { data: await this.collectionsService.list(actor) };
  }

  @Post()
  @ApiOperation({ summary: 'Create a personal collection' })
  @ApiCreatedResponse({ description: 'Collection created' })
  async create(@CurrentActor() actor: Actor, @Body() dto: NamedResourceDto) {
    return { data: await this.collectionsService.create(actor, dto) };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a personal collection' })
  @ApiOkResponse({ description: 'Collection updated' })
  @ApiNotFoundResponse({ description: 'Collection not found' })
  async update(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NamedResourceDto,
  ) {
    return { data: await this.collectionsService.update(actor, id, dto) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a non-default collection (keeps watch items)' })
  @ApiNoContentResponse({ description: 'Collection deleted' })
  async remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.collectionsService.remove(actor, id);
  }

  @Put(':id/items/:itemId')
  @ApiOperation({ summary: 'Attach a watch item to a collection (idempotent)' })
  @ApiOkResponse({ description: 'Membership attached' })
  async attachItem(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    await this.collectionsService.attachItem(actor, id, itemId);
    return { data: { collectionId: id, itemId, attached: true } };
  }

  @Delete(':id/items/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Detach a watch item from a collection (keeps watch item)' })
  @ApiNoContentResponse({ description: 'Membership detached' })
  async detachItem(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    await this.collectionsService.detachItem(actor, id, itemId);
  }
}
