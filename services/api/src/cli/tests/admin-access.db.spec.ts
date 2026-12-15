/**
 * Administrator sign-in, access control and password reset against the real schema (EDU-AUTH-ADMIN-ACCESS-01).
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('administrator access (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../database/prisma.service').PrismaService;
  let reset: typeof import('../reset-admin-password').resetAdminPassword;
  const run = `aa${Date.now().toString(36)}`;
  const email = (name: string) => `${run}-${name}@example.test`;
  const FIRST = 'Local-Only!Passw0rd';
  const SECOND = 'Local-Only!Changed2';

  const http = () => request(app.getHttpServer());
  const login = (identifier: string, password: string) => http().post('/api/v1/identity/login').send({ identifier, password });
  const adminRoute = (token?: string) => {
    const req = http().get('/api/v1/admin/classes/filters');
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const users = (token: string) => http().get('/api/v1/admin/users').set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';

    const { AppModule } = await import('../../app.module');
    const { PrismaService } = await import('../../database/prisma.service');
    const { bootstrapAdmin } = await import('../bootstrap-admin');
    ({ resetAdminPassword: reset } = await import('../reset-admin-password'));

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    const superRole = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.deleteMany({ where: { roleId: superRole.id } });
    await bootstrapAdmin(prisma, email('admin'), FIRST);
    await http().post('/api/v1/identity/register').send({ email: email('student'), password: FIRST, role: 'STUDENT' }).expect(201);
  }, 90000);

  afterAll(async () => {
    await app?.close();
  });

  it('signs the Super Admin in and opens admin routes; others are refused', async () => {
    const admin = (await login(email('admin'), FIRST).expect(200)).body.data;
    expect(admin.user.roles).toContain('SUPER_ADMIN');
    await adminRoute(admin.accessToken).expect(200);
    await users(admin.accessToken).expect(200);

    const student = (await login(email('student'), FIRST).expect(200)).body.data.accessToken;
    await adminRoute(student).expect(403);
    await users(student).expect(403);
    await adminRoute().expect(401);
    await http().post('/api/v1/identity/register').send({ email: email('intruder'), password: FIRST, role: 'SUPER_ADMIN' }).expect(400);
  });

  it('resets only an existing Super Admin, ends old sessions and accepts only the new password', async () => {
    const before = (await login(email('admin'), FIRST).expect(200)).body.data.accessToken;
    await expect(reset(prisma, email('student'), SECOND)).rejects.toThrow('No Super Administrator');
    await expect(reset(prisma, email('nobody'), SECOND)).rejects.toThrow('No Super Administrator');
    await expect(reset(prisma, email('admin'), 'short')).rejects.toThrow('12 to 128');
    await login(email('student'), FIRST).expect(200);

    await reset(prisma, email('admin'), SECOND);
    await adminRoute(before).expect(401);
    await login(email('admin'), FIRST).expect(401);
    await login(email('admin'), SECOND).expect(200);
    expect(await prisma.user.count({ where: { normalizedEmail: email('nobody') } })).toBe(0);
  });

  it('runs as a command, without printing the password', async () => {
    const output = execFileSync(process.execPath, ['-r', 'ts-node/register/transpile-only', 'src/cli/reset-admin-password.ts'], {
      cwd: resolve(__dirname, '../../..'),
      env: { ...process.env, DATABASE_URL: url, RESET_ADMIN_EMAIL: email('admin'), RESET_ADMIN_PASSWORD: FIRST },
      encoding: 'utf8',
    });
    expect(output).toContain('Password changed');
    expect(output).not.toContain(FIRST);
    await login(email('admin'), FIRST).expect(200);
  }, 90000);

  it('creates and resets through SQL pasted into a database console, with the same refusals', async () => {
    const { adminSql } = require(resolve(__dirname, '../../../scripts/admin-sql.js'));
    const superRole = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.deleteMany({ where: { roleId: superRole.id } });

    await expect(prisma.$executeRawUnsafe(await adminSql(email('student'), SECOND))).rejects.toThrow('already has an account');
    await prisma.$executeRawUnsafe(await adminSql(email('console'), SECOND));
    const session = (await login(email('console'), SECOND).expect(200)).body.data;
    expect(session.user.roles).toContain('SUPER_ADMIN');
    await adminRoute(session.accessToken).expect(200);
    await expect(prisma.$executeRawUnsafe(await adminSql(email('second'), SECOND))).rejects.toThrow('already exists');

    await expect(prisma.$executeRawUnsafe(await adminSql(email('student'), FIRST, true))).rejects.toThrow('No active Super Admin');
    await prisma.$executeRawUnsafe(await adminSql(email('console'), FIRST, true));
    await adminRoute(session.accessToken).expect(401);
    await login(email('console'), FIRST).expect(200);
    await expect(adminSql("x'@example.test", SECOND)).rejects.toThrow('plain email');
    // Put the first administrator back for the next test.
    const first = await prisma.user.findFirstOrThrow({ where: { normalizedEmail: email('admin') } });
    await prisma.userRole.create({ data: { userId: first.id, roleId: superRole.id } });
  }, 90000);

  it('leaves a suspended administrator alone', async () => {
    await prisma.user.updateMany({ where: { normalizedEmail: email('admin') }, data: { accountStatus: 'SUSPENDED' } });
    await expect(reset(prisma, email('admin'), SECOND)).rejects.toThrow('SUSPENDED');
    await login(email('admin'), FIRST).expect(403);
  });
});
