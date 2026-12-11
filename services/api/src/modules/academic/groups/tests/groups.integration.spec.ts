import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../../common/interceptors/response-envelope.interceptor';
import { AUTHORIZATION_REPOSITORY } from '../../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../../authorization/permission.guard';
import { PermissionService } from '../../../authorization/permission.service';
import { PolicyGuard } from '../../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../../identity/tests/in-memory-identity.repository';
import { AdminGroupsController } from '../admin-groups.controller';
import { GroupsController } from '../groups.controller';
import { GROUPS_REPOSITORY } from '../groups.interfaces';
import { GroupsService } from '../groups.service';
import { InMemoryGroupsRepository } from './in-memory-groups.repository';

describe('EDU-017: Academic Groups API Integration & Security Tests', () => {
  let app: INestApplication;
  let adminToken: string;
  let student1Id: string;
  let student1Token: string;
  let student2Token: string;
  let tutorId: string;
  let tutorToken: string;
  let unassignedTutorToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const groupsRepo = new InMemoryGroupsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu017-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [GroupsController, AdminGroupsController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        PolicyGuard,
        GroupsService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: GROUPS_REPOSITORY, useValue: groupsRepo },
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

    const mkUser = async (email: string, roles: string[]) => {
      const u = await identityRepo.createUserWithRoles({
        email,
        normalizedEmail: email,
        mobileNumber: null,
        normalizedMobile: null,
        passwordHash: 'hash',
        roleCodes: roles,
      });
      const sess = await identityRepo.createSession({
        userId: u.id,
        refreshTokenHash: 'h',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 60000),
      });
      const token = await jwtService.signAsync(
        { sub: u.id, sid: sess.id, roles, type: 'access' },
        { secret: 'edu017-int-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    adminToken = (await mkUser('grp.admin@example.com', ['SUPER_ADMIN'])).token;
    const s1 = await mkUser('grp.stu1@example.com', ['STUDENT']);
    student1Id = s1.id;
    student1Token = s1.token;
    student2Token = (await mkUser('grp.stu2@example.com', ['STUDENT'])).token;
    const t1 = await mkUser('grp.tut1@example.com', ['TUTOR']);
    tutorId = t1.id;
    tutorToken = t1.token;
    unassignedTutorToken = (await mkUser('grp.tut2@example.com', ['TUTOR'])).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates batch, allocates student, assigns tutor, and enforces member/tutor access isolation', async () => {
    const batch = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/groups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        groupCode: 'MATH_MORNING',
        groupName: 'Mathematics Morning Batch',
        groupType: 'BATCH',
        capacity: 20,
      })
      .expect(201);

    const groupId = batch.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/groups/${groupId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/groups/${groupId}/students`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ students: [{ studentId: student1Id }] })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/groups/${groupId}/instructors`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ instructorId: tutorId, instructorRole: 'PRIMARY' })
      .expect(201);

    // Member & assigned tutor can view group details
    await request(app.getHttpServer())
      .get(`/api/v1/academic/groups/${groupId}`)
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/academic/groups/${groupId}`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(200);

    // Unrelated student & unassigned tutor are rejected (403)
    await request(app.getHttpServer())
      .get(`/api/v1/academic/groups/${groupId}`)
      .set('Authorization', `Bearer ${student2Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/academic/groups/${groupId}`)
      .set('Authorization', `Bearer ${unassignedTutorToken}`)
      .expect(403);

    const myGroups = await request(app.getHttpServer())
      .get('/api/v1/academic/groups/me')
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(200);
    expect(myGroups.body.data.asStudent).toHaveLength(1);
  });
});
