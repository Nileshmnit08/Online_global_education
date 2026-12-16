/**
 * Every authenticated request is checked by one database read (EDU-PERF-001), so what it reports must match the
 * four reads it replaced: a role counts only while active and unexpired, a deleted user is absent, and a revoked
 * or expired session is reported as such. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL.
 */
import { PrismaService } from '../../../database/prisma.service';
import { IdentityRepository } from '../identity.repository';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('authenticating a request reads session, user and live roles together (real database)', () => {
  let prisma: PrismaService;
  let repo: IdentityRepository;
  const run = `ac-${Date.now().toString(36)}`;
  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new IdentityRepository(prisma);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  const account = async (name: string) => {
    const userId = await id(`insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`, `${run}-${name}@example.test`);
    const sessionId = await id(`insert into user_sessions (user_id, refresh_token_hash, expires_at) values ($1::uuid,'h', now() + interval '1 day') returning id::text`, userId);
    return { userId, sessionId };
  };
  const grant = (userId: string, code: string, status = 'ACTIVE', expires = 'null') =>
    exec(`insert into user_roles (user_id, role_id, status, expires_at) select $1::uuid, id, $3, ${expires} from roles where code = $2`, userId, code, status);

  it('reports the same user, session and live roles as the separate reads', async () => {
    const { userId, sessionId } = await account('live');
    await grant(userId, 'TUTOR');
    await grant(userId, 'STUDENT', 'ACTIVE', `now() + interval '1 day'`);

    const ctx = await repo.findAuthContext(sessionId, userId);
    const user = await repo.findUserById(userId);
    const session = await repo.findSessionById(sessionId);
    expect(ctx.user).toMatchObject({ id: userId, email: user!.email, mobileNumber: user!.mobileNumber, accountStatus: user!.accountStatus, securityVersion: user!.securityVersion });
    expect([...ctx.user!.roles].sort()).toEqual([...user!.roles].sort());
    expect(ctx.session).toMatchObject({ id: sessionId, revokedAt: null });
    expect(ctx.session!.expiresAt.getTime()).toBe(session!.expiresAt.getTime());
  });

  it('leaves out roles that are revoked or expired, as the account rules do', async () => {
    const { userId, sessionId } = await account('stale');
    await grant(userId, 'TUTOR');
    await grant(userId, 'STUDENT', 'REVOKED');
    await grant(userId, 'PARENT', 'ACTIVE', `now() - interval '1 day'`);
    const ctx = await repo.findAuthContext(sessionId, userId);
    expect(ctx.user!.roles).toEqual(['TUTOR']);
    expect((await repo.findUserById(userId))!.roles).toEqual(['TUTOR']);
  });

  it('reports a revoked session, a missing session and a deleted or unknown user as such', async () => {
    const { userId, sessionId } = await account('gone');
    await exec(`update user_sessions set revoked_at = now() where id = $1::uuid`, sessionId);
    expect((await repo.findAuthContext(sessionId, userId)).session?.revokedAt).toBeInstanceOf(Date);

    const none = '00000000-0000-4000-8000-000000000000';
    expect(await repo.findAuthContext(none, userId)).toMatchObject({ session: null, user: { id: userId } });
    expect(await repo.findAuthContext(sessionId, none)).toMatchObject({ user: null });

    await exec(`update users set deleted_at = now() where id = $1::uuid`, userId);
    expect((await repo.findAuthContext(sessionId, userId)).user).toBeNull();
    expect(await repo.findUserById(userId)).toBeNull();
  });

  it('reports an account that is not active so the guard can refuse it', async () => {
    const { userId, sessionId } = await account('suspended');
    await exec(`update users set account_status = 'SUSPENDED' where id = $1::uuid`, userId);
    expect((await repo.findAuthContext(sessionId, userId)).user?.accountStatus).toBe('SUSPENDED');
  });
});
