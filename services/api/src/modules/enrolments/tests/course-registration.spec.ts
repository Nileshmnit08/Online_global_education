import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { EnrolmentController } from '../enrolment.controller';
import { EnrolmentService } from '../enrolment.service';
import { InMemoryEnrolmentRepository } from './in-memory-enrolment.repository';

const student = { userId: 'student-1', roles: ['STUDENT'] } as AuthenticatedUser;
const other = { userId: 'student-2', roles: ['STUDENT'] } as AuthenticatedUser;

function setup() {
  const repo = new InMemoryEnrolmentRepository();
  const audit = { recordAuditLog: jest.fn() };
  const validator = {
    validateCourseRegistration: jest.fn(async ({ courseId }: { courseId: string }) => ({ courseId, versionNumber: 1 })),
  };
  const service = new EnrolmentService(repo, {} as never, audit as never, validator as never);
  return { repo, audit, service };
}

describe('course registration', () => {
  it('is limited to students, tutors in learn mode, and staff who could already override prerequisites', () => {
    for (const route of [EnrolmentController.prototype.registerCourse, EnrolmentController.prototype.cancelCourse]) {
      const roles = Reflect.getMetadata(ROLES_KEY, route) as string[];
      expect(roles).toContain('STUDENT');
      expect(roles).toContain('TUTOR');
      expect(roles).not.toContain('PARENT');
    }
  });

  it('refuses a second open enrolment even when validation was passed twice', async () => {
    const { service } = setup();
    await service.registerForCourse(student, { courseId: 'c1' });
    await expect(service.registerForCourse(student, { courseId: 'c1' })).rejects.toThrow(ConflictException);
  });

  it('keeps the cancelled record and allows enrolling again', async () => {
    const { service, audit } = setup();
    const first = await service.registerForCourse(student, { courseId: 'c1' });
    await expect(service.cancelCourseRegistration(student, first.id)).resolves.toMatchObject({ status: 'DROPPED' });
    await service.registerForCourse(student, { courseId: 'c1' });

    const history = await service.getMyCourses(student.userId);
    expect(history.map((e) => e.status).sort()).toEqual(['ACTIVE', 'DROPPED']);
    expect(history.find((e) => e.status === 'DROPPED')).toMatchObject({ canCancel: false, course: { id: 'c1' } });
    expect(audit.recordAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'COURSE_REGISTRATION_CANCELLED' }));
  });

  it('does not reveal or change another student’s enrolment', async () => {
    const { service, repo } = setup();
    const mine = await service.registerForCourse(student, { courseId: 'c1' });
    await expect(service.cancelCourseRegistration(other, mine.id)).rejects.toThrow(NotFoundException);
    expect(await service.getMyCourses(other.userId)).toEqual([]);
    expect((await repo.findCourseEnrolment(mine.id))!.status).toBe('ACTIVE');
  });

  it.each(['COMPLETED', 'DROPPED'])('will not cancel a %s enrolment', async (status) => {
    const { service, repo } = setup();
    const rec = await service.registerForCourse(student, { courseId: 'c1' });
    (await repo.findCourseEnrolment(rec.id))!.status = status;
    await expect(service.cancelCourseRegistration(student, rec.id)).rejects.toThrow(ConflictException);
  });

  it('will not cancel an enrolment arranged by an institution or administrator', async () => {
    const { service, repo } = setup();
    const rec = await service.registerForCourse(student, { courseId: 'c1' });
    (await repo.findCourseEnrolment(rec.id))!.enrolmentSource = 'ADMIN';
    await expect(service.cancelCourseRegistration(student, rec.id)).rejects.toThrow(ForbiddenException);
  });
});
