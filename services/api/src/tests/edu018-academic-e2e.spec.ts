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
import { AcademicController } from '../modules/academic/academic.controller';
import { AcademicService } from '../modules/academic/academic.service';
import { AcademicValidationService } from '../modules/academic/academic-validation.service';
import { AdminAcademicController } from '../modules/academic/admin-academic.controller';
import { AdminCalendarController } from '../modules/academic/calendar/admin-calendar.controller';
import { CalendarController } from '../modules/academic/calendar/calendar.controller';
import { CALENDAR_REPOSITORY } from '../modules/academic/calendar/calendar.interfaces';
import { CalendarService } from '../modules/academic/calendar/calendar.service';
import { InMemoryCalendarRepository } from '../modules/academic/calendar/tests/in-memory-calendar.repository';
import { COURSE_CONTENT_REPOSITORY } from '../modules/academic/courses/course-content.interfaces';
import { CourseContentService } from '../modules/academic/courses/course-content.service';
import { InMemoryCourseContentRepository } from '../modules/academic/courses/tests/in-memory-course-content.repository';
import { AdminGroupsController } from '../modules/academic/groups/admin-groups.controller';
import { GroupsController } from '../modules/academic/groups/groups.controller';
import { GROUPS_REPOSITORY } from '../modules/academic/groups/groups.interfaces';
import { GroupsService } from '../modules/academic/groups/groups.service';
import { InMemoryGroupsRepository } from '../modules/academic/groups/tests/in-memory-groups.repository';
import { ACADEMIC_REPOSITORY } from '../modules/academic/interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from '../modules/academic/tests/in-memory-academic.repository';
import { AUTHORIZATION_REPOSITORY } from '../modules/authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../modules/authorization/permission.guard';
import { PermissionService } from '../modules/authorization/permission.service';
import { PolicyGuard } from '../modules/authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../modules/authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../modules/authorization/tests/in-memory-authorization.repository';
import { AdminEnrolmentController } from '../modules/enrolments/admin-enrolment.controller';
import { EnrolmentValidationService } from '../modules/enrolments/enrolment-validation.service';
import { EnrolmentController } from '../modules/enrolments/enrolment.controller';
import { EnrolmentService } from '../modules/enrolments/enrolment.service';
import { ENROLMENT_REPOSITORY } from '../modules/enrolments/interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from '../modules/enrolments/tests/in-memory-enrolment.repository';
import { JwtAuthGuard } from '../modules/identity/guards/jwt-auth.guard';
import { RolesGuard } from '../modules/identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../modules/identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../modules/identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../modules/identity/tests/in-memory-identity.repository';

