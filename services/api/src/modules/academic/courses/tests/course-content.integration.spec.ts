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
import { AcademicController } from '../../academic.controller';
import { AcademicService } from '../../academic.service';
import { AdminAcademicController } from '../../admin-academic.controller';
import { ACADEMIC_REPOSITORY } from '../../interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from '../../tests/in-memory-academic.repository';
import { COURSE_CONTENT_REPOSITORY } from '../course-content.interfaces';
import { CourseContentService } from '../course-content.service';
import { InMemoryCourseContentRepository } from './in-memory-course-content.repository';

describe('EDU-014: Course Content API Integration & Security Tests', () => {
  let app: INestApplication;
  let adminToken: string;
  let studentToken: string;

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
          load: [() => ({ JWT_ACCESS_SECRET: 'edu014-int-access-secret-min-32-chars' })],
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

    const admin = await identityRepo.createUserWithRoles({
      email: 'edu014.admin@example.com',
      normalizedEmail: 'edu014.admin@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['SUPER_ADMIN'],
    });
    const admSess = await identityRepo.createSession({
      userId: admin.id,
      refreshTokenHash: 'h1',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    adminToken = await jwtService.signAsync(
      { sub: admin.id, sid: admSess.id, roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'edu014-int-access-secret-min-32-chars', expiresIn: 900 },
    );

    const stu = await identityRepo.createUserWithRoles({
      email: 'edu014.stu@example.com',
      normalizedEmail: 'edu014.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const stuSess = await identityRepo.createSession({
      userId: stu.id,
      refreshTokenHash: 'h2',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    studentToken = await jwtService.signAsync(
      { sub: stu.id, sid: stuSess.id, roles: ['STUDENT'], type: 'access' },
      { secret: 'edu014-int-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates course structure, blocks draft public exposure, and enforces publish RBAC', async () => {
    const pathway = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/pathways')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pathwayCode: 'DAIRY_E2E',
        pathwayName: 'Dairy Learning',
        pathwayType: 'PROFESSIONAL',
        progressionModel: 'LEVEL',
      })
      .expect(201);

    const level = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/levels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pathwayId: pathway.body.data.id,
        code: 'BEG',
        name: 'Beginner',
      })
      .expect(201);

    const subject = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'NUTR', name: 'Animal Nutrition' })
      .expect(201);

    const course = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        courseCode: 'DAIRY_NUTR_101',
        title: 'Fundamentals of Dairy Animal Nutrition',
        subjectId: subject.body.data.id,
        educationLevelId: level.body.data.id,
      })
      .expect(201);

    const courseId = course.body.data.id;

    // Draft course structure must not be publicly accessible
    await request(app.getHttpServer())
      .get(`/api/v1/academic/courses/${courseId}/structure`)
      .expect(403);

    // Student cannot publish or add chapters
    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/courses/${courseId}/chapters`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ chapterCode: 'M1', chapterName: 'Roughage and Concentrates' })
      .expect(403);

    const ch = await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/courses/${courseId}/chapters`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ chapterCode: 'M1', chapterName: 'Roughage and Concentrates' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/chapters/${ch.body.data.id}/topics`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ topicCode: 'T1', topicName: 'Feed Ingredients' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/courses/${courseId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ changeSummary: 'Published Dairy Nutrition v1' })
      .expect(201);

    // Now public structure returns 200
    const pub = await request(app.getHttpServer())
      .get(`/api/v1/academic/courses/${courseId}/structure`)
      .expect(200);
    expect(pub.body.data.chapters).toHaveLength(1);
    expect(pub.body.data.chapters[0].topics).toHaveLength(1);
  });
});
