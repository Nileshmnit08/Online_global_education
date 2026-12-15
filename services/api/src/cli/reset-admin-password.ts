/**
 * Sets a new password for an existing Super Administrator, for use by whoever operates the database.
 *
 *   npm run build && npm run admin:reset-password
 *
 * Asks for the email and the new password (not echoed), or reads RESET_ADMIN_EMAIL / RESET_ADMIN_PASSWORD.
 * It never creates, promotes or reactivates an account, signs the account out everywhere, and never prints
 * or logs the password.
 */
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { normalizeEmail } from '../common/validators/identifier.normalizer';
import { DatabaseModule } from '../database/database.module';
import { PrismaService } from '../database/prisma.service';
import { ask, BootstrapRefused, describeTarget, validateAdminInput } from './bootstrap-admin';

export async function resetAdminPassword(prisma: PrismaClient, email: string, password: string): Promise<void> {
  const normalizedEmail = validateAdminInput(email, password);
  const user = await prisma.user.findFirst({
    where: { normalizedEmail, deletedAt: null, userRoles: { some: { role: { code: 'SUPER_ADMIN' } } } },
    select: { id: true, accountStatus: true },
  });
  if (!user) throw new BootstrapRefused('No Super Administrator has that email. Nothing was changed.');
  if (user.accountStatus !== 'ACTIVE') {
    throw new BootstrapRefused(`That account is ${user.accountStatus}, not ACTIVE. Nothing was changed.`);
  }

  // Same parameters as registration, so the normal login verifies it.
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now, securityVersion: { increment: 1 } } }),
    prisma.userSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } }),
    prisma.authenticationEvent.create({ data: { userId: user.id, eventType: 'ADMIN_PASSWORD_RESET' } }),
  ]);
}

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule] })
class ResetModule {}

async function main() {
  const app = await NestFactory.createApplicationContext(ResetModule, { logger: ['error'] });
  try {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new BootstrapRefused('DATABASE_URL is not set.');
    console.log(`Database: ${describeTarget(databaseUrl)}`);

    let email = process.env.RESET_ADMIN_EMAIL ?? '';
    let password = process.env.RESET_ADMIN_PASSWORD ?? '';
    if (!email || !password) {
      if (!process.stdin.isTTY) {
        throw new BootstrapRefused('Not an interactive terminal: set RESET_ADMIN_EMAIL and RESET_ADMIN_PASSWORD.');
      }
      email ||= await ask('Administrator email: ');
      if (!password) {
        password = await ask('New password (hidden): ', true);
        if (password !== (await ask('Repeat password (hidden): ', true))) {
          throw new BootstrapRefused('The passwords do not match.');
        }
      }
    }

    await resetAdminPassword(app.get(PrismaService), email, password);
    console.log(`Password changed for ${normalizeEmail(email)}. All its sessions were signed out. Sign in at /admin/login.`);
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    // Refusals are our own wording. Anything else is reduced to its type and code: driver errors can quote values.
    if (error instanceof BootstrapRefused) {
      console.error(`Refused: ${error.message}`);
    } else {
      const e = error as { name?: string; code?: string; errorCode?: string };
      console.error(`Failed: ${e.name ?? 'Error'} ${e.code ?? e.errorCode ?? ''}`.trim());
    }
    process.exitCode = 1;
  });
}
