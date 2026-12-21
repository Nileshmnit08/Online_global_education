/**
 * EDU-TUTOR-E2E-004: Learn Mode lets a tutor enrol as a learner, but never on a course they teach. The rule is
 * also checked over HTTP against a real database in scripts/e2e/tutor-lifecycle.e2e.js and course-discovery.db.spec.
 */
import { ForbiddenException } from '@nestjs/common';
import { EnrolmentService } from '../enrolment.service';

jest.mock('../../learning-content/tutor-course-access', () => ({
  tutorCourseIds: jest.fn(async (_prisma: unknown, userId: string) => (userId === 'teacher-of-c1' ? ['c1'] : [])),
}));

function setup() {
  const validator = { validateCourseRegistration: jest.fn().mockResolvedValue({ courseId: 'c1', versionNumber: 1 }) };
  const repo = { createCourseEnrolment: jest.fn().mockResolvedValue({ id: 'e1', status: 'ACTIVE' }) };
  const audit = { recordAuditLog: jest.fn() };
  const service = new EnrolmentService(repo as never, {} as never, audit as never, validator as never, {} as never);
  return { service, repo, validator };
}

describe('a tutor learning on their own account', () => {
  it('cannot enrol on a course they teach, and nothing is written', async () => {
    const { service, repo, validator } = setup();
    await expect(service.registerForCourse({ userId: 'teacher-of-c1', roles: ['TUTOR'] } as never, { courseId: 'c1' }))
      .rejects.toThrow(ForbiddenException);
    expect(validator.validateCourseRegistration).not.toHaveBeenCalled();
    expect(repo.createCourseEnrolment).not.toHaveBeenCalled();
  });

  it('can enrol on another tutor’s course', async () => {
    const { service, repo } = setup();
    await expect(service.registerForCourse({ userId: 'other-tutor', roles: ['TUTOR'] } as never, { courseId: 'c1' }))
      .resolves.toMatchObject({ id: 'e1' });
    expect(repo.createCourseEnrolment).toHaveBeenCalledTimes(1);
  });

  it('leaves students alone: the course-teaching lookup is not even made for them', async () => {
    const { tutorCourseIds } = jest.requireMock('../../learning-content/tutor-course-access');
    tutorCourseIds.mockClear();
    const { service } = setup();
    await service.registerForCourse({ userId: 'teacher-of-c1', roles: ['STUDENT'] } as never, { courseId: 'c1' });
    expect(tutorCourseIds).not.toHaveBeenCalled();
  });
});
