import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../common/interceptors/response-envelope.interceptor';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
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

describe('Authorization API Integration & Security Tests', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let identityRepo: InMemoryIdentityRepository;
  let authzRepo: InMemoryAuthorizationRepository;
  let superAdminToken: string;
  let studentToken: string;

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
              JWT_ACCESS_SECRET: 'authz-int-access-secret-min-32-chars',
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [AuthorizationController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        RoleService,
        AuthorizationService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        RoleGuard,
        PolicyGuard,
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

    const adminUser = await identityRepo.createUserWithRoles({
      email: 'superadmin@example.com',
      normalizedEmail: 'superadmin@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['SUPER_ADMIN'],
    });
    const adminSession = await identityRepo.createSession({
      userId: adminUser.id,
      refreshTokenHash: 'h1',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    superAdminToken = await jwtService.signAsync(
      { sub: adminUser.id, sid: adminSession.id, roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'authz-int-access-secret-min-32-chars', expiresIn: 900 },
    );

    const studentUser = await identityRepo.createUserWithRoles({
      email: 'student.rbac@example.com',
      normalizedEmail: 'student.rbac@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const stuSession = await identityRepo.createSession({
      userId: studentUser.id,
      refreshTokenHash: 'h2',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    studentToken = await jwtService.signAsync(
      { sub: studentUser.id, sid: stuSession.id, roles: ['STUDENT'], type: 'access' },
      { secret: 'authz-int-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks student from admin endpoints and blocks manipulated role context', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/authorization/roles')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/authorization/audit-logs')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/authorization/me')
      .set('Authorization', `Bearer ${studentToken}`)
      .set('x-active-role', 'SUPER_ADMIN')
      .expect(403);
  });

  it('allows SUPER_ADMIN to manage roles, permissions, user assignments, and view audit logs', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/authorization/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roleKey: 'BRANCH_COORDINATOR',
        roleName: 'Branch Coordinator',
        scopeType: 'INSTITUTION',
      })
      .expect(201);

    const roleId = createRes.body.data.id;

    await request(app.getHttpServer())
      .put(`/api/v1/authorization/roles/${roleId}/permissions`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ permissionKeys: ['student.view', 'course.view'] })
      .expect(200);

    const targetUserId = randomUUID();
    await request(app.getHttpServer())
      .post(`/api/v1/authorization/users/${targetUserId}/roles`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roleId,
        scopeType: 'INSTITUTION',
        institutionId: randomUUID(),
      })
      .expect(201);

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/authorization/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(3);
  });
});
