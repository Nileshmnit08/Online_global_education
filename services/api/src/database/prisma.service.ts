import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { describeDatabaseError, formatDatabaseError } from './database-diagnostics';

/**
 * The application's single PrismaClient. Provided once, by DatabaseModule; never construct another.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private connected = false;

  isConfigured(): boolean {
    return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
  }

  async checkConnectivity(): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.error(`PostgreSQL connectivity check failed. ${formatDatabaseError(describeDatabaseError(error))}`);
      return false;
    }
  }

  /**
   * Opens the connection once at startup. A failure is logged with its Prisma code and a sanitized message
   * and does not stop the application: on serverless the process must still start so /api/v1/health can
   * answer 503. The failure is not hidden; health stays 503 and queries fail until the database is reachable.
   */
  async onModuleInit() {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    if (!this.isConfigured()) {
      this.logger.error(
        'DATABASE_URL environment variable is not configured; skipping eager Prisma connection.',
      );
      return;
    }
    if (this.connected) return;
    try {
      await this.$connect();
      this.connected = true;
    } catch (error) {
      this.logger.error(
        `Failed to connect to PostgreSQL during module initialization. ${formatDatabaseError(describeDatabaseError(error))}`,
      );
    }
  }

  async onModuleDestroy() {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    try {
      await this.$disconnect();
      this.connected = false;
    } catch {
      // Ignore disconnect errors on shutdown
    }
  }
}
