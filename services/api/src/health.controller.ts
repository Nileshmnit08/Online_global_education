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
  @ApiOperation({ summary: 'Root service status with database configuration & connectivity indicators' })
  async getRoot() {
    const configured = this.prisma.isConfigured();
    const connected = configured ? await this.prisma.checkConnectivity() : false;
    return {
      service: 'online-global-education-api',
      status: 'running',
      database: {
        configured,
        connected,
      },
    };
  }

  @Public()
  @Get('api/v1/health')
  @ApiOperation({ summary: 'Readiness and database connectivity check' })
  async getHealth() {
    const configured = this.prisma.isConfigured();
    if (!configured) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'DATABASE_URL environment variable is not configured.',
      });
    }
    const connected = await this.prisma.checkConnectivity();
    if (!connected) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connectivity check failed.',
      });
    }
    return {
      service: 'online-global-education-api',
      status: 'running',
      database: {
        configured: true,
        connected: true,
      },
    };
  }
}
