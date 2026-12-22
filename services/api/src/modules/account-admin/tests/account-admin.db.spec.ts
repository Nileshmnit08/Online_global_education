/**
 * Account administration end to end against the real schema (EDU-WEB-027): the whole application, its guards and
 * validation, from the first Super Admin through invitation, sign-in, role changes, reset and deactivation.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 * Mail goes to the in-memory mock adapter; nothing leaves the machine.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('account administration (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  let outbox: { to: string; textBody: string }[];
  const run = `aa${Date.now().toString(36)}`;
  const email = (name: string) => `${run}-${name}@example.test`;
  const PASSWORD = 'Local-Only!Passw0rd';

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object = {}) => http().post(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body),
    put: (path: string, body: object = {}) => http().put(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body),
    patch: (path: string, body: object = {}) => http().patch(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body),
    delete: (path: string) => http().delete(`/api/v1${path}`).set('Authorization', `Bearer ${token}`),
  });
  const login = (identifier: string, password = PASSWORD) => http().post('/api/v1/identity/login').send({ identifier, password });
  const tokenFor = async (identifier: string, password = PASSWORD) => (await login(identifier, password).expect(200)).body.data.accessToken as string;
  const linkToken = (to: string) => {
    const mail = [...outbox].reverse().find((m) => m.to === to)!;
    return /token=([0-9a-f]+)/.exec(mail.textBody)![1];
  };
  const setPassword = (token: string, password = PASSWORD) =>
    http().post('/api/v1/identity/password/reset').send({ token, newPassword: password, confirmPassword: password });
  const roleId = async (code: string) => (await prisma.role.findFirstOrThrow({ where: { code } })).id;

  let superId: string;
  let root: string; // the Super Admin's token

  const create = async (token: string, name: string, role: string) => {
    const res = await as(token).post('/admin/users', { firstName: name, lastName: 'Test', email: email(name), role }).expect(201);
    return res.body.data as { user: { id: string; accountStatus: string; roles: string[]; invitationPending: boolean }; delivery: string };
  };
  const invitedAndActive = async (name: string, role: string) => {
    const { user } = await create(root, name, role);
    await setPassword(linkToken(email(name))).expect(200);
    return { id: user.id, token: await tokenFor(email(name)) };
  };

  beforeAll(async () => {
    // Set before the application is imported, so no .env file can point it anywhere else.
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';

    const { AppModule } = await import('../../../app.module');
    const { PrismaService } = await import('../../../database/prisma.service');
    const { MockEmailAdapter } = await import('../../../integrations/email/adapters/mock-email.adapter');
    const { bootstrapAdmin } = await import('../../../cli/bootstrap-admin');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    outbox = app.get(MockEmailAdapter, { strict: false }).outbox;

    // Other specs share this throwaway database, and provisioning is only for a platform with no Super Admin.
    await prisma.userRole.deleteMany({ where: { roleId: await roleId('SUPER_ADMIN') } });
    superId = (await bootstrapAdmin(prisma, email('root'), PASSWORD)).userId;
    await expect(bootstrapAdmin(prisma, email('second'), PASSWORD)).rejects.toThrow('already exists');
    root = await tokenFor(email('root'));
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  it('offers no public route to an administrator account', async () => {
    for (const role of ['SUPER_ADMIN', 'PLATFORM_ADMIN']) {
      await http().post('/api/v1/identity/register').send({ email: email(`pub-${role}`), password: PASSWORD, role }).expect((r) => expect([400, 403]).toContain(r.status));
      await http().post('/api/v1/admin/users').send({ firstName: 'x', email: email(`anon-${role}`), role }).expect(401);
    }
    expect(await prisma.user.count({ where: { normalizedEmail: { startsWith: `${run}-pub` } } })).toBe(0);
    expect(await prisma.user.count({ where: { normalizedEmail: { startsWith: `${run}-anon` } } })).toBe(0);
  });

  it('invites a new account, lets only its owner set the password, once, and then signs them in', async () => {
    const created = await create(root, 'asha', 'STUDENT');
    expect(created.user).toMatchObject({ accountStatus: 'PENDING', roles: ['STUDENT'], invitationPending: true });
    // The mock adapter delivers nothing, and the API says so instead of claiming success.
    expect(created.delivery).toBe('NOT_CONFIGURED');
    const token = linkToken(email('asha'));
    expect(JSON.stringify(created)).not.toContain(token);
    expect(await prisma.studentProfile.count({ where: { userId: created.user.id } })).toBe(1);
    await login(email('asha')).expect(401);

    await setPassword(token).expect(200);
    await setPassword(token, 'Another-Passw0rd!x').expect(400);
    await tokenFor(email('asha'));

    const detail = (await as(root).get(`/admin/users/${created.user.id}`).expect(200)).body.data;
    expect(detail).toMatchObject({ accountStatus: 'ACTIVE', invitationPending: false });
    expect(detail.lastLoginAt).toBeTruthy();
    expect(JSON.stringify(detail)).not.toMatch(/passwordHash|password_hash|argon2/);
    await as(root).post(`/admin/users/${created.user.id}/invite`).expect(400);
    await as(root).post('/admin/users', { firstName: 'Dup', email: email('asha'), role: 'STUDENT' }).expect(409);
    await as(root).post('/admin/users', { firstName: 'X', email: email('pw'), role: 'STUDENT', password: PASSWORD }).expect(400);
  });

  it('keeps students and tutors out of every administration route', async () => {
    const student = await invitedAndActive('stu', 'STUDENT');
    const tutor = await invitedAndActive('tut', 'TUTOR');
    for (const token of [student.token, tutor.token]) {
      const who = as(token);
      await who.get('/admin/users').expect(403);
      await who.get(`/admin/users/${superId}`).expect(403);
      await who.get(`/admin/users/${superId}/audit-logs`).expect(403);
      await who.post('/admin/users', { firstName: 'x', email: email('by-member'), role: 'SUPER_ADMIN' }).expect(403);
      await who.patch(`/admin/users/${superId}`, { firstName: 'x' }).expect(403);
      await who.patch(`/admin/users/${superId}/status`, { status: 'SUSPENDED' }).expect(403);
      await who.put(`/admin/users/${student.id}/role`, { role: 'SUPER_ADMIN' }).expect(403);
      await who.post(`/admin/users/${superId}/invite`).expect(403);
      await who.post(`/admin/users/${superId}/reset-password`).expect(403);
      await who.post(`/admin/users/${superId}/revoke-sessions`).expect(403);
      await who.post(`/authorization/users/${student.id}/roles`, { roleId: await roleId('SUPER_ADMIN'), scopeType: 'PLATFORM' }).expect(403);
    }
  });

  it('limits a platform administrator with user.manage to students, parents and tutors', async () => {
    const admin = await invitedAndActive('padmin', 'PLATFORM_ADMIN');
    const other = await invitedAndActive('padmin2', 'PLATFORM_ADMIN');
    const member = await invitedAndActive('member', 'STUDENT');
    const platformAdmin = await roleId('PLATFORM_ADMIN');

    // Without the permission the role alone does nothing here.
    await as(admin.token).get('/admin/users').expect(403);
    await as(root).put(`/authorization/roles/${platformAdmin}/permissions`, { permissionKeys: ['user.manage', 'role.manage'] }).expect(200);
    try {
      const me = as(admin.token);
      await me.get('/admin/users').expect(200);
      await me.post('/admin/users', { firstName: 'ok', email: email('by-admin'), role: 'TUTOR' }).expect(201);
      for (const role of ['SUPER_ADMIN', 'PLATFORM_ADMIN']) {
        await me.post('/admin/users', { firstName: 'x', email: email(`by-admin-${role}`), role }).expect(403);
        await me.put(`/admin/users/${member.id}/role`, { role }).expect(403);
      }
      await me.put(`/admin/users/${admin.id}/role`, { role: 'SUPER_ADMIN' }).expect(403);
      for (const roleCode of ['SUPER_ADMIN', 'PLATFORM_ADMIN']) {
        await me.post(`/authorization/users/${member.id}/roles`, { roleId: await roleId(roleCode), scopeType: 'PLATFORM' }).expect(403);
      }
      await me.post(`/authorization/users/${admin.id}/roles`, { roleId: await roleId('SUPER_ADMIN'), scopeType: 'PLATFORM' }).expect(403);
      // Holding role.manage must not let them widen their own role.
      await me.put(`/authorization/roles/${platformAdmin}/permissions`, { permissionKeys: ['user.manage', 'role.manage', 'audit.view'] }).expect(403);
      await me.post('/authorization/roles', { roleKey: `X_${run.toUpperCase()}`, roleName: 'x', scopeType: 'PLATFORM' }).expect(403);

      for (const target of [superId, other.id]) {
        await me.patch(`/admin/users/${target}`, { firstName: 'x' }).expect(403);
        await me.patch(`/admin/users/${target}/status`, { status: 'SUSPENDED' }).expect(403);
        await me.put(`/admin/users/${target}/role`, { role: 'STUDENT' }).expect(403);
        await me.post(`/admin/users/${target}/reset-password`).expect(403);
        await me.post(`/admin/users/${target}/revoke-sessions`).expect(403);
      }
      await me.delete(`/authorization/users/${superId}/roles/${await roleId('SUPER_ADMIN')}`).expect(403);
      await as(root).get('/authorization/me').expect(200);
      await me.patch(`/admin/users/${member.id}/status`, { status: 'SUSPENDED', reason: 'test' }).expect(200);
    } finally {
      await as(root).put(`/authorization/roles/${platformAdmin}/permissions`, { permissionKeys: [] }).expect(200);
    }
  }, 30000);

  it('takes a revoked role away at once, and can give it back', async () => {
    const promoted = await invitedAndActive('promote', 'STUDENT');
    await as(root).put(`/admin/users/${promoted.id}/role`, { role: 'SUPER_ADMIN' }).expect(200);
    await as(promoted.token).get('/admin/users').expect(200);

    const back = (await as(root).put(`/admin/users/${promoted.id}/role`, { role: 'STUDENT' }).expect(200)).body.data;
    expect(back.roles).toEqual(['STUDENT']);
    await as(promoted.token).get('/admin/users').expect(403);

    const again = (await as(root).put(`/admin/users/${promoted.id}/role`, { role: 'SUPER_ADMIN' }).expect(200)).body.data;
    expect(again.roles).toEqual(['SUPER_ADMIN']);
    await as(root).put(`/admin/users/${promoted.id}/role`, { role: 'STUDENT' }).expect(200);
    await as(root).put(`/admin/users/${superId}/role`, { role: 'STUDENT' }).expect(403);
    await as(root).patch(`/admin/users/${superId}/status`, { status: 'SUSPENDED' }).expect(403);
  });

  it('resets a password only through a link sent to the account holder, ending their sessions', async () => {
    const user = await invitedAndActive('reset', 'TUTOR');
    const res = await as(root).post(`/admin/users/${user.id}/reset-password`).expect(201);
    expect(res.body.data).toEqual({ delivery: 'NOT_CONFIGURED' });
    const token = linkToken(email('reset'));
    await as(user.token).get('/identity/me').expect(200);

    await setPassword(token, 'Changed-Passw0rd!x').expect(200);
    await as(user.token).get('/identity/me').expect(401);
    await login(email('reset')).expect(401);
    await tokenFor(email('reset'), 'Changed-Passw0rd!x');
    await setPassword(token, 'Third-Passw0rd!xx').expect(400);
  });

  it('blocks a deactivated account at once, voids its links, and keeps its records', async () => {
    const user = await invitedAndActive('off', 'STUDENT');
    await as(root).post(`/admin/users/${user.id}/reset-password`).expect(201);
    const token = linkToken(email('off'));

    await as(root).patch(`/admin/users/${user.id}/status`, { status: 'SUSPENDED', reason: 'test' }).expect(200);
    await as(user.token).get('/identity/me').expect(401);
    await login(email('off')).expect(403);
    await setPassword(token, 'Changed-Passw0rd!x').expect(400);
    expect(await prisma.studentProfile.count({ where: { userId: user.id } })).toBe(1);

    await as(root).patch(`/admin/users/${user.id}/status`, { status: 'ACTIVE' }).expect(200);
    await setPassword(token, 'Changed-Passw0rd!x').expect(400);
    await tokenFor(email('off'));
    await as(root).post(`/admin/users/${user.id}/revoke-sessions`).expect(201);
  });

  it('handles an invitation that must be resent or corrected', async () => {
    const { user } = await create(root, 'typo', 'PARENT');
    const first = linkToken(email('typo'));
    // An account with no password cannot simply be switched on.
    await as(root).patch(`/admin/users/${user.id}/status`, { status: 'ACTIVE' }).expect(400);
    await as(root).post(`/admin/users/${user.id}/reset-password`).expect(400);

    await as(root).patch(`/admin/users/${user.id}`, { email: email('fixed') }).expect(200);
    await setPassword(first).expect(400);
    await as(root).post(`/admin/users/${user.id}/invite`).expect(201);
    await setPassword(linkToken(email('fixed'))).expect(200);
    await as(root).patch(`/admin/users/${user.id}`, { email: email('again') }).expect(400);
  });

  it('records who did what, without secrets, and pages and filters the list', async () => {
    const { user } = await create(root, 'audit', 'TUTOR');
    const rows = (await as(root).get(`/admin/users/${user.id}/audit-logs`).expect(200)).body.data as { action: string; actorUserId: string }[];
    expect(rows.map((r) => r.action).sort()).toEqual(['INVITATION_SENT', 'USER_CREATED']);
    expect(rows.every((r) => r.actorUserId === superId)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain(linkToken(email('audit')));
    expect(JSON.stringify(rows)).not.toMatch(/token|argon2|Passw0rd/i);

    const list = async (q: string) => (await as(root).get(`/admin/users?${q}`).expect(200)).body.data as { email: string; accountStatus: string; roles: string[] }[];
    expect((await list(`query=${run}&group=pending`)).every((u) => u.accountStatus === 'PENDING')).toBe(true);
    expect((await list(`query=${run}&group=tutors`)).every((u) => u.roles.includes('TUTOR'))).toBe(true);
    const one = await list(`query=${run}&limit=1`);
    const two = await list(`query=${run}&limit=1&offset=1`);
    expect(one).toHaveLength(1);
    expect(two[0].email).not.toBe(one[0].email);
    await as(root).get('/admin/users?limit=5000').expect(400);
    await as(root).get('/admin/users/not-a-uuid').expect(400);
    await as(root).get('/admin/users/00000000-0000-4000-8000-000000000000').expect(404);
  });
});
