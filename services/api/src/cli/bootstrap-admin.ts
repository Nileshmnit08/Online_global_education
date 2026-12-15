/**
 * One-time provisioning of the first administrator.
 *
 *   npm run build && npm run admin:bootstrap
 *
 * Reads BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD, or asks for them (the password is not echoed).
 * It creates one new SUPER_ADMIN account. It never changes an existing account and refuses to run once a
 * SUPER_ADMIN exists. The password is never printed or logged.
 */
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Prisma, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { normalizeEmail } from '../common/validators/identifier.normalizer';
import { DatabaseModule } from '../database/database.module';
import { PrismaService } from '../database/prisma.service';

export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const GENERATED_ADMIN_PASSWORD_LENGTH = 24;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*-_=+?';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

/** Generates a cryptographically strong, unbiased >= 20-char password with all 4 character classes. */
export function generateStrongAdminPassword(length = GENERATED_ADMIN_PASSWORD_LENGTH): string {
  const targetLen = Math.max(20, Math.min(128, length));
  const chars = [
    UPPER[randomInt(UPPER.length)],
    LOWER[randomInt(LOWER.length)],
    DIGITS[randomInt(DIGITS.length)],
    SYMBOLS[randomInt(SYMBOLS.length)],
  ];
  while (chars.length < targetLen) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export class BootstrapRefused extends Error {}

export function validateAdminInput(email: string, password: string): string {
  const normalized = normalizeEmail(email);
  if (!normalized || !EMAIL_PATTERN.test(normalized) || normalized.length > 255) {
    throw new BootstrapRefused('Enter a valid email address.');
  }
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH || password.length > 128) {
    throw new BootstrapRefused(`The password must be ${ADMIN_PASSWORD_MIN_LENGTH} to 128 characters long.`);
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw new BootstrapRefused('The password needs an upper-case letter, a lower-case letter and a number.');
  }
  return normalized;
}

export async function bootstrapAdmin(
  prisma: PrismaClient,
  email: string,
  password: string,
): Promise<{ userId: string }> {
  const normalizedEmail = validateAdminInput(email, password);
  // Same parameters as self-registration, so the normal login verifies it.
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  return prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      // Two simultaneous runs must not both see "no administrator yet".
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('bootstrap-admin'))`;

      const role = await tx.role.findFirst({ where: { code: 'SUPER_ADMIN' } });
      if (!role) {
        throw new BootstrapRefused('The SUPER_ADMIN role is missing. Apply the database migrations first.');
      }
      if ((await tx.userRole.count({ where: { roleId: role.id } })) > 0) {
        throw new BootstrapRefused('An administrator already exists. This command only creates the first one.');
      }
      if (await tx.user.findFirst({ where: { normalizedEmail } })) {
        throw new BootstrapRefused(
          'An account with this email already exists. Existing accounts are never promoted; use a new email.',
        );
      }

      const user = await tx.user.create({
        data: {
          email: email.trim(),
          normalizedEmail,
          passwordHash,
          accountStatus: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });
      await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
      await tx.authenticationEvent.create({
        data: { userId: user.id, eventType: 'ADMIN_BOOTSTRAPPED' },
      });
      return { userId: user.id };
    },
    { timeout: 20000 },
  );
}

/** Host and database name only, so the operator can see which database is about to change. */
export function describeTarget(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    return 'an unrecognised connection string';
  }
}

export function ask(question: string, hidden = false): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
    muted = hidden;
  });
}

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule] })
class BootstrapModule {}

async function main() {
  // Loads services/api/.env (without overriding variables already set) and uses the application's Prisma service.
  const app = await NestFactory.createApplicationContext(BootstrapModule, { logger: ['error'] });
  const prisma = app.get(PrismaService);
  try {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new BootstrapRefused('DATABASE_URL is not set.');
    console.log(`Database: ${describeTarget(databaseUrl)}`);

    let email = process.env.BOOTSTRAP_ADMIN_EMAIL ?? '';
    let password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
    const generateFlag = process.argv.includes('--generate-password');
    if (generateFlag && !password) {
      password = generateStrongAdminPassword();
    }
    if (!email || !password) {
      if (!process.stdin.isTTY) {
        throw new BootstrapRefused(
          'Not an interactive terminal: set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD (or pass --generate-password).',
        );
      }
      email ||= await ask('Administrator email: ');
      if (!password) {
        password = await ask('Password (hidden): ', true);
        if (password !== (await ask('Repeat password (hidden): ', true))) {
          throw new BootstrapRefused('The passwords do not match.');
        }
      }
    }

    await bootstrapAdmin(prisma, email, password);

    const created = await prisma.user.findFirst({
      where: { normalizedEmail: normalizeEmail(email)!, userRoles: { some: { role: { code: 'SUPER_ADMIN' } } } },
      select: { accountStatus: true, passwordHash: true },
    });
    if (!created?.passwordHash || created.accountStatus !== 'ACTIVE' || !(await argon2.verify(created.passwordHash, password))) {
      throw new Error('The account was written but could not be verified.');
    }
    console.log(`Administrator created and verified: ${normalizeEmail(email)}. Sign in at /admin/login.`);
    if (generateFlag) {
      console.log(`One-time generated password (store securely, will not be shown again): ${password}`);
    }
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
