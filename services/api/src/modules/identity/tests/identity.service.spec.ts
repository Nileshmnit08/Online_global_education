import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  normalizeEmail,
  normalizeMobile,
} from '../../../common/validators/identifier.normalizer';
import { IdentityService } from '../identity.service';
import { InMemoryIdentityRepository } from './in-memory-identity.repository';

describe('IdentityService (Unit Tests)', () => {
  let service: IdentityService;
  let repo: InMemoryIdentityRepository;
  let jwtService: JwtService;

  const meta = { ipAddress: '127.0.0.1', userAgent: 'JestTest/1.0' };

  beforeEach(() => {
    repo = new InMemoryIdentityRepository();
    jwtService = new JwtService({});
    const config = new ConfigService({
      JWT_ACCESS_SECRET: 'test-access-secret-at-least-32-chars',
      JWT_ACCESS_TTL_SECONDS: 900,
      JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-32-chars',
      JWT_REFRESH_TTL_SECONDS: 1209600,
    });
    service = new IdentityService(repo, jwtService, config);
  });

  it('normalizes email and mobile numbers consistently', () => {
    expect(normalizeEmail('  Student.User@Example.COM  ')).toBe('student.user@example.com');
    expect(normalizeMobile(' +91 (987) 654-3210 ')).toBe('+919876543210');
  });

  it('registers a user, hashes password with Argon2id, and issues tokens', async () => {
    const res = await service.register(
      {
        email: '  Alice@Example.com ',
        mobileNumber: '+91 98765 43210',
        password: 'StrongPassword#123',
        role: 'STUDENT',
      },
      meta,
    );

    expect(res.accessToken).toBeDefined();
    expect(res.refreshToken).toBeDefined();
    expect(res.user.email).toBe('Alice@Example.com');
    expect(res.user.roles).toEqual(['STUDENT']);
    expect((res.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
    expect(repo.users[0].passwordHash).toMatch(/^\$argon2id\$/);
    expect(repo.users[0].normalizedEmail).toBe('alice@example.com');
    expect(repo.users[0].normalizedMobile).toBe('+919876543210');
  });

  it('rejects duplicate email and privilege-escalating roles', async () => {
    await service.register(
      { email: 'dup@example.com', password: 'StrongPassword#123', role: 'STUDENT' },
      meta,
    );

    await expect(
      service.register(
        { email: 'DUP@example.com', password: 'StrongPassword#123', role: 'STUDENT' },
        meta,
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.register(
        { email: 'admin@example.com', password: 'StrongPassword#123', role: 'SUPER_ADMIN' },
        meta,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('validates login credentials without account enumeration', async () => {
    await service.register(
      { email: 'bob@example.com', password: 'StrongPassword#123', role: 'TUTOR' },
      meta,
    );

    await expect(
      service.login({ identifier: 'unknown@example.com', password: 'Wrong' }, meta),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      service.login({ identifier: 'bob@example.com', password: 'WrongPassword' }, meta),
    ).rejects.toThrow(UnauthorizedException);

    const loginRes = await service.login(
      { identifier: 'BOB@example.com', password: 'StrongPassword#123' },
      meta,
    );
    expect(loginRes.user.roles).toEqual(['TUTOR']);
  });

  it('rotates refresh tokens and revokes all sessions on reuse detection', async () => {
    const reg = await service.register(
      { email: 'rot@example.com', password: 'StrongPassword#123', role: 'PARENT' },
      meta,
    );

    // Ensure distinct iat/jti and rotate
    const rotated = await service.refresh(reg.refreshToken, meta);
    expect(rotated.refreshToken).not.toBe(reg.refreshToken);

    // Reusing old refresh token must fail and revoke all sessions
    await expect(service.refresh(reg.refreshToken, meta)).rejects.toThrow(UnauthorizedException);
    expect(repo.sessions.every((s) => s.revokedAt !== null)).toBe(true);
    expect(repo.events.some((e) => e.eventType === 'REFRESH_TOKEN_REUSE_DETECTED')).toBe(true);
  });

  it('revokes single session on logout and all sessions on logoutAll', async () => {
    const reg = await service.register(
      { email: 'sess@example.com', password: 'StrongPassword#123', role: 'STUDENT' },
      meta,
    );
    const login2 = await service.login(
      { identifier: 'sess@example.com', password: 'StrongPassword#123' },
      meta,
    );
    expect(repo.sessions).toHaveLength(2);

    const payload1 = jwtService.decode(reg.accessToken) as { sub: string; sid: string };
    await service.logout(
      { userId: payload1.sub, sessionId: payload1.sid, roles: ['STUDENT'], email: 'sess@example.com', mobileNumber: null },
      meta,
    );
    expect(repo.sessions[0].revokedAt).not.toBeNull();
    expect(repo.sessions[1].revokedAt).toBeNull();

    const payload2 = jwtService.decode(login2.accessToken) as { sub: string; sid: string };
    await service.logoutAll(
      { userId: payload2.sub, sessionId: payload2.sid, roles: ['STUDENT'], email: 'sess@example.com', mobileNumber: null },
      meta,
    );
    expect(repo.sessions.every((s) => s.revokedAt !== null)).toBe(true);
  });
});
