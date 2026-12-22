import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import cookieParser = require('cookie-parser');
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../common/interceptors/response-envelope.interceptor';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { IdentityController } from '../identity.controller';
import { IdentityService } from '../identity.service';
import { IDENTITY_REPOSITORY } from '../interfaces/identity.interfaces';
import { JwtStrategy } from '../strategies/jwt.strategy';
import { InMemoryIdentityRepository } from './in-memory-identity.repository';

describe('Identity API Integration & Security Tests', () => {
  let app: INestApplication;
  let repo: InMemoryIdentityRepository;
  let jwtService: JwtService;

  beforeAll(async () => {
    repo = new InMemoryIdentityRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'integration-access-secret-min-32-chars',
              JWT_ACCESS_TTL_SECONDS: 900,
              JWT_REFRESH_SECRET: 'integration-refresh-secret-min-32-chars',
              JWT_REFRESH_TTL_SECONDS: 1209600,
              COOKIE_SECURE: 'false',
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [IdentityController],
      providers: [
        IdentityService,
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        { provide: IDENTITY_REPOSITORY, useValue: repo },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers, rejects duplicates, and prevents privilege escalation', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'learner@example.com',
        mobileNumber: '+919988776655',
        password: 'StrongPassword#2026',
        role: 'STUDENT',
      })
      .expect(201);

    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.passwordHash).toBeUndefined();

    // Duplicate email
    await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'LEARNER@example.com',
        password: 'StrongPassword#2026',
        role: 'STUDENT',
      })
      .expect(409);

    // Duplicate mobile
    await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        mobileNumber: '+91 99887 76655',
        password: 'StrongPassword#2026',
        role: 'STUDENT',
      })
      .expect(409);

    // Privilege escalation blocked
    await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'hacker@example.com',
        password: 'StrongPassword#2026',
        role: 'SUPER_ADMIN',
      })
      .expect(400);
  });

  it('supports login, /me, refresh rotation, reuse detection, logout, and logout-all', async () => {
    // Unauthenticated /me rejected
    await request(app.getHttpServer()).get('/api/v1/identity/me').expect(401);

    // Invalid password rejected
    await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({ identifier: 'learner@example.com', password: 'WrongPassword' })
      .expect(401);

    // Successful login
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({ identifier: 'learner@example.com', password: 'StrongPassword#2026' })
      .expect(200);

    const { accessToken, refreshToken } = loginRes.body.data;

    // /me returns user without sensitive fields
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(meRes.body.data.email).toBe('learner@example.com');
    expect(meRes.body.data.roles).toEqual(['STUDENT']);
    expect(meRes.body.data.passwordHash).toBeUndefined();

    // Refresh token rotation
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/identity/refresh')
      .send({ refreshToken })
      .expect(200);

    const newAccessToken = refreshRes.body.data.accessToken;
    const newRefreshToken = refreshRes.body.data.refreshToken;
    expect(newRefreshToken).not.toBe(refreshToken);

    // Reuse of old refresh token fails and revokes session
    await request(app.getHttpServer())
      .post('/api/v1/identity/refresh')
      .send({ refreshToken })
      .expect(401);

    // Access token from revoked session must now be rejected
    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${newAccessToken}`)
      .expect(401);

    // Login again and test logout + logout-all
    const login2 = await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({ identifier: 'learner@example.com', password: 'StrongPassword#2026' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/identity/logout')
      .set('Authorization', `Bearer ${login2.body.data.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${login2.body.data.accessToken}`)
      .expect(401);

    const login3 = await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({ identifier: 'learner@example.com', password: 'StrongPassword#2026' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/identity/logout-all')
      .set('Authorization', `Bearer ${login3.body.data.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${login3.body.data.accessToken}`)
      .expect(401);
  });

  it('EDU-PLATFORM-UX-002: logout revokes only its own session, audits once, clears the cookie and cannot be replayed', async () => {
    const signIn = () =>
      request(app.getHttpServer())
        .post('/api/v1/identity/login')
        .send({ identifier: 'learner@example.com', password: 'StrongPassword#2026' })
        .expect(200);
    const first = (await signIn()).body.data.accessToken as string;
    const second = (await signIn()).body.data.accessToken as string;
    const eventsBefore = repo.events.filter((e) => e.eventType === 'LOGOUT').length;

    const res = await request(app.getHttpServer())
      .post('/api/v1/identity/logout')
      .set('Authorization', `Bearer ${first}`)
      .expect(200);
    // The refresh cookie is cleared by the same response.
    expect(String(res.headers['set-cookie'])).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/);
    expect(repo.events.filter((e) => e.eventType === 'LOGOUT').length).toBe(eventsBefore + 1);

    // The revoked session is refused at once; the user's other session is untouched.
    await request(app.getHttpServer()).get('/api/v1/identity/me').set('Authorization', `Bearer ${first}`).expect(401);
    await request(app.getHttpServer()).get('/api/v1/identity/me').set('Authorization', `Bearer ${second}`).expect(200);
    // Replaying logout with the revoked token is refused and writes no second audit event.
    await request(app.getHttpServer()).post('/api/v1/identity/logout').set('Authorization', `Bearer ${first}`).expect(401);
    expect(repo.events.filter((e) => e.eventType === 'LOGOUT').length).toBe(eventsBefore + 1);
    // No token at all is refused.
    await request(app.getHttpServer()).post('/api/v1/identity/logout').expect(401);
    // The logout reply carries no token or session detail.
    expect(JSON.stringify(res.body)).not.toMatch(/accessToken|refreshToken|sessionId/);
  });

  it('rejects expired access tokens', async () => {
    const expiredToken = await jwtService.signAsync(
      { sub: repo.users[0].id, sid: repo.sessions[0].id, roles: ['STUDENT'], type: 'access' },
      { secret: 'integration-access-secret-min-32-chars', expiresIn: -10 },
    );

    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
  });
});
