import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

interface HealthResponse {
  status: 'ok';
  checks: {
    database: 'ok';
  };
}

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<HealthResponse> {
    try {
      await this.prisma.checkDatabaseConnection();
    } catch (cause) {
      throw new ServiceUnavailableException(
        {
          code: 'DATABASE_UNAVAILABLE',
          status: 'error',
          checks: { database: 'unavailable' },
        },
        { cause },
      );
    }

    return {
      status: 'ok',
      checks: { database: 'ok' },
    };
  }
}
