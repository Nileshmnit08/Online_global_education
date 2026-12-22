/**
 * EDU-PLATFORM-UX-002: logout revokes the session and writes its audit event in one statement. Runs only when
 * TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL (never the live database).
 */
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service';
import { IdentityRepository } from '../identity.repository';
import { IdentityService } from '../identity.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('logout: revoke and audit in one statement (real database)', () => {
  let prisma: PrismaService;
  let repo: IdentityRepository;
  let service: IdentityService;
  let jwt: JwtService;
  const run = `lo-${Date.now().toString(36)}`;
  const meta = { ipAddress: '127.0.0.1', userAgent: 'LogoutSpec/1.0' };
  const one = async <T>(sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<T[]>(sql, ...args))[0];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new IdentityRepository(prisma);
    jwt = new JwtService({});
    service = new IdentityService(repo, jwt, new ConfigService({
      JWT_ACCESS_SECRET: 'logout-spec-access-secret-0123456789012345',
      JWT_ACCESS_TTL_SECONDS: 900,
      JWT_REFRESH_SECRET: 'logout-spec-refresh-secret-0123456789012345',
      JWT_REFRESH_TTL_SECONDS: 1209600,
    }));
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  let n = 0;
  const signUp = async () => {
    const email = `${run}-${++n}@example.test`;
    const res = await service.register({ email, password: 'Spec-Password#2026', role: 'STUDENT' }, meta);
    return { userId: res.user.id, sid: (jwt.decode(res.refreshToken) as { sid: string }).sid, refreshToken: res.refreshToken };
  };
  const auth = (u: { userId: string; sid: string }) => ({ userId: u.userId, sessionId: u.sid, roles: ['STUDENT'], email: null, mobileNumber: null });
  const revokedAt = (sid: string) => one<{ r: Date | null }>('select revoked_at as r from user_sessions where id = $1::uuid', sid).then((x) => x.r);
  const logouts = (userId: string) =>
    one<{ n: number }>(`select count(*)::int as n from authentication_events where user_id = $1::uuid and event_type = 'LOGOUT'`, userId).then((x) => x.n);

  it('revokes the session and records exactly one LOGOUT event', async () => {
    const a = await signUp();
    expect(await revokedAt(a.sid)).toBeNull();
    await service.logout(auth(a), meta);
    expect(await revokedAt(a.sid)).not.toBeNull();
    expect(await logouts(a.userId)).toBe(1);
    const ev = await one<{ ip: string; d: { sessionId: string } }>(`select host(ip_address) as ip, device_information as d from authentication_events where user_id = $1::uuid and event_type = 'LOGOUT'`, a.userId);
    expect(ev.ip).toBe('127.0.0.1');
    expect(ev.d.sessionId).toBe(a.sid);
  });

  it('the session context is refused afterwards and the refresh token no longer works', async () => {
    const a = await signUp();
    await service.logout(auth(a), meta);
    const ctx = await repo.findAuthContext(a.sid, a.userId);
    expect(ctx.session?.revokedAt).not.toBeNull();
    await expect(service.refresh(a.refreshToken, meta)).rejects.toThrow();
  });

  it('a repeat is harmless: the session stays revoked, its first revocation time is kept, the repeat is audited', async () => {
    const a = await signUp();
    await service.logout(auth(a), meta);
    const first = await revokedAt(a.sid);
    await service.logout(auth(a), meta);
    expect((await revokedAt(a.sid))?.getTime()).toBe(first?.getTime());
    expect(await logouts(a.userId)).toBe(2);
  });

  it("never touches another user's session or events", async () => {
    const a = await signUp();
    const b = await signUp();
    await service.logout(auth(a), meta);
    expect(await revokedAt(b.sid)).toBeNull();
    expect(await logouts(b.userId)).toBe(0);
  });

  it('is atomic: if the audit row cannot be written the session is not revoked either', async () => {
    const a = await signUp();
    await expect(
      repo.revokeSessionAndRecordEvent(a.sid, { userId: a.userId, eventType: 'LOGOUT', ipAddress: 'not-an-ip', deviceInformation: {} }),
    ).rejects.toThrow();
    expect(await revokedAt(a.sid)).toBeNull();
    expect(await logouts(a.userId)).toBe(0);
  });
});