describe('EDU-018: Integrated Academic Engine End-to-End Scenarios (A–E)', () => {
  let app: INestApplication;
  let adminToken: string;
  let studentId: string;
  let studentToken: string;
  let groupsRepo: InMemoryGroupsRepository;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const contentRepo = new InMemoryCourseContentRepository(academicRepo);
    const calendarRepo = new InMemoryCalendarRepository();
    groupsRepo = new InMemoryGroupsRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu018-e2e-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        AcademicController,
        AdminAcademicController,
        CalendarController,
        AdminCalendarController,
        GroupsController,
        AdminGroupsController,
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
        AcademicValidationService,
        CourseContentService,
        CalendarService,
        GroupsService,
        EnrolmentValidationService,
        EnrolmentService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: COURSE_CONTENT_REPOSITORY, useValue: contentRepo },
        { provide: CALENDAR_REPOSITORY, useValue: calendarRepo },
        { provide: GROUPS_REPOSITORY, useValue: groupsRepo },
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
        { secret: 'edu018-e2e-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    adminToken = (await mkUser('edu018.admin@example.com', ['SUPER_ADMIN'])).token;
    const stu = await mkUser('edu018.student@example.com', ['STUDENT']);
    studentId = stu.id;
    studentToken = stu.token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Scenarios A, D & E: School student setup -> enrolment -> Classroom 10-A -> transfer to 10-B -> academic year progression', async () => {
    const srv = app.getHttpServer();
    const authAdm = { Authorization: `Bearer ${adminToken}` };
    const authStu = { Authorization: `Bearer ${studentToken}` };

    const india = (await request(srv).post('/api/v1/admin/academic/countries').set(authAdm).send({
      isoCode2: 'IN', isoCode3: 'IND', name: 'India', phoneCode: '+91',
    }).expect(201)).body.data;

    const sys = (await request(srv).post('/api/v1/admin/academic/education-systems').set(authAdm).send({
      countryId: india.id, code: 'IN_SCH', name: 'Indian School Education',
    }).expect(201)).body.data;

    const cbse = (await request(srv).post('/api/v1/admin/academic/curricula').set(authAdm).send({
      educationSystemId: sys.id, code: 'CBSE', name: 'CBSE',
    }).expect(201)).body.data;

    const cal = (await request(srv).post('/api/v1/admin/academic/calendars').set(authAdm).send({
      calendarCode: 'IN_2027', calendarName: 'India 2027', timezone: 'Asia/Kolkata', calendarType: 'SCHOOL',
    }).expect(201)).body.data;

    const year27 = (await request(srv).post(`/api/v1/admin/academic/calendars/${cal.id}/years`).set(authAdm).send({
      yearName: '2027-2028', startDate: '2027-04-01', endDate: '2028-03-31', isCurrent: true,
    }).expect(201)).body.data;

    const schoolPathway = (await request(srv).post('/api/v1/admin/academic/pathways').set(authAdm).send({
      pathwayCode: 'SCHOOL_A', pathwayName: 'School Education', pathwayType: 'SCHOOL', progressionModel: 'GRADE',
    }).expect(201)).body.data;

    const level10 = (await request(srv).post('/api/v1/admin/academic/levels').set(authAdm).send({
      pathwayId: schoolPathway.id, code: 'SEC_10', name: 'Class 10', sequenceOrder: 10,
    }).expect(201)).body.data;

    const level11 = (await request(srv).post('/api/v1/admin/academic/levels').set(authAdm).send({
      pathwayId: schoolPathway.id, code: 'SEC_11', name: 'Class 11', sequenceOrder: 11,
    }).expect(201)).body.data;

    const math = (await request(srv).post('/api/v1/admin/academic/subjects').set(authAdm).send({
      code: 'MATH_A', name: 'Mathematics',
    }).expect(201)).body.data;

    await request(srv).post('/api/v1/admin/academic/subject-mappings').set(authAdm).send({
      subjectId: math.id, curriculumId: cbse.id, pathwayId: schoolPathway.id, educationLevelId: level10.id,
    }).expect(201);

    // Enrol student in Class 10
    const enr = (await request(srv).post('/api/v1/enrolments').set(authStu).send({
      academicYearId: year27.id, curriculumId: cbse.id, pathwayId: schoolPathway.id, educationLevelId: level10.id,
    }).expect(201)).body.data;

    await request(srv).post(`/api/v1/enrolments/${enr.id}/subjects`).set(authStu).send({
      subjects: [{ subjectId: math.id, isMandatory: true }],
    }).expect(201);

    // Classroom 10-A -> Transfer to 10-B (Scenario E)
    const clsA = (await request(srv).post('/api/v1/admin/academic/groups').set(authAdm).send({
      groupCode: 'CLS_10A', groupName: 'Class 10-A', groupType: 'CLASSROOM', capacity: 40,
    }).expect(201)).body.data;
    const clsB = (await request(srv).post('/api/v1/admin/academic/groups').set(authAdm).send({
      groupCode: 'CLS_10B', groupName: 'Class 10-B', groupType: 'CLASSROOM', capacity: 40,
    }).expect(201)).body.data;

    await request(srv).post(`/api/v1/admin/academic/groups/${clsA.id}/activate`).set(authAdm).expect(201);
    await request(srv).post(`/api/v1/admin/academic/groups/${clsB.id}/activate`).set(authAdm).expect(201);

    await request(srv).post(`/api/v1/admin/academic/groups/${clsA.id}/students`).set(authAdm).send({
      students: [{ studentId, enrolmentId: enr.id }],
    }).expect(201);

    await request(srv).post(`/api/v1/admin/academic/groups/${clsA.id}/transfers`).set(authAdm).send({
      studentId, toGroupId: clsB.id, reason: 'Scenario E transfer',
    }).expect(201);

    const clsAMembers = await groupsRepo.listMembershipsByGroup(clsA.id);
    expect(clsAMembers[0].status).toBe('TRANSFERRED'); // Historical record preserved

    // Scenario D: Academic Year Progression
    await request(srv).put(`/api/v1/admin/academic/years/${year27.id}`).set(authAdm).send({
      status: 'COMPLETED', isCurrent: false,
    }).expect(200);

    const year28 = (await request(srv).post(`/api/v1/admin/academic/calendars/${cal.id}/years`).set(authAdm).send({
      yearName: '2028-2029', startDate: '2028-04-01', endDate: '2029-03-31', isCurrent: true,
    }).expect(201)).body.data;

    await request(srv).post('/api/v1/enrolments').set(authStu).send({
      academicYearId: year28.id, curriculumId: cbse.id, pathwayId: schoolPathway.id, educationLevelId: level11.id,
    }).expect(201);

    const allMyEnrolments = (await request(srv).get('/api/v1/enrolments/me').set(authStu).expect(200)).body.data;
    expect(allMyEnrolments).toHaveLength(2);
  });

  it('Scenarios B & C: Veterinary Cohort + Independent Dairy Course enrolment without school grades', async () => {
    const srv = app.getHttpServer();
    const authAdm = { Authorization: `Bearer ${adminToken}` };
    const authStu = { Authorization: `Bearer ${studentToken}` };

    const vetPathway = (await request(srv).post('/api/v1/admin/academic/pathways').set(authAdm).send({
      pathwayCode: 'VET_E2E', pathwayName: 'Veterinary Learning', pathwayType: 'PROFESSIONAL', progressionModel: 'COMPETENCY',
    }).expect(201)).body.data;

    const vetLevel = (await request(srv).post('/api/v1/admin/academic/levels').set(authAdm).send({
      pathwayId: vetPathway.id, code: 'VET_FOUND', name: 'Foundation Level',
    }).expect(201)).body.data;

    const dairySubj = (await request(srv).post('/api/v1/admin/academic/subjects').set(authAdm).send({
      code: 'DAIRY_NUTR', name: 'Animal Nutrition',
    }).expect(201)).body.data;

    const dairyCourse = (await request(srv).post('/api/v1/admin/academic/courses').set(authAdm).send({
      courseCode: 'DAIRY_101', title: 'Fundamentals of Dairy Animal Nutrition', subjectId: dairySubj.id, educationLevelId: vetLevel.id,
    }).expect(201)).body.data;

    const ch = (await request(srv).post(`/api/v1/admin/academic/courses/${dairyCourse.id}/chapters`).set(authAdm).send({
      chapterCode: 'M1', chapterName: 'Roughage and Concentrates',
    }).expect(201)).body.data;

    await request(srv).post(`/api/v1/admin/academic/chapters/${ch.id}/topics`).set(authAdm).send({
      topicCode: 'T1', topicName: 'Feed Ingredients',
    }).expect(201);

    await request(srv).post(`/api/v1/admin/academic/courses/${dairyCourse.id}/publish`).set(authAdm).send({}).expect(201);

    // Scenario B: Cohort without school grades
    const cohort = (await request(srv).post('/api/v1/admin/academic/groups').set(authAdm).send({
      groupCode: 'VET_JAN_27', groupName: 'Veterinary Foundation - Jan 2027', groupType: 'COHORT', pathwayId: vetPathway.id, capacity: 50,
    }).expect(201)).body.data;
    await request(srv).post(`/api/v1/admin/academic/groups/${cohort.id}/activate`).set(authAdm).expect(201);
    await request(srv).post(`/api/v1/admin/academic/groups/${cohort.id}/students`).set(authAdm).send({
      students: [{ studentId }],
    }).expect(201);

    // Scenario C: Independent direct course enrolment
    await request(srv).post('/api/v1/enrolments/courses').set(authStu).send({
      courseId: dairyCourse.id,
    }).expect(201);

    const myCourses = (await request(srv).get('/api/v1/enrolments/me/courses').set(authStu).expect(200)).body.data;
    expect(myCourses.some((c: { courseId: string }) => c.courseId === dairyCourse.id)).toBe(true);
  });
});
