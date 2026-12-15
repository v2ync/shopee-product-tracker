import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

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

  @Get('ready')
  @ApiOperation({ summary: 'Database readiness check' })
  @ApiOkResponse({ description: 'Database connection is healthy' })
  @ApiServiceUnavailableResponse({ description: 'Database is unavailable' })
  async ready() {
    const ok = await this.prisma.checkReady();
    if (!ok) {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database is not ready.',
      });
    }
    return {
      data: {
        status: 'ready',
        database: 'ok',
        timestamp: new Date().toISOString(),
      },
    };
  }
}
