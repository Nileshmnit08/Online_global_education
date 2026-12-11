import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AcademicService } from '../../academic/academic.service';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { ProfileCompletionService } from '../../users/profile-completion.service';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import { StudentsService } from '../students.service';
import { InMemoryStudentsRepository } from './in-memory-students.repository';

describe('StudentsService (EDU-019 Unit & Security Tests)', () => {
  let identityRepo: InMemoryIdentityRepository;
  let usersRepo: InMemoryUsersRepository;
  let academicRepo: InMemoryAcademicRepository;
  let enrolmentRepo: InMemoryEnrolmentRepository;
  let studentsRepo: InMemoryStudentsRepository;
  let academicService: AcademicService;
  let service: StudentsService;
  let studentAId: string;
  let studentBId: string;

  beforeEach(async () => {
    identityRepo = new InMemoryIdentityRepository();
    usersRepo = new InMemoryUsersRepository(identityRepo);
    academicRepo = new InMemoryAcademicRepository();
    enrolmentRepo = new InMemoryEnrolmentRepository();
    studentsRepo = new InMemoryStudentsRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    academicService = new AcademicService(academicRepo, authzRepo);

    service = new StudentsService(
      studentsRepo,
      identityRepo,
      usersRepo,
      enrolmentRepo,
      academicRepo,
      new InMemoryGroupsRepository(),
      new InMemoryCalendarRepository(),
      authzRepo,
      new ProfileCompletionService(),
    );

    const a = await identityRepo.createUserWithRoles({
      email: 'stu.a@example.com',
      normalizedEmail: 'stu.a@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    studentAId = a.id;

    const b = await identityRepo.createUserWithRoles({
      email: 'stu.b@example.com',
      normalizedEmail: 'stu.b@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    studentBId = b.id;
  });

  it('saves and resumes onboarding, validates mandatory profile, and completes onboarding', async () => {
    await service.saveOnboardingProgress(studentAId, {
      stepCode: 'BASIC_PROFILE',
      stepStatus: 'IN_PROGRESS',
      stepPayload: { firstName: 'Ananya' },
    });

    const resumed = await service.getOnboardingState(studentAId);
    expect(resumed.onboardingStatus).toBe('IN_PROGRESS');

    // Completing without mandatory firstName/lastName in profile fails
    await expect(
      service.saveOnboardingProgress(studentAId, {
        stepCode: 'REVIEW_COMPLETE',
        stepStatus: 'COMPLETED',
        completeOnboarding: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await service.updateStudentProfile(studentAId, {
      firstName: 'Ananya',
      lastName: 'Rao',
      countryCode: 'IN',
      city: 'Bengaluru',
      preferredLanguage: 'en',
      timezone: 'Asia/Kolkata',
    });

    const done = await service.saveOnboardingProgress(studentAId, {
      stepCode: 'REVIEW_COMPLETE',
      stepStatus: 'COMPLETED',
      completeOnboarding: true,
    });
    expect(done.onboardingStatus).toBe('COMPLETED');
  });

  it('supports multiple academic contexts, excludes inactive enrolments, blocks unrelated context, and shows honest empty states', async () => {
    const school = await academicService.createPathway('adm', {
      pathwayCode: 'SCH',
      pathwayName: 'School',
      pathwayType: 'SCHOOL',
      progressionModel: 'GRADE',
    });
    const vet = await academicService.createPathway('adm', {
      pathwayCode: 'VET',
      pathwayName: 'Veterinary',
      pathwayType: 'PROFESSIONAL',
      progressionModel: 'COMPETENCY',
    });
    const cls10 = await academicService.createLevel('adm', {
      pathwayId: school.id,
      code: 'C10',
      name: 'Class 10',
    });
    const vetL1 = await academicService.createLevel('adm', {
      pathwayId: vet.id,
      code: 'VL1',
      name: 'Veterinary Foundation',
    });

    const e1 = await enrolmentRepo.createEnrolment({
      studentId: studentAId,
      institutionId: null,
      academicYearId: null,
      curriculumId: null,
      pathwayId: school.id,
      educationLevelId: cls10.id,
      gradeId: null,
      enrolmentNumber: 'ENR-1',
      enrolmentType: 'DIRECT',
      status: 'ACTIVE',
      approvedBy: null,
      approvedAt: new Date(),
    });
    const e2 = await enrolmentRepo.createEnrolment({
      studentId: studentAId,
      institutionId: null,
      academicYearId: null,
      curriculumId: null,
      pathwayId: vet.id,
      educationLevelId: vetL1.id,
      gradeId: null,
      enrolmentNumber: 'ENR-2',
      enrolmentType: 'DIRECT',
      status: 'ACTIVE',
      approvedBy: null,
      approvedAt: new Date(),
    });
    // Withdrawn enrolment must NOT appear in availableContexts
    await enrolmentRepo.createEnrolment({
      studentId: studentAId,
      institutionId: null,
      academicYearId: null,
      curriculumId: null,
      pathwayId: vet.id,
      educationLevelId: vetL1.id,
      gradeId: null,
      enrolmentNumber: 'ENR-3',
      enrolmentType: 'DIRECT',
      status: 'WITHDRAWN',
      approvedBy: null,
      approvedAt: null,
    });

    // Enrolment belonging to Student B
    const eOther = await enrolmentRepo.createEnrolment({
      studentId: studentBId,
      institutionId: null,
      academicYearId: null,
      curriculumId: null,
      pathwayId: school.id,
      educationLevelId: cls10.id,
      gradeId: null,
      enrolmentNumber: 'ENR-B',
      enrolmentType: 'DIRECT',
      status: 'ACTIVE',
      approvedBy: null,
      approvedAt: new Date(),
    });

    const contexts = await service.getAcademicContexts(studentAId);
    expect(contexts).toHaveLength(2);

    // Switching to Student B's context must be rejected
    await expect(
      service.setActiveContext(studentAId, { enrolmentId: eOther.id }),
    ).rejects.toThrow(ForbiddenException);

    // Switch Student A to Veterinary context
    await service.setActiveContext(studentAId, { enrolmentId: e2.id });
    const dash = await service.getDashboard(studentAId);
    expect(dash.activeContext?.enrolmentId).toBe(e2.id);
    expect(dash.activeContext?.pathwayName).toBe('Veterinary');

    // Honest empty/placeholder states (no fabricated marks/attendance)
    expect(dash.learningProgress.percentage).toBeNull();
    expect(dash.attendance.percentage).toBeNull();
    expect(e1.id).toBeDefined();
  });
});
