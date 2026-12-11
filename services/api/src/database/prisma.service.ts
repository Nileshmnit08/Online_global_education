import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  isConfigured(): boolean {
    return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
  }

  async checkConnectivity(): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.error(
        'PostgreSQL connectivity check failed.',
        error instanceof Error ? error.name : undefined,
      );
      return false;
    }
  }

  async onModuleInit() {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    if (!this.isConfigured()) {
      this.logger.error(
        'DATABASE_URL environment variable is not configured; skipping eager Prisma connection.',
      );
      return;
    }
    try {
      await this.$connect();
    } catch (error) {
      this.logger.error(
        'Failed to connect to PostgreSQL during module initialization.',
        error instanceof Error ? error.name : undefined,
      );
    }
  }

  async onModuleDestroy() {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    try {
      await this.$disconnect();
    } catch {
      // Ignore disconnect errors on shutdown
    }
  }
}
