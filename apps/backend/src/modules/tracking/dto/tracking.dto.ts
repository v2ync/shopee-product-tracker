import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CooldownScopeType } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

export class RequestRefreshDto {
  @ApiProperty({ enum: CooldownScopeType, example: CooldownScopeType.PRODUCT })
  @IsEnum(CooldownScopeType)
  scope!: CooldownScopeType;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Required when scope is PRODUCT (productId) or COLLECTION (collectionId)',
  })
  @IsOptional()
  @IsUUID('4')
  scopeId?: string;
}
