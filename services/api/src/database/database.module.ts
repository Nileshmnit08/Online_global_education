import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * The one place PrismaService is provided. Providing it in several modules makes Nest build one
 * PrismaClient (and one connection pool) per module; here every module shares a single instance.
 * Global, like ConfigModule, so feature modules do not each have to import it.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class DatabaseModule {}
