import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
export class HealthController {
  @Get('live')
  @ApiOperation({ summary: 'Process liveness check' })
  @ApiOkResponse({ description: 'Backend process is alive' })
  live() {
    return {
      data: {
        status: 'ok',
        service: 'shopee-product-tracker',
        timestamp: new Date().toISOString(),
      },
    };
  }
}
