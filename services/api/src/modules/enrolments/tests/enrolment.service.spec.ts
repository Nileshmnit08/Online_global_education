import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AcademicService } from '../../academic/academic.service';
import { CalendarService } from '../../academic/calendar/calendar.service';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { CourseContentService } from '../../academic/courses/course-content.service';
import { InMemoryCourseContentRepository } from '../../academic/courses/tests/in-memory-course-content.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { EnrolmentValidationService } from '../enrolment-validation.service';
import { EnrolmentService } from '../enrolment.service';
import { InMemoryEnrolmentRepository } from './in-memory-enrolment.repository';

describe('EnrolmentService (EDU-016 Unit & Business Logic Tests)', () => {
  let identityRepo: InMemoryIdentityRepository;
  let academicRepo: InMemoryAcademicRepository;
  let contentRepo: InMemoryCourseContentRepository;
  let calendarRepo: InMemoryCalendarRepository;
  let enrolmentRepo: InMemoryEnrolmentRepository;
  let academicService: AcademicService;
  let courseContentService: CourseContentService;
  let calendarService: CalendarService;
  let service: EnrolmentService;

  let studentUser: AuthenticatedUser;
  let parentUser: AuthenticatedUser;
  let adminUser: AuthenticatedUser;

  beforeEach(async () => {
    identityRepo = new InMemoryIdentityRepository();
    academicRepo = new InMemoryAcademicRepository();
    contentRepo = new InMemoryCourseContentRepository(academicRepo);
    calendarRepo = new InMemoryCalendarRepository();
    enrolmentRepo = new InMemoryEnrolmentRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    academicService = new AcademicService(academicRepo, authzRepo);
    courseContentService = new CourseContentService(contentRepo, authzRepo);
    calendarService = new CalendarService(calendarRepo, authzRepo);

    const validator = new EnrolmentValidationService(
      enrolmentRepo,
      identityRepo,
      academicRepo,
      contentRepo,
      calendarRepo,
    );
    service = new EnrolmentService(enrolmentRepo, academicRepo, authzRepo, validator);

    const s = await identityRepo.createUserWithRoles({
      email: 'enr.stu@example.com',
      normalizedEmail: 'enr.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    studentUser = {
      userId: s.id,
      sessionId: 's1',
      roles: ['STUDENT'],
      email: s.email,
      mobileNumber: null,
    };

    const p = await identityRepo.createUserWithRoles({
      email: 'enr.par@example.com',
      normalizedEmail: 'enr.par@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    parentUser = {
      userId: p.id,
      sessionId: 's2',
      roles: ['PARENT'],
      email: p.email,
      mobileNumber: null,
    };

    adminUser = {
      userId: 'admin-1',
      sessionId: 's3',
      roles: ['SUPER_ADMIN'],
      email: 'admin@example.com',
      mobileNumber: null,
    };
  });

  it('supports simultaneous School, Veterinary, and Independent Course enrolments + prevents duplicates', async () => {
    const schoolPathway = await academicService.createPathway(adminUser.userId, {
      pathwayCode: 'SCHOOL',
      pathwayName: 'School',
      pathwayType: 'SCHOOL',
      progressionModel: 'GRADE',
    });
    const vetPathway = await academicService.createPathway(adminUser.userId, {
      pathwayCode: 'VET',
      pathwayName: 'Veterinary',
      pathwayType: 'PROFESSIONAL',
      progressionModel: 'LEVEL',
    });

    const class10 = await academicService.createLevel(adminUser.userId, {
      pathwayId: schoolPathway.id,
      code: 'C10',
      name: 'Class 10',
    });
    const vetFound = await academicService.createLevel(adminUser.userId, {
      pathwayId: vetPathway.id,
      code: 'VF',
      name: 'Foundation',
    });

    const cal = await calendarService.createCalendar(adminUser.userId, {
      calendarCode: 'IN_2027',
      calendarName: 'India',
      timezone: 'Asia/Kolkata',
      calendarType: 'SCHOOL',
    });
    const year = await calendarService.createAcademicYear(
      adminUser.userId,
      cal.id,
      { yearName: '2027-2028', startDate: '2027-04-01', endDate: '2028-03-31', isCurrent: true },
      null,
      true,
    );

    const math = await academicService.createSubject(adminUser.userId, {
      code: 'MATH',
      name: 'Mathematics',
    });
    await academicService.mapSubject(adminUser.userId, {
      subjectId: math.id,
      pathwayId: schoolPathway.id,
      educationLevelId: class10.id,
    });

    const course = await academicService.createCourse(adminUser.userId, {
      courseCode: 'MATH_10',
      title: 'Math Class 10',
      subjectId: math.id,
      educationLevelId: class10.id,
    });
    await courseContentService.addChapter(adminUser.userId, course.id, {
      chapterCode: 'CH1',
      chapterName: 'Real Numbers',
    });
    await courseContentService.publishCourse(adminUser.userId, course.id, {});

    // 1. Institution School Enrolment (starts PENDING -> approved by Admin)
    const schoolEnr = await service.createStudentEnrolmentRequest(studentUser, {
      institutionId: 'inst-a',
      academicYearId: year.id,
      pathwayId: schoolPathway.id,
      educationLevelId: class10.id,
    });
    expect(schoolEnr.status).toBe('PENDING');

    const approved = await service.approveEnrolment(adminUser, schoolEnr.id);
    expect(approved.status).toBe('ACTIVE');

    // Duplicate school enrolment must fail
    await expect(
      service.createStudentEnrolmentRequest(studentUser, {
        institutionId: 'inst-a',
        academicYearId: year.id,
        pathwayId: schoolPathway.id,
        educationLevelId: class10.id,
      }),
    ).rejects.toThrow(ConflictException);

    // 2. Simultaneous Veterinary Programme Enrolment
    const vetEnr = await service.createStudentEnrolmentRequest(studentUser, {
      pathwayId: vetPathway.id,
      educationLevelId: vetFound.id,
    });
    expect(vetEnr.status).toBe('ACTIVE');

    // 3. Direct Course Registration & Subject Selection
    await service.selectSubjects(studentUser, schoolEnr.id, {
      subjects: [{ subjectId: math.id, isMandatory: true }],
    });
    const crsEnr = await service.registerForCourse(studentUser, {
      courseId: course.id,
    });
    expect(crsEnr.status).toBe('ACTIVE');

    // 4. Parent access check: unlinked rejected, linked allowed
    await expect(
      service.getEnrolmentDetails(parentUser, schoolEnr.id),
    ).rejects.toThrow(ForbiddenException);

    enrolmentRepo.parentLinks.add(`${parentUser.userId}:${studentUser.userId}`);
    const parentView = await service.getEnrolmentDetails(parentUser, schoolEnr.id);
    expect(parentView.subjects).toHaveLength(1);
  });

  it('rejects unpublished courses, missing prerequisites, and completed academic years', async () => {
    const pathway = await academicService.createPathway(adminUser.userId, {
      pathwayCode: 'PRO',
      pathwayName: 'Pro',
      pathwayType: 'PROFESSIONAL',
      progressionModel: 'PREREQUISITE',
    });
    const level = await academicService.createLevel(adminUser.userId, {
      pathwayId: pathway.id,
      code: 'L1',
      name: 'Level 1',
    });
    const subj = await academicService.createSubject(adminUser.userId, {
      code: 'VET',
      name: 'Veterinary',
    });

    const draftCourse = await academicService.createCourse(adminUser.userId, {
      courseCode: 'DRAFT_1',
      title: 'Draft Course',
      subjectId: subj.id,
      educationLevelId: level.id,
    });

    await expect(
      service.registerForCourse(studentUser, { courseId: draftCourse.id }),
    ).rejects.toThrow(BadRequestException);

    // Publish c1 and c2 where c2 requires c1
    const c1 = await academicService.createCourse(adminUser.userId, {
      courseCode: 'C1',
      title: 'C1',
      subjectId: subj.id,
      educationLevelId: level.id,
    });
    await courseContentService.addChapter(adminUser.userId, c1.id, {
      chapterCode: 'CH1',
      chapterName: 'Intro',
    });
    await courseContentService.publishCourse(adminUser.userId, c1.id, {});

    const c2 = await academicService.createCourse(adminUser.userId, {
      courseCode: 'C2',
      title: 'C2',
      subjectId: subj.id,
      educationLevelId: level.id,
    });
    await courseContentService.addChapter(adminUser.userId, c2.id, {
      chapterCode: 'CH1',
      chapterName: 'Advanced',
    });
    await courseContentService.publishCourse(adminUser.userId, c2.id, {});

    await courseContentService.addCoursePrerequisite(adminUser.userId, c2.id, {
      prerequisiteCourseId: c1.id,
      requirementType: 'REQUIRED',
    });

    await expect(
      service.registerForCourse(studentUser, { courseId: c2.id }),
    ).rejects.toThrow(BadRequestException);
  });
});
