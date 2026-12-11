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
import { AcademicService } from '../../academic/academic.service';
import { AdminAcademicController } from '../../academic/admin-academic.controller';
import { CALENDAR_REPOSITORY } from '../../academic/calendar/calendar.interfaces';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { COURSE_CONTENT_REPOSITORY } from '../../academic/courses/course-content.interfaces';
import { CourseContentService } from '../../academic/courses/course-content.service';
import { InMemoryCourseContentRepository } from '../../academic/courses/tests/in-memory-course-content.repository';
import { ACADEMIC_REPOSITORY } from '../../academic/interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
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
import { AdminEnrolmentController } from '../admin-enrolment.controller';
import { EnrolmentValidationService } from '../enrolment-validation.service';
import { EnrolmentController } from '../enrolment.controller';
import { EnrolmentService } from '../enrolment.service';
import { ENROLMENT_REPOSITORY } from '../interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from './in-memory-enrolment.repository';

describe('EDU-016: Enrolment API Integration & Security Tests', () => {
  let app: INestApplication;
  let adminToken: string;
  let student1Token: string;
  let student2Token: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const contentRepo = new InMemoryCourseContentRepository(academicRepo);
    const calendarRepo = new InMemoryCalendarRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu016-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        AdminAcademicController,
        EnrolmentController,
        AdminEnrolmentController,
      ],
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
        EnrolmentValidationService,
        EnrolmentService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: COURSE_CONTENT_REPOSITORY, useValue: contentRepo },
        { provide: CALENDAR_REPOSITORY, useValue: calendarRepo },
        { provide: ENROLMENT_REPOSITORY, useValue: enrolmentRepo },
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

    const mkToken = async (email: string, roles: string[]) => {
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
      return jwtService.signAsync(
        { sub: u.id, sid: sess.id, roles, type: 'access' },
        { secret: 'edu016-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    adminToken = await mkToken('enr.admin@example.com', ['SUPER_ADMIN']);
    student1Token = await mkToken('enr.stu1@example.com', ['STUDENT']);
    student2Token = await mkToken('enr.stu2@example.com', ['STUDENT']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('completes enrolment, approval, transfer, and blocks cross-student & unauthorised approval', async () => {
    const pathway = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/pathways')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pathwayCode: 'SCH_E2E',
        pathwayName: 'School',
        pathwayType: 'SCHOOL',
        progressionModel: 'GRADE',
      })
      .expect(201);

    const level = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/levels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pathwayId: pathway.body.data.id,
        code: 'L10',
        name: 'Class 10',
      })
      .expect(201);

    const enr = await request(app.getHttpServer())
      .post('/api/v1/enrolments')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({
        institutionId: randomUUID(),
        pathwayId: pathway.body.data.id,
        educationLevelId: level.body.data.id,
      })
      .expect(201);

    const enrolmentId = enr.body.data.id;
    expect(enr.body.data.status).toBe('PENDING');

    // Another student cannot view student1's enrolment
    await request(app.getHttpServer())
      .get(`/api/v1/enrolments/${enrolmentId}`)
      .set('Authorization', `Bearer ${student2Token}`)
      .expect(403);

    // Student cannot self-approve
    await request(app.getHttpServer())
      .put(`/api/v1/admin/enrolments/${enrolmentId}/approve`)
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(403);

    // Admin approves and transfers
    const approved = await request(app.getHttpServer())
      .put(`/api/v1/admin/enrolments/${enrolmentId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(approved.body.data.status).toBe('ACTIVE');

    await request(app.getHttpServer())
      .post(`/api/v1/admin/enrolments/${enrolmentId}/transfer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        toClassId: randomUUID(),
        academicYearId: randomUUID(),
        transferReason: 'Section change',
      })
      .expect(201);

    const myList = await request(app.getHttpServer())
      .get('/api/v1/enrolments/me')
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(200);
    expect(myList.body.data).toHaveLength(1);
  });
});
