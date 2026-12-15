import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TrackingPriority, WatchLifecycle } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateWatchItemDto {
  @ApiProperty({ example: 'https://shopee.vn/product/38003654/1589295236' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  input!: string;

  @ApiPropertyOptional({ example: 'Đen XL' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  variant?: string;

  @ApiPropertyOptional({ example: '777888999' })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d*$/)
  variantExternalId?: string;

  @ApiPropertyOptional({ example: '150000' })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d*$/)
  targetVnd?: string;

  @ApiPropertyOptional({ enum: TrackingPriority, default: TrackingPriority.NORMAL })
  @IsOptional()
  @IsEnum(TrackingPriority)
  priority?: TrackingPriority;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  collectionIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  tagIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  muted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  saleOptIn?: boolean;
}

export class UpdateWatchItemDto {
  @ApiPropertyOptional({ enum: WatchLifecycle })
  @IsOptional()
  @IsEnum(WatchLifecycle)
  lifecycle?: WatchLifecycle;

  @ApiPropertyOptional({ enum: TrackingPriority })
  @IsOptional()
  @IsEnum(TrackingPriority)
  priority?: TrackingPriority;

  @ApiPropertyOptional({ nullable: true, example: '145000' })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  targetVnd?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  muted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  saleOptIn?: boolean;

  @ApiPropertyOptional({ nullable: true, minimum: 60 })
  @IsOptional()
  @IsInt()
  @Min(60)
  fixedCheckSec?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 60 })
  @IsOptional()
  @IsInt()
  @Min(60)
  fixedRefreshSec?: number | null;
}

export class BulkPatchPayloadDto {
  @ApiPropertyOptional({ enum: WatchLifecycle })
  @IsOptional()
  @IsEnum(WatchLifecycle)
  lifecycle?: WatchLifecycle;

  @ApiPropertyOptional({ enum: TrackingPriority })
  @IsOptional()
  @IsEnum(TrackingPriority)
  priority?: TrackingPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  muted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  saleOptIn?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  tagIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  collectionIds?: string[];
}

export class BulkPatchWatchItemsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  ids!: string[];

  @ApiProperty({ type: BulkPatchPayloadDto })
  @ValidateNested()
  @Type(() => BulkPatchPayloadDto)
  patch!: BulkPatchPayloadDto;
}

export class ListWatchItemsQueryDto {
  @ApiPropertyOptional({ enum: WatchLifecycle })
  @IsOptional()
  @IsEnum(WatchLifecycle)
  lifecycle?: WatchLifecycle;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  collectionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  tagId?: string;

  @ApiPropertyOptional({ enum: TrackingPriority })
  @IsOptional()
  @IsEnum(TrackingPriority)
  priority?: TrackingPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  favorite?: boolean;

  @ApiPropertyOptional({ enum: ['PRICE_DROP', 'TARGET_REACHED'] })
  @IsOptional()
  @IsIn(['PRICE_DROP', 'TARGET_REACHED'])
  view?: 'PRICE_DROP' | 'TARGET_REACHED';

  @ApiPropertyOptional({ example: '-updatedAt' })
  @IsOptional()
  @IsString()
  sort?: string;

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

export class RecordPurchaseDto {
  @ApiProperty({ example: '240000' })
  @IsString()
  @Matches(/^[1-9]\d*$/)
  paidTotalVnd!: string;

  @ApiProperty({ example: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({ example: '2026-12-15' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  purchasedOn!: string;

  @ApiProperty({ default: false })
  @IsBoolean()
  trackAfterPurchase!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ example: '269000' })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d*$/)
  referencePriceVnd?: string;
}

export class NamedResourceDto {
  @ApiProperty({ example: 'Tech Wishlist' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;
}

export class PreviewImportDto {
  @ApiPropertyOptional({ description: 'Free-form text or newline-separated URLs/IDs' })
  @IsOptional()
  @IsString()
  text?: string;

  @ApiPropertyOptional({ description: 'CSV text with header input,variant,targetPriceVnd' })
  @IsOptional()
  @IsString()
  csv?: string;

  @ApiPropertyOptional({ description: 'Raw JSON array string' })
  @IsOptional()
  @IsString()
  jsonText?: string;

  @ApiPropertyOptional({ type: [Object], description: 'Pre-parsed row objects' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  rows?: Array<Record<string, unknown>>;
}

export class ConfirmImportDefaultsDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  collectionIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  tagIds?: string[];

  @ApiPropertyOptional({ enum: TrackingPriority })
  @IsOptional()
  @IsEnum(TrackingPriority)
  priority?: TrackingPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  saleOptIn?: boolean;
}

export class ConfirmImportDto {
  @ApiProperty({ type: [Number], example: [1, 2] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  rowNumbers!: number[];

  @ApiPropertyOptional({ type: ConfirmImportDefaultsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ConfirmImportDefaultsDto)
  defaults?: ConfirmImportDefaultsDto;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  overrides?: Record<string, { targetVnd?: string; variant?: string }>;
}
