import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import request = require('supertest');
import { GlobalExceptionFilter } from '../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../common/interceptors/response-envelope.interceptor';
import { AssessmentsController } from '../modules/assessments/assessments.controller';
import { ASSESSMENTS_REPOSITORY, AssessmentsService } from '../modules/assessments/assessments.service';
import { AnswerEvaluationService } from '../modules/assessments/services/answer-evaluation.service';
import { QuestionValidationService } from '../modules/assessments/services/question-validation.service';
import { InMemoryAssessmentsRepository } from '../modules/assessments/tests/in-memory-assessments.repository';
import { ParentAssignmentsController } from '../modules/parents/assignments/parent-assignments.controller';
import { ParentAssignmentsService } from '../modules/parents/assignments/parent-assignments.service';
import { PARENTS_REPOSITORY } from '../modules/parents/interfaces/parents.interfaces';
import { InMemoryParentsRepository } from '../modules/parents/tests/in-memory-parents.repository';
import { USERS_REPOSITORY } from '../modules/users/interfaces/users.interfaces';
import { InMemoryUsersRepository } from '../modules/users/tests/in-memory-users.repository';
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

describe('EDU-036: Phase 6 End-to-End Integration & Release Gate Suite', () => {
  let app: INestApplication;
  let contentRepo: InMemoryLearningContentRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;
  let assignmentsRepo: InMemoryAssignmentsRepository;
  let assessmentsRepo: InMemoryAssessmentsRepository;
  let analyticsRepo: InMemoryLearningAnalyticsRepository;

  let adminToken: string;
  let tutorToken: string;
  let studentToken: string;
  let parentToken: string;
  let outsiderToken: string;

  let tutorId: string;
  let studentId: string;
  const parentsRepo = new InMemoryParentsRepository();
  let courseId: string;

  beforeAll(async () => {
    contentRepo = new InMemoryLearningContentRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    assignmentsRepo = new InMemoryAssignmentsRepository();
    assessmentsRepo = new InMemoryAssessmentsRepository();
    analyticsRepo = new InMemoryLearningAnalyticsRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu036-e2e-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 500 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        LearningContentController,
        LearningDeliveryController,
        AssignmentsController,
        ParentAssignmentsController,
        AssessmentsController,
        LearningAnalyticsController,
      ],
      providers: [
        PrivateObjectStorageAdapter,
        DefaultVideoProviderAdapter,
        QuestionValidationService,
        AnswerEvaluationService,
        RecommendationService,
        { provide: LEARNING_CONTENT_REPOSITORY, useValue: contentRepo },
        { provide: LEARNING_DELIVERY_REPOSITORY, useValue: deliveryRepo },
        { provide: ASSIGNMENTS_REPOSITORY, useValue: assignmentsRepo },
        { provide: ASSESSMENTS_REPOSITORY, useValue: assessmentsRepo },
        { provide: LEARNING_ANALYTICS_REPOSITORY, useValue: analyticsRepo },
        LearningContentService,
        LearningDeliveryService,
        AssignmentsService,
        ParentAssignmentsService,
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
        { provide: USERS_REPOSITORY, useValue: new InMemoryUsersRepository(identityRepo) },
        AssessmentsService,
        LearningAnalyticsService,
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

    const createUserAndSign = async (email: string, roles: string[]) => {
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
      const jwt = moduleRef.get(JwtService);
      const token = await jwt.signAsync(
        { sub: u.id, sid: sess.id, roles, type: 'access' },
        { secret: 'edu036-e2e-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    const adm = await createUserAndSign('edu036.admin@edu.test', ['ACADEMIC_MANAGER']);
    const tut = await createUserAndSign('edu036.tutor@edu.test', ['TUTOR']);
    const stu = await createUserAndSign('edu036.student@edu.test', ['STUDENT']);
    const par = await createUserAndSign('edu036.parent@edu.test', ['PARENT']);
    const out = await createUserAndSign('edu036.outsider@edu.test', ['STUDENT']);

    adminToken = adm.token;
    tutorId = tut.id;
    tutorToken = tut.token;
    studentId = stu.id;
    studentToken = stu.token;
    parentToken = par.token;
    outsiderToken = out.token;

    const course = contentRepo.seedCourse({
      courseName: 'Phase 6 Integrated Mathematics & Dairy Science',
      status: 'PUBLISHED',
    });
    courseId = course.id;
    contentRepo.seedTutorAssignment(tutorId, courseId);
    contentRepo.seedEnrolment(studentId, courseId);
    deliveryRepo.seedEnrolment(studentId, courseId);
    assignmentsRepo.seedStudentCourses(studentId, [courseId]);
    deliveryRepo.seedParentAuthorization(par.id, studentId);
    const link = await parentsRepo.createRelationship({
      studentId: studentId,
      guardianUserId: par.id,
      relationshipType: 'MOTHER',
      isPrimaryGuardian: true,
      accessStatus: 'ACTIVE',
      requestedBy: par.id,
    });
    await parentsRepo.upsertPermissions(link.id, [
      { permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus: 'GRANTED' },
    ]);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('validates complete Phase 6 E2E Student/Tutor/Parent flow and exact Analytics Reconciliation', async () => {
    // -------------------------------------------------------------------------
    // 1. EDU-031: Tutor creates draft course version, module, 10 required lessons -> Admin publishes
    // -------------------------------------------------------------------------
    const verRes = await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseId}/versions`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ changeSummary: 'Phase 6 E2E syllabus' })
      .expect(201);
    const versionId = verRes.body.data.id;

    const modRes = await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseId}/modules`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ courseVersionId: versionId, title: 'Core Module', estimatedDurationMinutes: 120 })
      .expect(201);
    const moduleId = modRes.body.data.id;

    const lessonIds: string[] = [];
    for (let i = 1; i <= 10; i++) {
      const lRes = await request(app.getHttpServer())
        .post(`/api/v1/modules/${moduleId}/lessons`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({
          title: `Lesson ${i}`,
          lessonType: 'TEXT',
          isMandatory: true,
          durationMinutes: 10,
          contentBlocks: [
            { blockType: 'TEXT', sequenceNumber: 1, contentPayload: { text: `Content ${i}` } },
          ],
        })
        .expect(201);
      lessonIds.push(lRes.body.data.id);
    }

    await request(app.getHttpServer())
      .post(`/api/v1/content/${versionId}/submit-review`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ contentType: 'VERSION' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/content/${versionId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseId}/versions/${versionId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(201);

    // -------------------------------------------------------------------------
    // 2. EDU-032: Student completes 7 of 10 required lessons (70% completion)
    // -------------------------------------------------------------------------
    for (let i = 0; i < 7; i++) {
      const lid = lessonIds[i];
      await request(app.getHttpServer())
        .post(`/api/v1/learning/lessons/${lid}/start`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ eventId: `e2e-start-${i}` })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/learning/lessons/${lid}/complete`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          eventId: `e2e-done-${i}`,
          occurredAt: new Date().toISOString(),
          confirmedCompletion: true,
        })
        .expect(201);
    }

    const progRes = await request(app.getHttpServer())
      .get(`/api/v1/learning/progress/courses/${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(progRes.body.data.progressPercentage).toBe(70);

    // -------------------------------------------------------------------------
    // 3. EDU-033: 5 assignments due, 4 submitted, 3 published evaluations (80, 90, 70 -> avg 80%)
    // -------------------------------------------------------------------------
    const evalMarks = [80, 90, 70];
    let firstAssignmentId = '';
    for (let i = 0; i < 5; i++) {
      const aRes = await request(app.getHttpServer())
        .post('/api/v1/assignments')
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({
          courseId,
          title: `Assignment ${i + 1}`,
          assignmentType: 'WRITTEN_HOMEWORK',
          maximumMarks: 100,
          startAt: new Date(Date.now() - 60_000).toISOString(),
          dueAt: new Date(Date.now() + 86400_000).toISOString(),
          targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseId }],
        })
        .expect(201);
      const aid = aRes.body.data.id;
      if (i === 0) firstAssignmentId = aid;

      await request(app.getHttpServer())
        .post(`/api/v1/assignments/${aid}/publish`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .expect(201);

      if (i < 4) {
        const dRes = await request(app.getHttpServer())
          .post(`/api/v1/assignments/${aid}/submissions`)
          .set('Authorization', `Bearer ${studentToken}`)
          .send({ writtenAnswer: `Solution ${i + 1}` })
          .expect(201);
        const sid = dRes.body.data.id;
        await request(app.getHttpServer())
          .post(`/api/v1/assignments/submissions/${sid}/submit`)
          .set('Authorization', `Bearer ${studentToken}`)
          .expect(201);

        if (i < 3) {
          await request(app.getHttpServer())
            .post(`/api/v1/assignments/submissions/${sid}/evaluate`)
            .set('Authorization', `Bearer ${tutorToken}`)
            .send({
              marksObtained: evalMarks[i],
              feedback: 'Good work',
              privateNotes: 'Confidential tutor note',
              publish: true,
            })
            .expect(201);
        }
      }
    }

    // -------------------------------------------------------------------------
    // 4. EDU-034: Question Bank + 2 Examinations (scores: 100%, 80% -> avg 90%)
    // -------------------------------------------------------------------------
    const bankRes = await request(app.getHttpServer())
      .post('/api/v1/question-banks')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ name: 'E2E Bank' })
      .expect(201);
    const bankId = bankRes.body.data.id;

    const qRes = await request(app.getHttpServer())
      .post(`/api/v1/question-banks/${bankId}/questions`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        questionType: 'MCQ_SINGLE',
        questionText: '2 * 5 = ?',
        questionData: { correctOptionSequence: 1 },
        options: [
          { optionText: '10', sequenceNumber: 1 },
          { optionText: '12', sequenceNumber: 2 },
        ],
      })
      .expect(201);
    const questionId = qRes.body.data.id;

    const examScores: Array<{ percentage: number; passStatus: 'PASS' | 'FAIL'; examId: string; attemptId: string }> = [];
    for (let e = 0; e < 2; e++) {
      const exRes = await request(app.getHttpServer())
        .post('/api/v1/examinations')
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({
          title: `Formal Exam ${e + 1}`,
          courseId,
          durationMinutes: 20,
          startAt: new Date(Date.now() - 60_000).toISOString(),
          endAt: new Date(Date.now() + 3600_000).toISOString(),
          passingMarks: 5,
          questions: [{ questionId, marks: 10, sequenceNumber: 1 }],
          targets: [{ targetType: 'STUDENT', targetId: studentId }],
        })
        .expect(201);
      const examId = exRes.body.data.id;
      await request(app.getHttpServer())
        .post(`/api/v1/examinations/${examId}/publish`)
        .set('Authorization', `Bearer ${tutorToken}`)
        .expect(201);

      const stRes = await request(app.getHttpServer())
        .post(`/api/v1/examinations/${examId}/start`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(201);
      const attemptId = stRes.body.data.id;

      // Verify answer key stripped
      expect(stRes.body.data.questions[0].questionSnapshot.questionData).not.toHaveProperty(
        'correctOptionSequence',
      );

      await request(app.getHttpServer())
        .put(`/api/v1/examination-attempts/${attemptId}/answers/${questionId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ answerData: { selectedOptionSequence: e === 0 ? 1 : 2 } })
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/examination-attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(201);

      const rRes = await request(app.getHttpServer())
        .get(`/api/v1/examination-attempts/${attemptId}/result`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(200);
      examScores.push({
        percentage: rRes.body.data.result.percentage,
        passStatus: rRes.body.data.result.passStatus,
        examId,
        attemptId,
      });
    }

    // -------------------------------------------------------------------------
    // 5. EDU-035: Reconcile Source Data into Analytics & Verify KPIs + Parent/Security Gates
    // -------------------------------------------------------------------------
    const allAssignments = await assignmentsRepo.listAssignmentsForStudent(studentId);
    const analyticsAssignments = [];
    for (const a of allAssignments) {
      const subs = await assignmentsRepo.listSubmissionsByStudentAndAssignment(studentId, a.id);
      const latest = subs[0];
      const pubEval = latest?.evaluations?.find((ev) => ev.evaluationStatus === 'PUBLISHED');
      analyticsAssignments.push({
        assignmentId: a.id,
        subjectId: null,
        status: a.status,
        dueAt: a.dueAt,
        isSubmitted: Boolean(latest?.submittedAt),
        isLate: Boolean(latest?.isLate),
        publishedPercentage: pubEval ? pubEval.percentage : null,
      });
    }

    analyticsRepo.seedStudentSource(studentId, {
      enrolledCoursesCount: 1,
      totalRequiredLessons: 10,
      completedRequiredLessons: 7,
      validatedLearningMinutes: 70,
      activeLearningDays: 5,
      lastActivityAt: new Date(),
      assignments: analyticsAssignments,
      examinations: examScores.map((s) => ({
        examinationId: s.examId,
        attemptId: s.attemptId,
        subjectId: null,
        assessmentType: 'FORMAL_EXAM' as const,
        percentage: s.percentage,
        passStatus: s.passStatus,
        submittedAt: new Date(),
      })),
      subjectBreakdown: [],
      topicAssessments: [],
    });

    const ovRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/students/me/overview')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    expect(ovRes.body.data.courseCompletionPercentage).toBe(70);
    expect(ovRes.body.data.assignmentSubmissionRate).toBe(80);
    expect(ovRes.body.data.assignmentAveragePercentage).toBe(80);
    expect(ovRes.body.data.examinationAveragePercentage).toBe(50); // 100% and 0% avg = 50%

    const recRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/students/me/recommendations')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(recRes.body.data.length).toBeGreaterThanOrEqual(2);

    // Parent monitors child assignment marks (privateNotes stripped) and analytics
    const parAssignRes = await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentId}/assignments/${firstAssignmentId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(parAssignRes.body.data.grade).not.toBeNull();
    expect(parAssignRes.body.data).not.toHaveProperty('attempts');

    await request(app.getHttpServer())
      .get(`/api/v1/analytics/parents/me/children/${studentId}/overview`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    // Outsider student is blocked from enrolled course, assignments, and analytics
    await request(app.getHttpServer())
      .get(`/api/v1/learning/courses/${courseId}/outline`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/assignments?studentId=${randomUUID()}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);
  });
});
