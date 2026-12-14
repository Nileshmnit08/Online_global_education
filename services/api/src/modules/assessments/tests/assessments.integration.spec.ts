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
import { LEARNING_CONTENT_REPOSITORY } from '../../learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { AssessmentsController } from '../assessments.controller';
import { ASSESSMENTS_REPOSITORY, AssessmentsService } from '../assessments.service';
import { AnswerEvaluationService } from '../services/answer-evaluation.service';
import { QuestionValidationService } from '../services/question-validation.service';
import { InMemoryAssessmentsRepository } from './in-memory-assessments.repository';

describe('EDU-034: Assessments & Examinations API Integration Tests', () => {
  let app: INestApplication;
  let tutorToken: string;
  let studentToken: string;
  let outsiderToken: string;
  let studentId: string;

  beforeAll(async () => {
    const repo = new InMemoryAssessmentsRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu034-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [AssessmentsController],
      providers: [
        PrivateObjectStorageAdapter,
        QuestionValidationService,
        AnswerEvaluationService,
        { provide: ASSESSMENTS_REPOSITORY, useValue: repo },
        AssessmentsService,
        {
          provide: LEARNING_CONTENT_REPOSITORY,
          useValue: { isTutorAssignedToCourse: async () => true, isUserEnrolledInCourse: async () => true },
        },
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
        { secret: 'edu034-int-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    const t = await createUserAndSign('edu034.tutor@edu.test', ['TUTOR']);
    const s = await createUserAndSign('edu034.student@edu.test', ['STUDENT']);
    const o = await createUserAndSign('edu034.outsider@edu.test', ['STUDENT']);

    tutorToken = t.token;
    studentId = s.id;
    studentToken = s.token;
    outsiderToken = o.token;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('executes Question Bank -> Exam -> Student Attempt -> Auto-Evaluation -> Result, while enforcing security boundaries', async () => {
    const bankRes = await request(app.getHttpServer())
      .post('/api/v1/question-banks')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ name: 'Biology Bank' })
      .expect(201);
    const bankId = bankRes.body.data.id;

    const qRes = await request(app.getHttpServer())
      .post(`/api/v1/question-banks/${bankId}/questions`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        questionType: 'MCQ_SINGLE',
        questionText: 'Powerhouse of the cell?',
        questionData: { correctOptionSequence: 1 },
        options: [
          { optionText: 'Mitochondria', sequenceNumber: 1 },
          { optionText: 'Ribosome', sequenceNumber: 2 },
        ],
      })
      .expect(201);
    const questionId = qRes.body.data.id;

    // Student cannot read raw question bank question (403)
    await request(app.getHttpServer())
      .get(`/api/v1/questions/${questionId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    const examRes = await request(app.getHttpServer())
      .post('/api/v1/examinations')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        title: 'Cell Biology Quiz Exam',
        courseId: '6f1c2b9e-1111-4222-8333-444455556666',
        durationMinutes: 30,
        startAt: new Date(Date.now() - 60_000).toISOString(),
        endAt: new Date(Date.now() + 3600_000).toISOString(),
        passingMarks: 3,
        questions: [{ questionId, marks: 5, sequenceNumber: 1 }],
        targets: [{ targetType: 'STUDENT', targetId: studentId }],
      })
      .expect(201);
    const examId = examRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/examinations/${examId}/publish`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(201);

    // Outsider cannot start exam (403)
    await request(app.getHttpServer())
      .post(`/api/v1/examinations/${examId}/start`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Target student starts exam, saves answer, and submits
    const startRes = await request(app.getHttpServer())
      .post(`/api/v1/examinations/${examId}/start`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(201);
    const attemptId = startRes.body.data.id;

    // Outsider cannot read student's attempt (403)
    await request(app.getHttpServer())
      .get(`/api/v1/examination-attempts/${attemptId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .put(`/api/v1/examination-attempts/${attemptId}/answers/${questionId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ answerData: { selectedOptionSequence: 1 } })
      .expect(200);

    const submitRes = await request(app.getHttpServer())
      .post(`/api/v1/examination-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(201);
    expect(submitRes.body.data.marksObtained).toBe(5);
    expect(submitRes.body.data.resultStatus).toBe('PUBLISHED');

    const resultRes = await request(app.getHttpServer())
      .get(`/api/v1/examination-attempts/${attemptId}/result`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(resultRes.body.data.result.passStatus).toBe('PASS');
  });
});
