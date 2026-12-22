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
import { LEARNING_CONTENT_REPOSITORY } from '../../learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from '../../learning-content/tests/in-memory-learning-content.repository';
import { LEARNING_DELIVERY_REPOSITORY } from '../../learning-delivery/learning-delivery.service';
import { InMemoryLearningDeliveryRepository } from '../../learning-delivery/tests/in-memory-learning-delivery.repository';
import { ParentAssignmentsController } from '../../parents/assignments/parent-assignments.controller';
import { ParentAssignmentsService } from '../../parents/assignments/parent-assignments.service';
import { PARENTS_REPOSITORY } from '../../parents/interfaces/parents.interfaces';
import { InMemoryParentsRepository } from '../../parents/tests/in-memory-parents.repository';
import { USERS_REPOSITORY } from '../../users/interfaces/users.interfaces';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import { AssignmentsController } from '../assignments.controller';
import { ASSIGNMENTS_REPOSITORY, AssignmentsService } from '../assignments.service';
import { InMemoryAssignmentsRepository } from './in-memory-assignments.repository';

describe('EDU-033: Assignments & Submissions API Integration Tests', () => {
  let app: INestApplication;
  let repo: InMemoryAssignmentsRepository;
  let contentRepo: InMemoryLearningContentRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;

  let tutorToken: string;
  let studentToken: string;
  let outsiderToken: string;
  let parentToken: string;

  let studentId: string;
  const parentsRepo = new InMemoryParentsRepository();
  let courseId: string;

  beforeAll(async () => {
    repo = new InMemoryAssignmentsRepository();
    contentRepo = new InMemoryLearningContentRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu033-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [AssignmentsController, ParentAssignmentsController],
      providers: [
        PrivateObjectStorageAdapter,
        { provide: ASSIGNMENTS_REPOSITORY, useValue: repo },
        { provide: LEARNING_CONTENT_REPOSITORY, useValue: contentRepo },
        { provide: LEARNING_DELIVERY_REPOSITORY, useValue: deliveryRepo },
        AssignmentsService,
        ParentAssignmentsService,
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
        { provide: USERS_REPOSITORY, useValue: new InMemoryUsersRepository(identityRepo) },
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
        { secret: 'edu033-int-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    const t = await createUserAndSign('edu033.tutor@edu.test', ['TUTOR']);
    const s = await createUserAndSign('edu033.student@edu.test', ['STUDENT']);
    const o = await createUserAndSign('edu033.outsider@edu.test', ['STUDENT']);
    const p = await createUserAndSign('edu033.parent@edu.test', ['PARENT']);

    tutorToken = t.token;
    studentId = s.id;
    studentToken = s.token;
    outsiderToken = o.token;
    parentToken = p.token;

    const course = contentRepo.seedCourse({
      courseName: 'Dairy Herd Nutrition Practical',
      status: 'PUBLISHED',
    });
    courseId = course.id;
    contentRepo.seedTutorAssignment(t.id, courseId);
    repo.seedStudentCourses(studentId, [courseId]);
    const link = await parentsRepo.createRelationship({
      studentId: studentId,
      guardianUserId: p.id,
      relationshipType: 'MOTHER',
      isPrimaryGuardian: true,
      accessStatus: 'ACTIVE',
      requestedBy: p.id,
    });
    await parentsRepo.upsertPermissions(link.id, [
      { permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus: 'GRANTED' },
    ]);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('executes tutor create/publish -> student file upload & submit -> tutor evaluate -> parent monitor, while blocking unauthorized access', async () => {
    // 1. Tutor creates & publishes assignment
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        courseId,
        title: 'Ration Formulation Worksheet',
        assignmentType: 'HANDWRITTEN_ANSWER',
        maximumMarks: 100,
        startAt: new Date(Date.now() - 60000).toISOString(),
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
        targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseId }],
      })
      .expect(201);
    const assignmentId = createRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentId}/publish`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(201);

    // 2. Student photo upload. This suite has no storage service configured (the real lifecycle against a storage
    // stand-in is assignment-upload.db.spec.ts), so no upload address is issued and nothing falls back to local disk.
    await request(app.getHttpServer())
      .post('/api/v1/assignment-uploads/initiate')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        assignmentId,
        title: 'Handwritten Page 1',
        fileName: 'page1.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 150000,
        resourceType: 'IMAGE',
      })
      .expect(503);
    // A photo that was started but never confirmed by storage.
    const unconfirmed = await contentRepo.createLearningResource({
      resourceType: 'IMAGE',
      title: 'Handwritten Page 1',
      storageKey: `submissions/${assignmentId}/${studentId}/${randomUUID()}-page1.jpg`,
      mimeType: 'image/jpeg',
      fileSizeBytes: 150000,
      scanStatus: 'PENDING',
      accessLevel: 'ENROLLED',
      ownerUserId: studentId,
      status: 'DRAFT',
    });
    const resourceId = unconfirmed.id;

    await request(app.getHttpServer())
      .post('/api/v1/assignment-uploads/complete')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ resourceId, scanStatus: 'CLEAN' })
      .expect(400); // the browser cannot state the scan result
    await request(app.getHttpServer())
      .post('/api/v1/assignment-uploads/complete')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ resourceId })
      .expect(503); // and nothing is confirmed while storage cannot be asked

    // 3. The unconfirmed photo cannot be handed in; the student saves the written answer and submits
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        writtenAnswer: 'Dry matter intake = 3% of body weight.',
        files: [
          {
            resourceId,
            fileCategory: 'HANDWRITTEN_PAGE',
            displayName: 'Page 1.jpg',
            sequenceNumber: 1,
          },
        ],
      })
      .expect(400);
    const draftRes = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ writtenAnswer: 'Dry matter intake = 3% of body weight.' })
      .expect(201);
    const submissionId = draftRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/submissions/${submissionId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(201);

    // 4. Outsider student cannot read another student's submission
    await request(app.getHttpServer())
      .get(`/api/v1/assignments/submissions/${submissionId}/status`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // 5. Tutor grades with privateNotes
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/submissions/${submissionId}/evaluate`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        marksObtained: 92,
        feedback: 'Excellent calculation.',
        privateNotes: 'Top 5% in cohort',
        publish: true,
      })
      .expect(201);

    // 6. Parent views child's evaluated assignment without privateNotes
    const parentRes = await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentId}/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(parentRes.body.data.grade.marksObtained).toBe(92);
    expect(JSON.stringify(parentRes.body.data)).not.toContain('Top 5% in cohort');

    // 7. Parent cannot access unrelated child
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/assignments?studentId=${randomUUID()}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);
  });
});
