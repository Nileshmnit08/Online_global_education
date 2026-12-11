import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    if (!process.env.DATABASE_URL) {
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
        error instanceof Error ? error.message : undefined,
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
