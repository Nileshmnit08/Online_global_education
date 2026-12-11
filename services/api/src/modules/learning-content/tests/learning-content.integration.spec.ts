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
import { LearningContentController } from '../learning-content.controller';
import { LEARNING_CONTENT_REPOSITORY, LearningContentService } from '../learning-content.service';
import { PrivateObjectStorageAdapter } from '../storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from './in-memory-learning-content.repository';

describe('EDU-031: LearningContent API Security & Integration Tests', () => {
  let app: INestApplication;
  let repo: InMemoryLearningContentRepository;
  let tutorToken: string;
  let adminToken: string;
  let studentToken: string;
  let outsiderStudentToken: string;

  let tutorId: string;
  let adminId: string;
  let studentId: string;
  let outsiderId: string;
  const institutionId = randomUUID();

  let publicCourseId: string;
  let institutionCourseId: string;

  beforeAll(async () => {
    repo = new InMemoryLearningContentRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu031-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [LearningContentController],
      providers: [
        PrivateObjectStorageAdapter,
        { provide: LEARNING_CONTENT_REPOSITORY, useValue: repo },
        LearningContentService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        PermissionService,
        ResourcePolicyEvaluator,
        JwtStrategy,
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

    const tutorUser = await identityRepo.createUserWithRoles({
      email: 'tutor@edu.test',
      normalizedEmail: 'tutor@edu.test',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    const adminUser = await identityRepo.createUserWithRoles({
      email: 'admin@edu.test',
      normalizedEmail: 'admin@edu.test',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['ACADEMIC_MANAGER'],
    });
    const studentUser = await identityRepo.createUserWithRoles({
      email: 'student@edu.test',
      normalizedEmail: 'student@edu.test',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const outsiderUser = await identityRepo.createUserWithRoles({
      email: 'outsider@edu.test',
      normalizedEmail: 'outsider@edu.test',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });

    tutorId = tutorUser.id;
    adminId = adminUser.id;
    studentId = studentUser.id;
    outsiderId = outsiderUser.id;

    const jwt = moduleRef.get(JwtService);
    const secret = 'edu031-int-access-secret-min-32-chars';
    const sign = async (id: string, roles: string[]) => {
      const sess = await identityRepo.createSession({
        userId: id,
        refreshTokenHash: 'h',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 60000),
      });
      return jwt.signAsync({ sub: id, sid: sess.id, roles, type: 'access' }, { secret, expiresIn: 900 });
    };

    tutorToken = await sign(tutorId, ['TUTOR']);
    adminToken = await sign(adminId, ['ACADEMIC_MANAGER']);
    studentToken = await sign(studentId, ['STUDENT']);
    outsiderStudentToken = await sign(outsiderId, ['STUDENT']);

    const publicCourse = repo.seedCourse({
      courseName: 'Class 10 Algebra Foundations',
      pathwayName: 'School Education',
      difficultyLevel: 'BEGINNER',
      status: 'PUBLISHED',
    });
    publicCourseId = publicCourse.id;
    repo.seedTutorAssignment(tutorId, publicCourseId);
    repo.seedEnrolment(studentId, publicCourseId);

    const instCourse = repo.seedCourse({
      courseName: 'Private Institutional Dairy Practicum',
      institutionId,
      status: 'PUBLISHED',
    });
    institutionCourseId = instCourse.id;
    repo.seedUserInstitution(studentId, institutionId);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('executes full authoring -> review -> publish -> student catalogue & preview/enrolment flow', async () => {
    // 1. Tutor creates draft version
    const verRes = await request(app.getHttpServer())
      .post(`/api/v1/courses/${publicCourseId}/versions`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ changeSummary: 'Sprint EDU-031 initial content' })
      .expect(201);
    const versionId = verRes.body.data.id;

    // 2. Tutor creates module
    const modRes = await request(app.getHttpServer())
      .post(`/api/v1/courses/${publicCourseId}/modules`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        courseVersionId: versionId,
        title: 'Quadratic Equations',
        estimatedDurationMinutes: 90,
      })
      .expect(201);
    const moduleId = modRes.body.data.id;

    // 3. Tutor creates preview and locked lessons
    const previewRes = await request(app.getHttpServer())
      .post(`/api/v1/modules/${moduleId}/lessons`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        title: 'Standard Form Preview',
        lessonType: 'TEXT',
        isPreview: true,
        durationMinutes: 15,
        contentBlocks: [
          {
            blockType: 'TEXT',
            title: 'Formula',
            sequenceNumber: 1,
            contentPayload: { text: 'ax^2 + bx + c = 0' },
          },
        ],
      })
      .expect(201);
    const previewLessonId = previewRes.body.data.id;

    const lockedRes = await request(app.getHttpServer())
      .post(`/api/v1/modules/${moduleId}/lessons`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        title: 'Completing the Square',
        lessonType: 'MIXED',
        isPreview: false,
        durationMinutes: 30,
        contentBlocks: [
          {
            blockType: 'TEXT',
            title: 'Derivation',
            sequenceNumber: 1,
            contentPayload: { text: 'Step-by-step derivation' },
          },
        ],
      })
      .expect(201);
    const lockedLessonId = lockedRes.body.data.id;

    // 4. Tutor submits version for review, Admin approves and publishes
    await request(app.getHttpServer())
      .post(`/api/v1/content/${versionId}/submit-review`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ contentType: 'VERSION', notes: 'Ready for review' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/content/${versionId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'LGTM' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/courses/${publicCourseId}/versions/${versionId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ releaseNotes: 'v1 live' })
      .expect(201);

    // 5. Public catalogue lists the published course
    const catRes = await request(app.getHttpServer())
      .get('/api/v1/courses/catalogue?search=Algebra')
      .expect(200);
    expect(catRes.body.data.items.length).toBe(1);

    // 6. Non-enrolled student can access preview lesson, but receives 403 for locked lesson
    await request(app.getHttpServer())
      .get(`/api/v1/lessons/${previewLessonId}`)
      .set('Authorization', `Bearer ${outsiderStudentToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/lessons/${lockedLessonId}`)
      .set('Authorization', `Bearer ${outsiderStudentToken}`)
      .expect(403);

    // 7. Enrolled student can access locked lesson
    await request(app.getHttpServer())
      .get(`/api/v1/lessons/${lockedLessonId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
  });

  it('enforces institution tenant isolation on institution-scoped courses', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/courses/${institutionCourseId}`)
      .set('Authorization', `Bearer ${outsiderStudentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${institutionCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
  });
});
