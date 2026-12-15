import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ActorGuard } from '../users/actor.guard';
import type { Actor } from '../users/actor.interface';
import { CurrentActor } from '../users/current-actor.decorator';
import { ConfirmImportDto, PreviewImportDto } from './dto/watchlists.dto';
import { ImportService } from './import.service';

@ApiTags('imports')
@Controller('imports')
@UseGuards(ActorGuard)
export class ImportsController {
  constructor(private readonly importService: ImportService) {}

  @Post('preview')
  @ApiOperation({ summary: 'Preview bulk import from text, CSV, JSON text, or row objects' })
  @ApiCreatedResponse({
    description: 'Expiring import preview created without modifying watchlist',
  })
  @ApiBadRequestResponse({ description: 'Malformed CSV/JSON or row limit exceeded' })
  async preview(@CurrentActor() actor: Actor, @Body() dto: PreviewImportDto) {
    const result = await this.importService.preview(actor, {
      text: dto.text,
      csv: dto.csv,
      jsonText: dto.jsonText,
      rows: dto.rows as Array<{
        input: unknown;
        variant?: unknown;
        targetPriceVnd?: unknown;
        targetVnd?: unknown;
      }>,
    });
    return { data: result };
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Confirm selected rows from an import preview and create a job' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiAcceptedResponse({ description: 'Import confirm job created or replayed' })
  @ApiNotFoundResponse({ description: 'Preview not found for current actor' })
  @ApiUnprocessableEntityResponse({ description: 'Preview expired or unresolved conflict' })
  async confirm(
    @CurrentActor() actor: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmImportDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    const result = await this.importService.confirm(actor, id, dto, idempotencyKey);
    return { data: result };
  }
}
