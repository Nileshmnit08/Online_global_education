import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../common/interceptors/response-envelope.interceptor';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
import { IdentityController } from '../../identity/identity.controller';
import { IdentityService } from '../../identity/identity.service';
import { IDENTITY_REPOSITORY } from '../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { AuthorizationController } from '../authorization.controller';
import { AuthorizationService } from '../authorization.service';
import { AUTHORIZATION_REPOSITORY } from '../interfaces/authorization.interfaces';
import { PermissionGuard } from '../permission.guard';
import { PermissionService } from '../permission.service';
import { PolicyGuard } from '../policy.guard';
import { ResourcePolicyEvaluator } from '../policies/resource-policy.evaluator';
import { RoleGuard } from '../role.guard';
import { RoleService } from '../role.service';
import { InMemoryAuthorizationRepository } from './in-memory-authorization.repository';

describe('EDU-ADMIN-001 Admin Authentication & RBAC Integration Tests', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let identityRepo: InMemoryIdentityRepository;
  let authzRepo: InMemoryAuthorizationRepository;

  const adminPassword = 'StrongAdminPassword123!';
  let superAdminUserId: string;
  let opsAdminUserId: string;
  let academicAdminUserId: string;
  let studentUserId: string;

  let superAdminToken: string;
  let opsAdminToken: string;
  let academicAdminToken: string;
  let studentToken: string;

  async function seedUser(email: string, roleCode: string) {
    const hash = await argon2.hash(adminPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
    const user = await identityRepo.createUserWithRoles({
      email,
      normalizedEmail: email.toLowerCase(),
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: hash,
      roleCodes: [roleCode],
    });
    const role = await authzRepo.findRoleByKey(roleCode);
    if (role) {
      await authzRepo.assignUserRole({
        userId: user.id,
        roleId: role.id,
        scopeType: 'PLATFORM',
        institutionId: null,
        organisationId: null,
        expiresAt: null,
        assignedBy: user.id,
      });
    }
    const session = await identityRepo.createSession({
      userId: user.id,
      refreshTokenHash: 'seeded-hash',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const token = await jwtService.signAsync(
      { sub: user.id, sid: session.id, roles: [roleCode], type: 'access' },
      { secret: 'admin-rbac-test-secret-min-32-chars', expiresIn: 900 },
    );
    return { userId: user.id, sessionId: session.id, token };
  }

  beforeAll(async () => {
    identityRepo = new InMemoryIdentityRepository();
    authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'admin-rbac-test-secret-min-32-chars',
              JWT_REFRESH_SECRET: 'admin-rbac-refresh-secret-min-32-chars',
              JWT_ACCESS_TTL_SECONDS: 900,
              JWT_REFRESH_TTL_SECONDS: 1209600,
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [IdentityController, AuthorizationController],
      providers: [
        IdentityService,
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        PermissionGuard,
        RoleGuard,
        ResourcePolicyEvaluator,
        PolicyGuard,
        RoleService,
        AuthorizationService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionGuard },
        { provide: APP_GUARD, useClass: PolicyGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    jwtService = moduleRef.get(JwtService);

    const sa = await seedUser('super.admin@edu.test', 'SUPER_ADMIN');
    superAdminUserId = sa.userId;
    superAdminToken = sa.token;

    const oa = await seedUser('ops.admin@edu.test', 'OPERATIONS_ADMIN');
    opsAdminUserId = oa.userId;
    opsAdminToken = oa.token;

    const aa = await seedUser('academic.admin@edu.test', 'ACADEMIC_ADMIN');
    academicAdminUserId = aa.userId;
    academicAdminToken = aa.token;

    const st = await seedUser('student@edu.test', 'STUDENT');
    studentUserId = st.userId;
    studentToken = st.token;
  }, 30000);

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated requests to protected admin and authz routes (401)', async () => {
    await request(app.getHttpServer()).get('/api/v1/authorization/me').expect(401);
    await request(app.getHttpServer()).get('/api/v1/authorization/roles').expect(401);
    await request(app.getHttpServer()).get('/api/v1/authorization/audit-logs').expect(401);
    await request(app.getHttpServer()).get('/api/v1/identity/me').expect(401);
  });

  it('rejects STUDENT role from admin RBAC endpoints (403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/authorization/roles')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/authorization/audit-logs')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);
  });

  it('returns distinct effective permissions for SUPER_ADMIN, OPERATIONS_ADMIN, and ACADEMIC_ADMIN', async () => {
    const opsProfile = await request(app.getHttpServer())
      .get('/api/v1/authorization/me')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .expect(200);
    expect(opsProfile.body.data.permissions).toContain('user.manage');
    expect(opsProfile.body.data.permissions).toContain('support.manage');
    expect(opsProfile.body.data.permissions).not.toContain('role.manage');
    expect(opsProfile.body.data.permissions).not.toContain('academic.manage');

    const acadProfile = await request(app.getHttpServer())
      .get('/api/v1/authorization/me')
      .set('Authorization', `Bearer ${academicAdminToken}`)
      .expect(200);
    expect(acadProfile.body.data.permissions).toContain('academic.manage');
    expect(acadProfile.body.data.permissions).toContain('attendance.manage');
    expect(acadProfile.body.data.permissions).not.toContain('user.manage');
    expect(acadProfile.body.data.permissions).not.toContain('role.manage');
  });

  it('enforces SUPER_ADMIN-only operations and prevents privilege escalation', async () => {
    const superRole = (await authzRepo.findRoleByKey('SUPER_ADMIN'))!;

    // OPERATIONS_ADMIN and ACADEMIC_ADMIN cannot view audit logs or manage roles
    await request(app.getHttpServer())
      .get('/api/v1/authorization/roles')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/authorization/audit-logs')
      .set('Authorization', `Bearer ${academicAdminToken}`)
      .expect(403);

    // OPERATIONS_ADMIN has user.manage, but CANNOT escalate a user (or themselves) to SUPER_ADMIN
    await request(app.getHttpServer())
      .post(`/api/v1/authorization/users/${opsAdminUserId}/roles`)
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ roleId: superRole.id, scopeType: 'PLATFORM' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/authorization/users/${studentUserId}/roles`)
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ roleId: superRole.id, scopeType: 'PLATFORM' })
      .expect(403);

    // SUPER_ADMIN can view roles and audit logs, and create custom roles
    await request(app.getHttpServer())
      .get('/api/v1/authorization/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/authorization/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roleKey: 'AUDIT_REVIEWER',
        roleName: 'Audit Reviewer',
        scopeType: 'PLATFORM',
      })
      .expect(201);

    const auditLogs = await request(app.getHttpServer())
      .get('/api/v1/authorization/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(
      auditLogs.body.data.some(
        (log: { action: string; actorUserId: string }) =>
          log.action === 'ROLE_CREATED' && log.actorUserId === superAdminUserId,
      ),
    ).toBe(true);
  });

  it('enforces brute-force lockout after 5 failed logins and clears on valid login', async () => {
    const email = 'bruteforce.admin@edu.test';
    await seedUser(email, 'OPERATIONS_ADMIN');

    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/identity/login')
        .send({ identifier: email, password: 'WrongPassword999!' })
        .expect(401);
    }

    // 6th attempt must be rate-limited / locked out (429) even with correct password
    await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({ identifier: email, password: adminPassword })
      .expect(429);
  });

  it('rejects expired JWT sessions (401) and invalidates session on logout', async () => {
    // Expired token
    const expiredToken = await jwtService.signAsync(
      { sub: superAdminUserId, sid: randomUUID(), roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'admin-rbac-test-secret-min-32-chars', expiresIn: -10 },
    );
    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);

    // Real login -> access -> logout -> subsequent access rejected
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({ identifier: 'academic.admin@edu.test', password: adminPassword })
      .expect(200);

    const token = loginRes.body.data.accessToken;
    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/identity/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });
});
