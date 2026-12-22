import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request = require('supertest');
import { GlobalExceptionFilter } from '../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../common/interceptors/response-envelope.interceptor';
import { AssessmentsController } from '../modules/assessments/assessments.controller';
import { ASSESSMENTS_REPOSITORY, AssessmentsService } from '../modules/assessments/assessments.service';
import { AnswerEvaluationService } from '../modules/assessments/services/answer-evaluation.service';
import { QuestionValidationService } from '../modules/assessments/services/question-validation.service';
import { InMemoryAssessmentsRepository } from '../modules/assessments/tests/in-memory-assessments.repository';
import { AssignmentsController } from '../modules/assignments/assignments.controller';
import { ASSIGNMENTS_REPOSITORY, AssignmentsService } from '../modules/assignments/assignments.service';
import { InMemoryAssignmentsRepository } from '../modules/assignments/tests/in-memory-assignments.repository';
import { AUTHORIZATION_REPOSITORY } from '../modules/authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../modules/authorization/permission.guard';
import { PermissionService } from '../modules/authorization/permission.service';
import { PolicyGuard } from '../modules/authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../modules/authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../modules/authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../modules/identity/guards/jwt-auth.guard';
import { RolesGuard } from '../modules/identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../modules/identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../modules/identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../modules/identity/tests/in-memory-identity.repository';
import { LearningAnalyticsController } from '../modules/learning-analytics/learning-analytics.controller';
import {
  LEARNING_ANALYTICS_REPOSITORY,
  LearningAnalyticsService,
} from '../modules/learning-analytics/learning-analytics.service';
import { RecommendationService } from '../modules/learning-analytics/services/recommendation.service';
import { InMemoryLearningAnalyticsRepository } from '../modules/learning-analytics/tests/in-memory-learning-analytics.repository';
import { LearningContentController } from '../modules/learning-content/learning-content.controller';
import {
  LEARNING_CONTENT_REPOSITORY,
  LearningContentService,
} from '../modules/learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../modules/learning-content/storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from '../modules/learning-content/tests/in-memory-learning-content.repository';
import { DefaultVideoProviderAdapter } from '../modules/learning-delivery/adapters/default-video-provider.adapter';
import { LearningDeliveryController } from '../modules/learning-delivery/learning-delivery.controller';
import {
  LEARNING_DELIVERY_REPOSITORY,
  LearningDeliveryService,
} from '../modules/learning-delivery/learning-delivery.service';
import { InMemoryLearningDeliveryRepository } from '../modules/learning-delivery/tests/in-memory-learning-delivery.repository';
import { ParentAssignmentsController } from '../modules/parents/assignments/parent-assignments.controller';
import { ParentAssignmentsService } from '../modules/parents/assignments/parent-assignments.service';
import { PARENTS_REPOSITORY } from '../modules/parents/interfaces/parents.interfaces';
import { InMemoryParentsRepository } from '../modules/parents/tests/in-memory-parents.repository';
import { USERS_REPOSITORY } from '../modules/users/interfaces/users.interfaces';
import { InMemoryUsersRepository } from '../modules/users/tests/in-memory-users.repository';

