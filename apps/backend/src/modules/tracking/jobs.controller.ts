import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ActorGuard } from '../users/actor.guard';
import type { Actor } from '../users/actor.interface';
import { CurrentActor } from '../users/current-actor.decorator';
import { JobsService } from './jobs.service';

@ApiTags('jobs')
@Controller('jobs')
@UseGuards(ActorGuard)
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Inspect job status, totals, and per-row outcomes' })
  @ApiOkResponse({ description: 'Job details' })
  @ApiNotFoundResponse({ description: 'Job not found for current actor' })
  @ApiForbiddenResponse({ description: 'Admin role required for system job' })
  async getJob(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.jobsService.getJob(actor, id) };
  }
}
