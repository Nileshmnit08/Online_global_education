import { ConflictException, ForbiddenException, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createSign, generateKeyPairSync } from 'crypto';
import type { Request, Response } from 'express';
import { GoogleOAuthService, GoogleOAuthStageError } from '../google-oauth.service';
import { IdentityController } from '../identity.controller';
import { IdentityService } from '../identity.service';
import { InMemoryIdentityRepository } from './in-memory-identity.repository';

const OWNER_CLIENT_ID =
  '791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com';

function signRs256Jwt(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  kid: string,
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${body}`);
  signer.end();
  const sig = signer.sign(privateKeyPem).toString('base64url');
  return `${header}.${body}.${sig}`;
}

describe('GoogleOAuthService & IdentityService Google Flow (EDU-AUTH-GOOGLE-002)', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>), kid: 'test-kid-1', use: 'sig', alg: 'RS256' };
  const privatePem = privateKey.export({ format: 'pem', type: 'pkcs8' }) as string;

  let configService: ConfigService;
  let jwtService: JwtService;
  let googleOAuth: GoogleOAuthService;
  let identityRepo: InMemoryIdentityRepository;
  let identityService: IdentityService;

  const originalFetch = global.fetch;

  beforeEach(() => {
    configService = new ConfigService({
      GOOGLE_CLIENT_ID: OWNER_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 'test-google-secret',
      GOOGLE_CALLBACK_URL: 'http://localhost:3001/api/v1/identity/google/callback',
      JWT_ACCESS_SECRET: 'test-access-secret-32-characters-min',
      JWT_REFRESH_SECRET: 'test-refresh-secret-32-characters-min',
      PUBLIC_WEB_URL: 'http://localhost:3001',
    });
    jwtService = new JwtService();
    googleOAuth = new GoogleOAuthService(configService, jwtService);
    identityRepo = new InMemoryIdentityRepository();
    identityService = new IdentityService(identityRepo, jwtService, configService, googleOAuth);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('generates PKCE S256 authorization URL with exact owner Client ID and verifies state cookie', () => {
    const { url, stateCookieToken } = googleOAuth.createAuthorizationRequest({
      mode: 'register',
      role: 'TUTOR',
      next: '/tutor/dashboard',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('client_id')).toBe(OWNER_CLIENT_ID);
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('redirect_uri')).toBe('http://localhost:3001/api/v1/identity/google/callback');
    const state = parsed.searchParams.get('state')!;
    const verified = googleOAuth.verifyStateCookie(stateCookieToken, state);
    expect(verified.role).toBe('TUTOR');
    expect(verified.next).toBe('/tutor/dashboard');
    expect(() => googleOAuth.verifyStateCookie(stateCookieToken, 'wrong-state')).toThrow(UnauthorizedException);
  });

  it('ignores non-self-registerable roles such as SUPER_ADMIN', () => {
    const { url, stateCookieToken } = googleOAuth.createAuthorizationRequest({
      mode: 'register',
      role: 'SUPER_ADMIN',
    });
    const state = new URL(url).searchParams.get('state')!;
    expect(googleOAuth.verifyStateCookie(stateCookieToken, state).role).toBe('STUDENT');
  });

  it('validates RS256 ID token signature and rejects invalid iss, aud, exp, nonce, or unverified email', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      headers: new Headers({ 'cache-control': 'max-age=300' }),
      json: async () => ({ keys: [jwk] }),
    })) as unknown as typeof fetch;

    const baseClaims = {
      iss: 'https://accounts.google.com',
      aud: OWNER_CLIENT_ID,
      sub: 'google-sub-123',
      email: 'student@example.test',
      email_verified: true,
      nonce: 'nonce-1',
      exp: Math.floor(Date.now() / 1000) + 300,
      given_name: 'Aarav',
      family_name: 'Sharma',
    };

    const valid = signRs256Jwt(baseClaims, privatePem, 'test-kid-1');
    const verified = await googleOAuth.verifyIdToken(valid, 'nonce-1');
    expect(verified.sub).toBe('google-sub-123');
    expect(verified.firstName).toBe('Aarav');

    await expect(googleOAuth.verifyIdToken(signRs256Jwt({ ...baseClaims, iss: 'https://evil.example' }, privatePem, 'test-kid-1'), 'nonce-1')).rejects.toThrow(UnauthorizedException);
    await expect(googleOAuth.verifyIdToken(signRs256Jwt({ ...baseClaims, aud: 'other-client' }, privatePem, 'test-kid-1'), 'nonce-1')).rejects.toThrow(UnauthorizedException);
    await expect(googleOAuth.verifyIdToken(signRs256Jwt({ ...baseClaims, exp: 1000 }, privatePem, 'test-kid-1'), 'nonce-1')).rejects.toThrow(UnauthorizedException);
    await expect(googleOAuth.verifyIdToken(valid, 'wrong-nonce')).rejects.toThrow(UnauthorizedException);
    await expect(googleOAuth.verifyIdToken(signRs256Jwt({ ...baseClaims, email_verified: false }, privatePem, 'test-kid-1'), 'nonce-1')).rejects.toThrow(UnauthorizedException);
  });

  it('handles new Google user, existing linked Google user, and existing email account without silent merge', async () => {
    const { url, stateCookieToken } = googleOAuth.createAuthorizationRequest({ mode: 'register', role: 'STUDENT' });
    const state = new URL(url).searchParams.get('state')!;
    const { nonce } = googleOAuth.verifyStateCookie(stateCookieToken, state);

    const makeIdToken = (sub: string, email: string) =>
      signRs256Jwt(
        {
          iss: 'https://accounts.google.com',
          aud: OWNER_CLIENT_ID,
          sub,
          email,
          email_verified: true,
          nonce,
          exp: Math.floor(Date.now() / 1000) + 300,
          given_name: 'Aarav',
        },
        privatePem,
        'test-kid-1',
      );

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target.includes('oauth2.googleapis.com/token')) {
        return { ok: true, json: async () => ({ id_token: makeIdToken('sub-new', 'newuser@example.test') }) };
      }
      return { ok: true, headers: new Headers(), json: async () => ({ keys: [jwk] }) };
    }) as unknown as typeof fetch;

    // Case C: New Google user
    const reg = await identityService.completeGoogleCallback(
      { code: 'auth-code-1', state },
      stateCookieToken,
      { ipAddress: '127.0.0.1', userAgent: 'jest' },
    );
    expect(reg.outcome).toBe('authenticated');
    if (reg.outcome === 'authenticated') {
      expect(reg.isNewUser).toBe(true);
      expect(reg.auth.user.roles).toEqual(['STUDENT']);
    }

    // Case A: Existing Google-linked user logs in without duplicate user
    const { url: url2, stateCookieToken: cookie2 } = googleOAuth.createAuthorizationRequest({ mode: 'login' });
    const state2 = new URL(url2).searchParams.get('state')!;
    const nonce2 = googleOAuth.verifyStateCookie(cookie2, state2).nonce;
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target.includes('oauth2.googleapis.com/token')) {
        return {
          ok: true,
          json: async () => ({
            id_token: signRs256Jwt(
              {
                iss: 'https://accounts.google.com',
                aud: OWNER_CLIENT_ID,
                sub: 'sub-new',
                email: 'newuser@example.test',
                email_verified: true,
                nonce: nonce2,
                exp: Math.floor(Date.now() / 1000) + 300,
              },
              privatePem,
              'test-kid-1',
            ),
          }),
        };
      }
      return { ok: true, headers: new Headers(), json: async () => ({ keys: [jwk] }) };
    }) as unknown as typeof fetch;

    const loginRes = await identityService.completeGoogleCallback(
      { code: 'auth-code-2', state: state2 },
      cookie2,
      { ipAddress: '127.0.0.1', userAgent: 'jest' },
    );
    expect(loginRes.outcome).toBe('authenticated');
    if (loginRes.outcome === 'authenticated') {
      expect(loginRes.isNewUser).toBe(false);
    }
    expect(identityRepo.users).toHaveLength(1);

    // Case B: Existing email/password user -> link_required, never auto-merged
    const existingPwUser = await identityRepo.createUserWithRoles({
      email: 'existing@example.test',
      normalizedEmail: 'existing@example.test',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'argon2-hash',
      roleCodes: ['PARENT'],
    });

    const { url: url3, stateCookieToken: cookie3 } = googleOAuth.createAuthorizationRequest({ mode: 'login' });
    const state3 = new URL(url3).searchParams.get('state')!;
    const nonce3 = googleOAuth.verifyStateCookie(cookie3, state3).nonce;
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target.includes('oauth2.googleapis.com/token')) {
        return {
          ok: true,
          json: async () => ({
            id_token: signRs256Jwt(
              {
                iss: 'https://accounts.google.com',
                aud: OWNER_CLIENT_ID,
                sub: 'sub-existing-email',
                email: 'existing@example.test',
                email_verified: true,
                nonce: nonce3,
                exp: Math.floor(Date.now() / 1000) + 300,
              },
              privatePem,
              'test-kid-1',
            ),
          }),
        };
      }
      return { ok: true, headers: new Headers(), json: async () => ({ keys: [jwk] }) };
    }) as unknown as typeof fetch;

    const linkRequired = await identityService.completeGoogleCallback(
      { code: 'auth-code-3', state: state3 },
      cookie3,
      { ipAddress: '127.0.0.1', userAgent: 'jest' },
    );
    expect(linkRequired.outcome).toBe('link_required');
    if (linkRequired.outcome === 'link_required') {
      // Cross-user linking rejected
      await expect(
        identityService.linkGoogleAccount(
          { userId: 'different-user', sessionId: 's', roles: ['STUDENT'], email: 'other@example.test', mobileNumber: null },
          linkRequired.linkToken,
          { ipAddress: null, userAgent: null },
        ),
      ).rejects.toThrow(UnauthorizedException);

      // Owner links successfully
      const linked = await identityService.linkGoogleAccount(
        { userId: existingPwUser.id, sessionId: 's', roles: ['PARENT'], email: existingPwUser.email, mobileNumber: null },
        linkRequired.linkToken,
        { ipAddress: '127.0.0.1', userAgent: 'jest' },
      );
      expect(linked).toEqual({ linked: true, provider: 'GOOGLE' });

      // Duplicate provider identity: another user with same linkToken/sub is rejected (403/409)
      const secondUser = await identityRepo.createUserWithRoles({
        email: 'existing@example.test',
        normalizedEmail: 'existing@example.test',
        mobileNumber: null,
        normalizedMobile: null,
        passwordHash: 'argon2-hash',
        roleCodes: ['STUDENT'],
      });
      await expect(
        identityService.linkGoogleAccount(
          { userId: secondUser.id, sessionId: 's2', roles: ['STUDENT'], email: secondUser.email, mobileNumber: null },
          linkRequired.linkToken,
          { ipAddress: '127.0.0.1', userAgent: 'jest' },
        ),
      ).rejects.toThrow(ConflictException);
    }

    // Refresh rotation and logout session invalidation after Google login
    if (loginRes.outcome === 'authenticated') {
      const rotated = await identityService.refresh(loginRes.auth.refreshToken, {
        ipAddress: '127.0.0.1',
        userAgent: 'jest',
      });
      expect(rotated.accessToken).toBeTruthy();
      expect(rotated.refreshToken).not.toBe(loginRes.auth.refreshToken);

      const session = identityRepo.sessions.filter((s) => s.userId === loginRes.auth.user.id).pop()!;
      await identityService.logout(
        {
          userId: loginRes.auth.user.id,
          sessionId: session.id,
          roles: loginRes.auth.user.roles,
          email: loginRes.auth.user.email,
          mobileNumber: null,
        },
        { ipAddress: '127.0.0.1', userAgent: 'jest' },
      );
      await expect(
        identityService.refresh(rotated.refreshToken, { ipAddress: '127.0.0.1', userAgent: 'jest' }),
      ).rejects.toThrow(UnauthorizedException);
    }

    // Cancellation & suspended user handling
    const cancelRes = await identityService.completeGoogleCallback(
      { error: 'access_denied', state: state2 },
      cookie2,
      { ipAddress: '127.0.0.1', userAgent: 'jest' },
    );
    expect(cancelRes).toEqual({ outcome: 'cancelled', mode: 'login' });

    const linkedUser = identityRepo.users.find((u) => u.normalizedEmail === 'newuser@example.test')!;
    linkedUser.accountStatus = 'SUSPENDED';
    const { url: url4, stateCookieToken: cookie4 } = googleOAuth.createAuthorizationRequest({ mode: 'login' });
    const state4 = new URL(url4).searchParams.get('state')!;
    const nonce4 = googleOAuth.verifyStateCookie(cookie4, state4).nonce;
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target.includes('oauth2.googleapis.com/token')) {
        return {
          ok: true,
          json: async () => ({
            id_token: signRs256Jwt(
              {
                iss: 'https://accounts.google.com',
                aud: OWNER_CLIENT_ID,
                sub: 'sub-new',
                email: 'newuser@example.test',
                email_verified: true,
                nonce: nonce4,
                exp: Math.floor(Date.now() / 1000) + 300,
              },
              privatePem,
              'test-kid-1',
            ),
          }),
        };
      }
      return { ok: true, headers: new Headers(), json: async () => ({ keys: [jwk] }) };
    }) as unknown as typeof fetch;
    await expect(
      identityService.completeGoogleCallback(
        { code: 'auth-code-4', state: state4 },
        cookie4,
        { ipAddress: '127.0.0.1', userAgent: 'jest' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('never redirects to localhost in production and validates production callback URLs (EDU-GOOGLE-REDIRECT-002)', async () => {
    const makeService = (env: Record<string, string>) =>
      new GoogleOAuthService(new ConfigService(env), new JwtService());

    // Production with missing PUBLIC_WEB_URL and localhost first in CORS_ORIGINS
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodMissingPublic = makeService({
        CORS_ORIGINS: 'http://localhost:3001,http://127.0.0.1:3001',
        GOOGLE_CLIENT_ID: OWNER_CLIENT_ID,
        GOOGLE_CLIENT_SECRET: 'secret',
        GOOGLE_CALLBACK_URL: 'https://online-global-education-web.vercel.app/api/v1/identity/google/callback',
      });
      expect(prodMissingPublic.getPublicWebUrl()).toBe('https://online-global-education-web.vercel.app');
      expect(prodMissingPublic.isConfigured()).toBe(true);
      const prodAuth = prodMissingPublic.createAuthorizationRequest({ mode: 'login' });
      expect(new URL(prodAuth.url).searchParams.get('redirect_uri')).toBe(
        'https://online-global-education-web.vercel.app/api/v1/identity/google/callback',
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }

    // Production with localhost or http callback URL is rejected
    const prodLocalCallback = makeService({
      VERCEL_ENV: 'production',
      GOOGLE_CLIENT_ID: OWNER_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_CALLBACK_URL: 'http://localhost:3001/api/v1/identity/google/callback',
    });
    expect(prodLocalCallback.isConfigured()).toBe(false);
    expect(() => prodLocalCallback.createAuthorizationRequest({ mode: 'login' })).toThrow(
      ServiceUnavailableException,
    );

    const prodHttpCallback = makeService({
      VERCEL: '1',
      GOOGLE_CLIENT_ID: OWNER_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_CALLBACK_URL: 'http://online-global-education-web.vercel.app/api/v1/identity/google/callback',
    });
    expect(prodHttpCallback.isConfigured()).toBe(false);

    // Production OAuth not configured redirects to production /login & /register, ignoring malicious headers
    const prodUnconfigured = makeService({
      VERCEL_ENV: 'production',
      CORS_ORIGINS: 'http://localhost:3001',
    });
    const controller = new IdentityController(
      identityService,
      new ConfigService({ COOKIE_SECURE: 'true' }),
      prodUnconfigured,
    );
    const redirects: string[] = [];
    const res = {
      redirect: (url: string) => redirects.push(url),
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    } as unknown as Response;

    controller.startGoogleAuth('login', undefined, undefined, res);
    controller.startGoogleAuth('register', 'STUDENT', undefined, res);
    expect(redirects).toEqual([
      'https://online-global-education-web.vercel.app/login?google_error=not_configured',
      'https://online-global-education-web.vercel.app/register?google_error=not_configured',
    ]);

    // Malicious x-forwarded-host does not influence callback redirect
    const req = {
      headers: { 'x-forwarded-host': 'evil.attacker.test', host: 'evil.attacker.test' },
      cookies: {},
      ip: '1.2.3.4',
    } as unknown as Request;
    await controller.handleGoogleCallback(undefined, undefined, undefined, req, res);
    expect(redirects[2]).toBe('https://online-global-education-web.vercel.app/login?google_error=failed');

    // Local development preserves localhost callback
    const localDev = makeService({
      CORS_ORIGINS: 'http://localhost:3001',
      GOOGLE_CLIENT_ID: OWNER_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 'secret',
      GOOGLE_CALLBACK_URL: 'http://localhost:3001/api/v1/identity/google/callback',
    });
    expect(localDev.getPublicWebUrl()).toBe('http://localhost:3001');
    expect(localDev.isConfigured()).toBe(true);
  });

  it('logs sanitized stage diagnostics without leaking secrets, codes, or tokens (EDU-GOOGLE-CALLBACK-002)', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    try {
      // Whitespace/newline warning on secret without printing secret value
      const dirtySecret = 'secret-with-newline\n';
      const dirtySvc = new GoogleOAuthService(
        new ConfigService({
          GOOGLE_CLIENT_ID: OWNER_CLIENT_ID,
          GOOGLE_CLIENT_SECRET: dirtySecret,
          GOOGLE_CALLBACK_URL: 'http://localhost:3001/api/v1/identity/google/callback',
        }),
        jwtService,
      );
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('GOOGLE_CLIENT_SECRET'));
      expect(warnSpy.mock.calls.flat().join(' ')).not.toContain('secret-with-newline');
      void dirtySvc;

      // Token exchange OAuth errors: invalid_client, invalid_grant, redirect_uri_mismatch
      for (const oauthErr of ['invalid_client', 'invalid_grant', 'redirect_uri_mismatch'] as const) {
        global.fetch = jest.fn(async () => ({
          ok: false,
          status: 400,
          json: async () => ({ error: oauthErr, error_description: 'sensitive-detail-secret-xyz' }),
        })) as unknown as typeof fetch;

        await expect(
          googleOAuth.exchangeCodeForIdToken('auth-code-secret-999', 'pkce-verifier-secret-888'),
        ).rejects.toMatchObject({ stage: 'GOOGLE_TOKEN_EXCHANGE_FAILED', oauthError: oauthErr });
      }

      // Stage codes for state, PKCE, ID token, unverified email, account creation, session creation
      expect(() => googleOAuth.verifyStateCookie(undefined, 's')).toThrow(GoogleOAuthStageError);
      try {
        googleOAuth.verifyStateCookie(undefined, 's');
      } catch (e) {
        expect((e as GoogleOAuthStageError).stage).toBe('STATE_VALIDATION_FAILED');
      }

      await expect(googleOAuth.exchangeCodeForIdToken('c', '')).rejects.toMatchObject({
        stage: 'PKCE_VALIDATION_FAILED',
      });

      await expect(googleOAuth.verifyIdToken('not-a-jwt', 'n')).rejects.toMatchObject({
        stage: 'GOOGLE_ID_TOKEN_VALIDATION_FAILED',
      });

      // Controller logs requestId + stage and redirects generically without leaking secrets
      const controller = new IdentityController(
        identityService,
        new ConfigService({ COOKIE_SECURE: 'false' }),
        googleOAuth,
      );
      const redirects: string[] = [];
      const res = {
        redirect: (url: string) => redirects.push(url),
        cookie: jest.fn(),
        clearCookie: jest.fn(),
      } as unknown as Response;

      const { url, stateCookieToken } = googleOAuth.createAuthorizationRequest({ mode: 'login' });
      const state = new URL(url).searchParams.get('state')!;
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: 'invalid_client' }),
      })) as unknown as typeof fetch;

      await controller.handleGoogleCallback(
        'super-secret-auth-code',
        state,
        undefined,
        { headers: { 'x-request-id': 'req-diag-1' }, cookies: { edu_google_oauth: stateCookieToken }, ip: '127.0.0.1' } as unknown as Request,
        res,
      );

      expect(redirects).toEqual(['http://localhost:3001/login?google_error=failed']);
      const allErrors = logSpy.mock.calls.flat().join(' ');
      expect(allErrors).toContain('[req-diag-1]');
      expect(allErrors).toContain('stage=GOOGLE_TOKEN_EXCHANGE_FAILED');
      expect(allErrors).toContain('oauthError=invalid_client');
      expect(allErrors).not.toContain('super-secret-auth-code');
      expect(allErrors).not.toContain('test-google-secret');
      expect(allErrors).not.toContain('pkce-verifier-secret-888');
      expect(allErrors).not.toContain(stateCookieToken);

      // Account creation & session creation failure stages
      const { url: urlAcc, stateCookieToken: cookieAcc } = googleOAuth.createAuthorizationRequest({ mode: 'register' });
      const stateAcc = new URL(urlAcc).searchParams.get('state')!;
      const nonceAcc = googleOAuth.verifyStateCookie(cookieAcc, stateAcc).nonce;
      global.fetch = jest.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('oauth2.googleapis.com/token')) {
          return {
            ok: true,
            json: async () => ({
              id_token: signRs256Jwt(
                {
                  iss: 'https://accounts.google.com',
                  aud: OWNER_CLIENT_ID,
                  sub: 'sub-fail',
                  email: 'fail@example.test',
                  email_verified: true,
                  nonce: nonceAcc,
                  exp: Math.floor(Date.now() / 1000) + 300,
                },
                privatePem,
                'test-kid-1',
              ),
            }),
          };
        }
        return { ok: true, headers: new Headers(), json: async () => ({ keys: [jwk] }) };
      }) as unknown as typeof fetch;

      jest.spyOn(identityRepo, 'createGoogleUserWithProvider').mockRejectedValueOnce(new Error('DB write error'));
      await expect(
        identityService.completeGoogleCallback(
          { code: 'c', state: stateAcc },
          cookieAcc,
          { ipAddress: null, userAgent: null },
        ),
      ).rejects.toMatchObject({ stage: 'ACCOUNT_CREATION_FAILED' });

      jest.spyOn(identityRepo, 'createSession').mockRejectedValueOnce(new Error('Session write error'));
      await expect(
        identityService.completeGoogleCallback(
          { code: 'c', state: stateAcc },
          cookieAcc,
          { ipAddress: null, userAgent: null },
        ),
      ).rejects.toMatchObject({ stage: 'SESSION_CREATION_FAILED' });

      // A database failure records the Prisma code, never the message
      jest.spyOn(identityRepo, 'createGoogleUserWithProvider').mockRejectedValueOnce(
        Object.assign(new Error('expired transaction for fail@example.test'), { code: 'P2028' }),
      );
      jest.spyOn(identityRepo, 'findProviderLink').mockResolvedValueOnce(null);
      jest.spyOn(identityRepo, 'findUserByNormalizedEmail').mockResolvedValueOnce(null);
      await controller.handleGoogleCallback(
        'c',
        stateAcc,
        undefined,
        { headers: { 'x-request-id': 'req-diag-db' }, cookies: { edu_google_oauth: cookieAcc }, ip: '127.0.0.1' } as unknown as Request,
        res,
      );
      const dbLog = logSpy.mock.calls.flat().join(' ');
      expect(dbLog).toContain('[req-diag-db] Google OAuth callback failed: stage=ACCOUNT_CREATION_FAILED dbError=P2028');
      expect(dbLog).not.toContain('fail@example.test');
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