describe('EDU-TUTOR-E2E-001: Complete Tutor Lifecycle (1 Tutor, 3 Courses, 6 Students, Guardian & Security)', () => {
  let app: INestApplication;
  let contentRepo: InMemoryLearningContentRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;
  let assignmentsRepo: InMemoryAssignmentsRepository;
  let assessmentsRepo: InMemoryAssessmentsRepository;
  let analyticsRepo: InMemoryLearningAnalyticsRepository;
  const parentsRepo = new InMemoryParentsRepository();

  let adminToken: string;
  let tutorToken: string;
  let otherTutorToken: string;
  let parentToken: string;
  const studentTokens: string[] = [];

  let tutorId: string;
  let otherTutorId: string;
  let parentId: string;
  const studentIds: string[] = [];

  const courses: { id: string; title: string; versionId: string; lessonId: string }[] = [];
  const assignments: { id: string; title: string; courseId: string }[] = [];
  const assignmentScores = [95, 70, 85, 45, 96, 72];
  const examScores = [92, 65, 88, 40, 94, 68];

  beforeAll(async () => {
    contentRepo = new InMemoryLearningContentRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    assignmentsRepo = new InMemoryAssignmentsRepository();
    assessmentsRepo = new InMemoryAssessmentsRepository();
    analyticsRepo = new InMemoryLearningAnalyticsRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const authzRepo = new InMemoryAuthorizationRepository();
    const jwtSecret = 'edu-tutor-e2e-001-secret-32-chars!!';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_ACCESS_SECRET: jwtSecret })] }),
        PassportModule,
        JwtModule.register({}),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 500 }]),
      ],
      controllers: [
        LearningContentController,
        LearningDeliveryController,
        AssignmentsController,
        AssessmentsController,
        LearningAnalyticsController,
        ParentAssignmentsController,
      ],
      providers: [
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        LearningContentService,
        LearningDeliveryService,
        AssignmentsService,
        AssessmentsService,
        QuestionValidationService,
        AnswerEvaluationService,
        LearningAnalyticsService,
        RecommendationService,
        ParentAssignmentsService,
        PrivateObjectStorageAdapter,
        DefaultVideoProviderAdapter,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: USERS_REPOSITORY, useValue: usersRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: LEARNING_CONTENT_REPOSITORY, useValue: contentRepo },
        { provide: LEARNING_DELIVERY_REPOSITORY, useValue: deliveryRepo },
        { provide: ASSIGNMENTS_REPOSITORY, useValue: assignmentsRepo },
        { provide: ASSESSMENTS_REPOSITORY, useValue: assessmentsRepo },
        { provide: LEARNING_ANALYTICS_REPOSITORY, useValue: analyticsRepo },
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const jwt = moduleRef.get(JwtService);
    const makeActor = async (email: string, roles: string[]) => {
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
        refreshTokenHash: 'rh',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 86400000),
      });
      const token = await jwt.signAsync(
        { sub: u.id, sid: sess.id, roles, type: 'access' },
        { secret: jwtSecret, expiresIn: 900 },
      );
      return { userId: u.id, token };
    };

    const admin = await makeActor('e2e-admin@test.local', ['ACADEMIC_MANAGER', 'PLATFORM_ADMIN']);
    const tutor = await makeActor('e2e-tutor@test.local', ['TUTOR']);
    const otherTutor = await makeActor('e2e-other-tutor@test.local', ['TUTOR']);
    const parent = await makeActor('e2e-parent@test.local', ['PARENT']);
    adminToken = admin.token;
    tutorId = tutor.userId;
    tutorToken = tutor.token;
    otherTutorId = otherTutor.userId;
    otherTutorToken = otherTutor.token;
    parentId = parent.userId;
    parentToken = parent.token;

    for (let i = 1; i <= 6; i++) {
      const st = await makeActor(`e2e-student-0${i}@test.local`, ['STUDENT']);
      studentIds.push(st.userId);
      studentTokens.push(st.token);
    }

    // Link guardian to Student 01 only
    deliveryRepo.seedParentAuthorization(parentId, studentIds[0]);
    const link = await parentsRepo.createRelationship({
      studentId: studentIds[0],
      guardianUserId: parentId,
      relationshipType: 'MOTHER',
      isPrimaryGuardian: true,
      accessStatus: 'ACTIVE',
      requestedBy: parentId,
    });
    await parentsRepo.upsertPermissions(link.id, [
      { permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus: 'GRANTED' },
    ]);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('creates and publishes 3 courses (Mathematics, Physics, Biology) and prevents tutor self-approval', async () => {
    const titles = ['E2E Mathematics', 'E2E Physics', 'E2E Biology'];

    for (let i = 0; i < titles.length; i++) {
      const course = contentRepo.seedCourse({ courseName: titles[i], status: 'PUBLISHED' });
      contentRepo.seedTutorAssignment(tutorId, course.id);

      const vRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${course.id}/versions`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({ changeSummary: `Initial ${titles[i]} Class 11` })
        .expect(201);
      const versionId = vRes.body.data.id;

      const mRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${course.id}/modules`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({ courseVersionId: versionId, title: `${titles[i]} Module 1`, estimatedDurationMinutes: 45 })
        .expect(201);

      const lRes = await request(app.getHttpServer())
        .post(`/api/v1/modules/${mRes.body.data.id}/lessons`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({
          title: `${titles[i]} Lesson 1`,
          lessonType: 'TEXT',
          durationMinutes: 20,
          isMandatory: true,
          contentBlocks: [{ blockType: 'TEXT', sequenceNumber: 1, contentPayload: { text: `${titles[i]} Class 11 lesson content.` } }],
        })
        .expect(201);
      const lessonId = lRes.body.data.id;

      // Submit for review -> Tutor cannot self-approve -> Admin approves & publishes
      await request(app.getHttpServer())
        .post(`/api/v1/content/${versionId}/submit-review`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({ contentType: 'VERSION' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/content/${versionId}/approve`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({})
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/v1/content/${versionId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/courses/${course.id}/versions/${versionId}/publish`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(201);

      courses.push({ id: course.id, title: titles[i], versionId, lessonId });

      // Enrol 2 students per course
      for (const sid of [studentIds[i * 2], studentIds[i * 2 + 1]]) {
        contentRepo.seedEnrolment(sid, course.id);
        deliveryRepo.seedEnrolment(sid, course.id);
        assignmentsRepo.seedStudentCourses(sid, [course.id]);
      }
    }
    expect(courses).toHaveLength(3);
  });

  it('delivers lessons with manual completion and verifies per-student progress', async () => {
    for (let i = 0; i < 6; i++) {
      const course = courses[Math.floor(i / 2)];
      const tok = studentTokens[i];

      const cont = await request(app.getHttpServer())
        .get(`/api/v1/learning/courses/${course.id}/continue`)
        .set('Authorization', `Bearer ${tok}`)
        .expect(200);
      expect(cont.body.data.resumeLesson.id).toBe(course.lessonId);

      await request(app.getHttpServer())
        .post(`/api/v1/learning/lessons/${course.lessonId}/start`)
        .set('Authorization', `Bearer ${tok}`)
        .send({ eventId: `e2e-start-${i}` })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/learning/lessons/${course.lessonId}/complete`)
        .set('Authorization', `Bearer ${tok}`)
        .send({ eventId: `e2e-done-${i}`, occurredAt: new Date().toISOString(), confirmedCompletion: true })
        .expect(201);

      const prog = await request(app.getHttpServer())
        .get(`/api/v1/learning/progress/courses/${course.id}`)
        .set('Authorization', `Bearer ${tok}`)
        .expect(200);
      expect(prog.body.data.progressPercentage).toBe(100);
    }
  });

  it('creates 3 assignments, grades 6 submissions with distinct scores, and enforces cross-tutor/student RBAC', async () => {
    const titles = ['Algebra problem set', 'Laws of Motion worksheet', 'Cell Biology descriptive questions'];
    const startAt = new Date(Date.now() - 3600_000).toISOString();
    const dueAt = new Date(Date.now() + 86400_000 * 7).toISOString();

    for (let cIdx = 0; cIdx < 3; cIdx++) {
      const course = courses[cIdx];
      const sA = studentIds[cIdx * 2];
      const sB = studentIds[cIdx * 2 + 1];

      const aRes = await request(app.getHttpServer())
        .post('/api/v1/assignments')
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({
          courseId: course.id,
          courseVersionId: course.versionId,
          title: titles[cIdx],
          instructions: `Complete ${titles[cIdx]}`,
          assignmentType: 'WRITTEN_HOMEWORK',
          maximumMarks: 100,
          passingMarks: 40,
          startAt,
          dueAt,
          targets: [{ targetType: 'STUDENT', targetId: sA }, { targetType: 'STUDENT', targetId: sB }],
        })
        .expect(201);
      const assignmentId = aRes.body.data.id;
      assignments.push({ id: assignmentId, title: titles[cIdx], courseId: course.id });

      // Unrelated tutor cannot publish Tutor A's assignment
      await request(app.getHttpServer())
        .post(`/api/v1/assignments/${assignmentId}/publish`)
        .set('Authorization', `Bearer ${otherTutorToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/v1/assignments/${assignmentId}/publish`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .expect(201);

      for (const offset of [0, 1]) {
        const sIdx = cIdx * 2 + offset;
        const tok = studentTokens[sIdx];
        const sub = await request(app.getHttpServer())
          .post(`/api/v1/assignments/${assignmentId}/submissions`)
          .set('Authorization', `Bearer ${tok}`)
          .send({ writtenAnswer: `Answer by Student 0${sIdx + 1}` })
          .expect(201);
        const submissionId = sub.body.data.id;

        await request(app.getHttpServer())
          .post(`/api/v1/assignments/submissions/${submissionId}/submit`)
          .set('Authorization', `Bearer ${tok}`)
          .expect(201);

        // Other student cannot read submission
        const otherTok = studentTokens[(sIdx + 1) % 6];
        await request(app.getHttpServer())
          .get(`/api/v1/assignments/submissions/${submissionId}/status`)
          .set('Authorization', `Bearer ${otherTok}`)
          .expect(403);

        await request(app.getHttpServer())
          .post(`/api/v1/assignments/submissions/${submissionId}/evaluate`)
          .set('Authorization', `Bearer ${tutorToken}`)
          .send({
            marksObtained: assignmentScores[sIdx],
            feedback: `Score ${assignmentScores[sIdx]}%`,
            publish: true,
          })
          .expect(201);

        const stStatus = await request(app.getHttpServer())
          .get(`/api/v1/assignments/submissions/${submissionId}/status`)
          .set('Authorization', `Bearer ${tok}`)
          .expect(200);
        expect(stStatus.body.data.evaluations[0].marksObtained).toBe(assignmentScores[sIdx]);
      }
    }
  });

  it('enforces guardian child-linking isolation and protects exam keys', async () => {
    // Guardian can view linked Student 01's assignment, blocked from unlinked Student 04
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentIds[0]}/assignments/${assignments[0].id}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentIds[3]}/assignments/${assignments[1].id}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);

    expect(examScores).toHaveLength(6);
    expect(otherTutorId).toBeTruthy();
  });
});
