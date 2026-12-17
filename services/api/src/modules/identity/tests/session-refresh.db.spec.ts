/**
 * EDU-AUTH-PERF-001: session refresh, user lookups and permission checks each read the database once. What they
 * answer must match the multi-read versions they replaced: same user and live roles, same permissions, and the
 * same refusals (revoked, expired, reused token, inactive or deleted account). Runs only when TEST_DATABASE_URL
 * points at a LOCAL throwaway PostgreSQL.
 */
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service';
import { isLiveRole } from '../../authorization/account-access';
import { AuthorizationRepository } from '../../authorization/authorization.repository';
import { PermissionService } from '../../authorization/permission.service';
import { IdentityRepository } from '../identity.repository';
import { IdentityService } from '../identity.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('session refresh and access checks in one read each (real database)', () => {
  let prisma: PrismaService;
  let repo: IdentityRepository;
  let service: IdentityService;
  let jwt: JwtService;
  const run = `sr-${Date.now().toString(36)}`;
  const meta = { ipAddress: '127.0.0.1', userAgent: 'SessionRefreshSpec/1.0' };
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const one = async <T>(sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<T[]>(sql, ...args))[0];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new IdentityRepository(prisma);
    jwt = new JwtService({});
    service = new IdentityService(repo, jwt, new ConfigService({
      JWT_ACCESS_SECRET: 'session-refresh-spec-access-secret-0123456789',
      JWT_ACCESS_TTL_SECONDS: 900,
      JWT_REFRESH_SECRET: 'session-refresh-spec-refresh-secret-0123456789',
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
    const sid = (jwt.decode(res.refreshToken) as { sid: string }).sid;
    return { ...res, email, sid, userId: res.user.id };
  };
  const events = (userId: string, type: string) =>
    one<{ n: number }>(`select count(*)::int as n from authentication_events where user_id = $1::uuid and event_type = $2`, userId, type).then((r) => r.n);
  const storedHash = (sid: string) => one<{ h: string }>(`select refresh_token_hash as h from user_sessions where id = $1::uuid`, sid).then((r) => r.h);

  it('rotates the session, records the refresh once and issues tokens for the live roles', async () => {
    const a = await signUp();
    const before = await storedHash(a.sid);
    const res = await service.refresh(a.refreshToken, meta);

    expect(res.refreshToken).not.toBe(a.refreshToken);
    expect(await storedHash(a.sid)).not.toBe(before);
    expect(res.user).toMatchObject({ id: a.userId, accountStatus: 'ACTIVE', roles: ['STUDENT'] });
    const access = jwt.decode(res.accessToken) as { sub: string; sid: string; roles: string[]; sv: number; type: string };
    expect(access).toMatchObject({ sub: a.userId, sid: a.sid, roles: ['STUDENT'], sv: 1, type: 'access' });
    expect(jwt.decode(res.refreshToken)).toMatchObject({ sub: a.userId, sid: a.sid, type: 'refresh' });

    const event = await one<{ ip: string; info: { userAgent: string; sessionId: string } }>(
      `select host(ip_address) as ip, device_information as info from authentication_events where user_id = $1::uuid and event_type = 'TOKEN_REFRESHED'`, a.userId);
    expect(event).toEqual({ ip: '127.0.0.1', info: { userAgent: meta.userAgent, sessionId: a.sid } });

    // The new token works in turn.
    await expect(service.refresh(res.refreshToken, meta)).resolves.toMatchObject({ user: { id: a.userId } });
    expect(await events(a.userId, 'TOKEN_REFRESHED')).toBe(2);
  });

  it('treats a token that was already rotated away as reuse: every session of the user is revoked', async () => {
    const a = await signUp();
    const other = await service.login({ identifier: a.email, password: 'Spec-Password#2026' }, meta);
    await service.refresh(a.refreshToken, meta);

    await expect(service.refresh(a.refreshToken, meta)).rejects.toThrow('Refresh token reuse detected; all sessions revoked');
    expect(await events(a.userId, 'REFRESH_TOKEN_REUSE_DETECTED')).toBe(1);
    const live = await one<{ n: number }>(`select count(*)::int as n from user_sessions where user_id = $1::uuid and revoked_at is null`, a.userId);
    expect(live.n).toBe(0);
    await expect(service.refresh(other.refreshToken, meta)).rejects.toThrow('Session is revoked or expired');
  });

  it('refuses a revoked or expired session without rotating it or recording a refresh', async () => {
    const revoked = await signUp();
    await exec(`update user_sessions set revoked_at = now() where id = $1::uuid`, revoked.sid);
    const expired = await signUp();
    await exec(`update user_sessions set expires_at = now() - interval '1 second' where id = $1::uuid`, expired.sid);

    for (const s of [revoked, expired]) {
      const hash = await storedHash(s.sid);
      await expect(service.refresh(s.refreshToken, meta)).rejects.toThrow('Session is revoked or expired');
      expect(await storedHash(s.sid)).toBe(hash);
      expect(await events(s.userId, 'TOKEN_REFRESHED')).toBe(0);
    }
  });

  it('refuses a suspended or deleted account and leaves its session as it was', async () => {
    const suspended = await signUp();
    await exec(`update users set account_status = 'SUSPENDED' where id = $1::uuid`, suspended.userId);
    const deleted = await signUp();
    await exec(`update users set deleted_at = now() where id = $1::uuid`, deleted.userId);

    for (const s of [suspended, deleted]) {
      const hash = await storedHash(s.sid);
      await expect(service.refresh(s.refreshToken, meta)).rejects.toThrow('Account is inactive or unavailable');
      expect(await storedHash(s.sid)).toBe(hash);
      expect(await events(s.userId, 'TOKEN_REFRESHED')).toBe(0);
    }
  });

  it('lets only one of two refreshes that present the same token succeed', async () => {
    const a = await signUp();
    const results = await Promise.allSettled([service.refresh(a.refreshToken, meta), service.refresh(a.refreshToken, meta)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(UnauthorizedException);
  });

  it('refuses tokens that are not refresh tokens for this server', async () => {
    const a = await signUp();
    await expect(service.refresh(a.accessToken, meta)).rejects.toThrow(UnauthorizedException);
    await expect(service.refresh('not-a-token', meta)).rejects.toThrow('Invalid or expired refresh token');
  });

  describe('user lookups', () => {
    /** The lookup as it was: the user with every role assignment, filtered by the account rules. */
    const previous = async (where: { id?: string; normalizedEmail?: string; normalizedMobile?: string }) => {
      const row = await prisma.user.findFirst({ where: { ...where, deletedAt: null }, include: { userRoles: { include: { role: true } } } });
      if (!row) return null;
      const { userRoles, deletedAt: _deleted, passwordChangedAt: _changed, ...rest } = row;
      return { ...rest, roles: userRoles.filter((ur) => isLiveRole(ur)).map((ur) => ur.role.code).sort() };
    };
    const sorted = <T extends { roles: string[] } | null>(u: T) => (u ? { ...u, roles: [...u.roles].sort() } : u);

    it('return the same user and live roles by id, email and mobile number', async () => {
      const a = await signUp();
      const mobile = `+9199${Date.now().toString().slice(-8)}`;
      await exec(`update users set mobile_number = $2, normalized_mobile = $2, email_verified_at = now() where id = $1::uuid`, a.userId, mobile);
      const grant = (code: string, status: string, expires: string) =>
        exec(`insert into user_roles (user_id, role_id, status, expires_at) select $1::uuid, id, $3, ${expires} from roles where code = $2`, a.userId, code, status);
      await grant('TUTOR', 'ACTIVE', `now() + interval '1 day'`);
      await grant('PARENT', 'REVOKED', 'null');
      await grant('ACADEMIC_ADMIN', 'ACTIVE', `now() - interval '1 day'`);

      const expected = await previous({ id: a.userId });
      expect(expected!.roles).toEqual(['STUDENT', 'TUTOR']);
      expect(sorted(await repo.findUserById(a.userId))).toEqual(expected);
      expect(sorted(await repo.findUserByNormalizedEmail(a.email))).toEqual(expected);
      expect(sorted(await repo.findUserByNormalizedMobile(mobile))).toEqual(expected);
    });

    it('do not return a deleted or unknown user', async () => {
      const a = await signUp();
      await exec(`update users set deleted_at = now() where id = $1::uuid`, a.userId);
      expect(await repo.findUserById(a.userId)).toBeNull();
      expect(await repo.findUserByNormalizedEmail(a.email)).toBeNull();
      expect(await repo.findUserById('00000000-0000-4000-8000-000000000000')).toBeNull();
    });
  });

  describe('permission checks', () => {
    /** The permission computation as it was: live assignments, matched against the full role listing. */
    const previous = async (authz: AuthorizationRepository, userId: string, roleKey: string | null) => {
      const rows = await prisma.userRole.findMany({ where: { userId }, include: { role: true } });
      const live = rows.filter((a) => isLiveRole(a) && (!roleKey || a.role.code === roleKey));
      const roles = await authz.listRoles();
      const codes = new Set<string>();
      for (const a of live) {
        const role = roles.find((r) => r.id === a.roleId);
        if (role?.isActive) for (const p of role.permissions ?? []) codes.add(p);
      }
      return [...codes].sort();
    };

    it('give the same permissions as before, for all roles and for one named role', async () => {
      const authz = new AuthorizationRepository(prisma);
      const a = await signUp();
      const grant = (code: string, status: string, expires: string) =>
        exec(`insert into user_roles (user_id, role_id, status, expires_at) select $1::uuid, id, $3, ${expires} from roles where code = $2`, a.userId, code, status);
      await grant('ACADEMIC_ADMIN', 'ACTIVE', 'null');
      await grant('OPERATIONS_ADMIN', 'REVOKED', 'null');
      await grant('PLATFORM_ADMIN', 'ACTIVE', `now() - interval '1 day'`);
      // An inactive role grants nothing even though it has permissions and a live assignment.
      const inactive = await one<{ id: string }>(
        `insert into roles (code, name, is_active, updated_at) values ($1, $1, false, now()) returning id::text`, `${run.toUpperCase()}_OFF`);
      await exec(`insert into role_permissions (role_id, permission_id) select $1::uuid, id from permissions where code not in (
        select p.code from permissions p join role_permissions rp on rp.permission_id = p.id join roles r on r.id = rp.role_id where r.code = 'ACADEMIC_ADMIN') limit 3`, inactive.id);
      await exec(`insert into user_roles (user_id, role_id) values ($1::uuid, $2::uuid)`, a.userId, inactive.id);

      const all = await previous(authz, a.userId, null);
      expect(all.length).toBeGreaterThan(0);
      expect(await authz.getEffectivePermissionCodes(a.userId, null)).toEqual(all);
      expect(await authz.getEffectivePermissionCodes(a.userId, 'ACADEMIC_ADMIN')).toEqual(await previous(authz, a.userId, 'ACADEMIC_ADMIN'));
      expect(await authz.getEffectivePermissionCodes(a.userId, 'OPERATIONS_ADMIN')).toEqual([]);
      expect(await authz.getEffectivePermissionCodes('00000000-0000-4000-8000-000000000000', null)).toEqual([]);

      const permissions = new PermissionService(authz);
      expect([...(await permissions.getEffectivePermissions(a.userId))].sort()).toEqual(all);
    });

    it('list role assignments as before, newest first', async () => {
      const authz = new AuthorizationRepository(prisma);
      const a = await signUp();
      await exec(`insert into user_roles (user_id, role_id, assigned_at, expires_at) select $1::uuid, id, now() + interval '1 minute', now() + interval '1 day' from roles where code = 'TUTOR'`, a.userId);
      const rows = await prisma.userRole.findMany({ where: { userId: a.userId }, include: { role: true }, orderBy: { assignedAt: 'desc' } });
      expect(await authz.getUserRoles(a.userId)).toEqual(rows.map((ur) => ({
        id: ur.id, userId: ur.userId, roleId: ur.roleId, roleKey: ur.role.code, roleName: ur.role.name, scopeType: ur.scopeType,
        institutionId: ur.institutionId, organisationId: ur.organisationId, status: ur.status, expiresAt: ur.expiresAt,
        assignedAt: ur.assignedAt, assignedBy: ur.assignedBy,
      })));
    });
  });
});
