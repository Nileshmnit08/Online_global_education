import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators/auth.decorators';
import { PrismaService } from './database/prisma.service';

@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Root service status' })
  getRoot() {
    return {
      service: 'online-global-education-api',
      status: 'running',
      databaseConfigured: Boolean(process.env.DATABASE_URL),
    };
  }

  @Public()
  @Get('api/v1/health')
  @ApiOperation({ summary: 'Readiness and database connectivity check' })
  async getHealth() {
    if (!process.env.DATABASE_URL) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'DATABASE_URL environment variable is not configured.',
      });
    }
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        database: 'connected',
      };
    } catch {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connectivity check failed.',
      });
    }
  }
}
