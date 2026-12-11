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
import { AcademicController } from '../academic.controller';
import { AcademicService } from '../academic.service';
import { AdminAcademicController } from '../admin-academic.controller';
import { COURSE_CONTENT_REPOSITORY } from '../courses/course-content.interfaces';
import { CourseContentService } from '../courses/course-content.service';
import { InMemoryCourseContentRepository } from '../courses/tests/in-memory-course-content.repository';
import { ACADEMIC_REPOSITORY } from '../interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from './in-memory-academic.repository';

describe('Academic API Integration & Security Tests', () => {
  let app: INestApplication;
  let studentToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const contentRepo = new InMemoryCourseContentRepository(academicRepo);

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'acad-int-access-secret-min-32-chars',
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [AcademicController, AdminAcademicController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        PolicyGuard,
        AcademicService,
        CourseContentService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: COURSE_CONTENT_REPOSITORY, useValue: contentRepo },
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

    const student = await identityRepo.createUserWithRoles({
      email: 'acad.stu@example.com',
      normalizedEmail: 'acad.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const stuSess = await identityRepo.createSession({
      userId: student.id,
      refreshTokenHash: 'h1',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    studentToken = await jwtService.signAsync(
      { sub: student.id, sid: stuSess.id, roles: ['STUDENT'], type: 'access' },
      { secret: 'acad-int-access-secret-min-32-chars', expiresIn: 900 },
    );

    const admin = await identityRepo.createUserWithRoles({
      email: 'acad.admin@example.com',
      normalizedEmail: 'acad.admin@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['SUPER_ADMIN'],
    });
    const admSess = await identityRepo.createSession({
      userId: admin.id,
      refreshTokenHash: 'h2',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    adminToken = await jwtService.signAsync(
      { sub: admin.id, sid: admSess.id, roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'acad-int-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks unauthorized subject/curriculum mutations and allows authorized academic creation & search', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/academic/subjects')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ code: 'PHYS', name: 'Physics' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/admin/academic/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'PHYS', name: 'Physics', subjectCategory: 'Science' })
      .expect(201);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/academic/subjects?search=Phys&page=1&limit=10')
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].code).toBe('PHYS');
  });
});
