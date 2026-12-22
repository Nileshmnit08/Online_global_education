import 'reflect-metadata';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { AcademicService } from '../../academic/academic.service';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { ProfileCompletionService } from '../../users/profile-completion.service';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import { StudentsController } from '../students.controller';
import { StudentsService } from '../students.service';
import { InMemoryStudentsRepository } from './in-memory-students.repository';

describe('StudentsService & StudentsController — My Tutors (EDU-STUDENT-PROFILE-TUTOR-001)', () => {
  let studentsRepo: InMemoryStudentsRepository;
  let service: StudentsService;
  let controller: StudentsController;

  beforeEach(() => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const academicRepo = new InMemoryAcademicRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    studentsRepo = new InMemoryStudentsRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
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
    controller = new StudentsController(service);
  });

  it('enforces @Roles("STUDENT") on GET /api/v1/students/me/tutors', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, StudentsController.prototype.getAssignedTutors);
    expect(roles).toEqual(['STUDENT']);
  });

  it('returns an empty list when the student has no active tutor-course associations', async () => {
    await expect(service.getAssignedTutors('student-1')).resolves.toEqual([]);
  });

  it('derives tutors solely from the authenticated userId and isolates students', async () => {
    studentsRepo.assignedTutors.set('student-a', [
      {
        tutorId: 'tutor-1',
        displayName: 'Dr. Rao',
        headline: 'Senior Physics Mentor',
        isVerified: true,
        publicSlug: 'dr-rao',
        subjects: ['Physics'],
        courses: [
          {
            courseId: 'c1',
            courseTitle: 'Mechanics',
            subjectName: 'Physics',
            educationLevelName: 'Class 10',
            institutionId: null,
            enrolmentStatus: 'ACTIVE',
            associationStatus: 'ACTIVE',
            associatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        associationStatus: 'ACTIVE',
        associatedAt: '2026-12-01T00:00:00.000Z',
      },
    ]);

    const resA = await controller.getAssignedTutors({
      userId: 'student-a',
      sessionId: 's1',
      roles: ['STUDENT'],
      email: 'a@example.test',
      mobileNumber: null,
    });
    const resB = await controller.getAssignedTutors({
      userId: 'student-b',
      sessionId: 's2',
      roles: ['STUDENT'],
      email: 'b@example.test',
      mobileNumber: null,
    });

    expect(resA).toHaveLength(1);
    expect(resA[0].displayName).toBe('Dr. Rao');
    expect(resB).toEqual([]);
  });
});
