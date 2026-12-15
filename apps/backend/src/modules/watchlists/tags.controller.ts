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
  UseGuards,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ActorGuard } from '../users/actor.guard';
import type { Actor } from '../users/actor.interface';
import { CurrentActor } from '../users/current-actor.decorator';
import { NamedResourceDto } from './dto/watchlists.dto';
import { TagsService } from './tags.service';

@ApiTags('tags')
@Controller('tags')
@UseGuards(ActorGuard)
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @ApiOperation({ summary: 'List personal tags' })
  @ApiOkResponse({ description: 'List of tags' })
  async list(@CurrentActor() actor: Actor) {
    return { data: await this.tagsService.list(actor) };
  }

  @Post()
  @ApiOperation({ summary: 'Create a personal tag' })
  @ApiCreatedResponse({ description: 'Tag created' })
  async create(@CurrentActor() actor: Actor, @Body() dto: NamedResourceDto) {
    return { data: await this.tagsService.create(actor, dto) };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a personal tag' })
  @ApiOkResponse({ description: 'Tag updated' })
  async update(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NamedResourceDto,
  ) {
    return { data: await this.tagsService.update(actor, id, dto) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a personal tag' })
  @ApiNoContentResponse({ description: 'Tag deleted' })
  async remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.tagsService.remove(actor, id);
  }
}
