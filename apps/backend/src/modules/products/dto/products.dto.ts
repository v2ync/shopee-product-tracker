import { ApiPropertyOptional } from '@nestjs/swagger';
import { Platform, PriceKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class ListProductsQueryDto {
  @ApiPropertyOptional({ enum: Platform })
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @ApiPropertyOptional({ example: '1589295236' })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d*$/)
  externalId?: string;

  @ApiPropertyOptional({ description: 'Search by product name or external ID' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class ProductHistoryQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ default: 'ADDLIVETAG' })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ enum: PriceKind, default: PriceKind.BASE })
  @IsOptional()
  @IsEnum(PriceKind)
  kind?: PriceKind;

  @ApiPropertyOptional({ enum: ['daily', 'observed'], default: 'daily' })
  @IsOptional()
  @IsIn(['daily', 'observed'])
  resolution?: 'daily' | 'observed' = 'daily';

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-14' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @ApiPropertyOptional({ default: 90, minimum: 1, maximum: 730 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(730)
  days?: number;
}
