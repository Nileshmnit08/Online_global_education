import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../common/interceptors/response-envelope.interceptor';
import { MockStorageAdapter } from '../../../integrations/storage/mock-storage.adapter';
import { STORAGE_PROVIDER } from '../../../integrations/storage/storage-provider.interface';
import { AUTHORIZATION_REPOSITORY } from '../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../authorization/permission.guard';
import { PermissionService } from '../../authorization/permission.service';
import { PolicyGuard } from '../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { AdminUsersController } from '../admin-users.controller';
import { USERS_REPOSITORY } from '../interfaces/users.interfaces';
import { ProfileCompletionService } from '../profile-completion.service';
import { UsersController } from '../users.controller';
import { UsersService } from '../users.service';
import { InMemoryUsersRepository } from './in-memory-users.repository';

describe('Users & Profile API Integration & Security Tests', () => {
  let app: INestApplication;
  let studentToken: string;
  let otherStudentId: string;
  let adminToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'users-int-access-secret-min-32-chars',
              MAX_PROFILE_PHOTO_BYTES: 1048576,
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [UsersController, AdminUsersController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        PolicyGuard,
        ProfileCompletionService,
        UsersService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: USERS_REPOSITORY, useValue: usersRepo },
        { provide: STORAGE_PROVIDER, useClass: MockStorageAdapter },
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
    const jwtService = moduleRef.get(JwtService);

    const s1 = await identityRepo.createUserWithRoles({
      email: 's1@example.com',
      normalizedEmail: 's1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const sess1 = await identityRepo.createSession({
      userId: s1.id,
      refreshTokenHash: 'h1',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    studentToken = await jwtService.signAsync(
      { sub: s1.id, sid: sess1.id, roles: ['STUDENT'], type: 'access' },
      { secret: 'users-int-access-secret-min-32-chars', expiresIn: 900 },
    );

    const s2 = await identityRepo.createUserWithRoles({
      email: 's2@example.com',
      normalizedEmail: 's2@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    otherStudentId = s2.id;

    const admin = await identityRepo.createUserWithRoles({
      email: 'admin.users@example.com',
      normalizedEmail: 'admin.users@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['SUPER_ADMIN'],
    });
    const adminSess = await identityRepo.createSession({
      userId: admin.id,
      refreshTokenHash: 'h2',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    adminToken = await jwtService.signAsync(
      { sub: admin.id, sid: adminSess.id, roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'users-int-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('prevents student from reading another user profile or calling admin endpoints', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/users/${otherStudentId}/profile`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);
  });

  it('allows user profile/preferences/completion workflow and admin lifecycle management', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ firstName: 'Riya', lastName: 'Patel', countryCode: 'IN', city: 'Pune' })
      .expect(200);

    const comp = await request(app.getHttpServer())
      .get('/api/v1/users/me/completion')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(comp.body.data.percentage).toBeGreaterThan(0);

    const search = await request(app.getHttpServer())
      .get('/api/v1/admin/users?role=STUDENT')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(search.body.data.length).toBe(2);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${otherStudentId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SUSPENDED', reason: 'Test suspension' })
      .expect(200);
  });
});
