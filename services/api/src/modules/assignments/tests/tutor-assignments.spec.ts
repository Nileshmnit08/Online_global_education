import { ForbiddenException } from '@nestjs/common';
import { recipientStatus, TutorAssignmentsService } from '../tutor-assignments.service';

const now = new Date('2026-12-15T10:00:00Z');
const future = new Date('2026-12-20T10:00:00Z');
const past = new Date('2026-12-10T10:00:00Z');

describe('recipientStatus', () => {
  it('is PENDING with no attempts and a future due date', () => {
    expect(recipientStatus([], future, now)).toBe('PENDING');
  });
  it('is OVERDUE with no hand-in after the due date', () => {
    expect(recipientStatus([], past, now)).toBe('OVERDUE');
    expect(recipientStatus([{ submissionStatus: 'IN_PROGRESS', attemptNumber: 1 }], past, now)).toBe('OVERDUE');
  });
  it('treats handed-in work as SUBMITTED even when past due', () => {
    expect(recipientStatus([{ submissionStatus: 'LATE_SUBMITTED', attemptNumber: 1 }], past, now)).toBe('SUBMITTED');
  });
  it('uses only the latest attempt', () => {
    expect(
      recipientStatus(
        [
          { submissionStatus: 'EVALUATED', attemptNumber: 1 },
          { submissionStatus: 'RETURNED_FOR_REVISION', attemptNumber: 2 },
        ],
        future,
        now,
      ),
    ).toBe('RETURNED');
  });
  it('is EVALUATED after release', () => {
    expect(recipientStatus([{ submissionStatus: 'EVALUATED', attemptNumber: 1 }], past, now)).toBe('EVALUATED');
  });
});

describe('TutorAssignmentsService scoping', () => {
  function build(overrides: Record<string, unknown> = {}) {
    const prisma: any = {
      // The courses the tutor teaches come from one raw query (`tutorCourseIds`); none by default.
      $queryRaw: jest.fn().mockResolvedValue([]),
      studentCourseEnrolment: { findMany: jest.fn().mockResolvedValue([]) },
      assignment: { findMany: jest.fn().mockResolvedValue([]) },
      ...overrides,
    };
    return { prisma, service: new TutorAssignmentsService(prisma) };
  }

  it('rejects eligible-students for a course the tutor does not teach, without querying enrolments', async () => {
    const { prisma, service } = build();
    await expect(service.eligibleStudents('tutor-1', '11111111-1111-4111-8111-111111111111')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.studentCourseEnrolment.findMany).not.toHaveBeenCalled();
  });

  it('returns no students and no assignments for a tutor with no courses', async () => {
    const { service } = build();
    expect((await service.eligibleStudents('tutor-1')).items).toEqual([]);
    const o = await service.overview('tutor-1');
    expect(o.totals.totalAssignments).toBe(0);
    expect(o.items).toEqual([]);
  });

  it('counts each recipient independently in the overview', async () => {
    const courseId = '22222222-2222-4222-8222-222222222222';
    const { service } = build({
      $queryRaw: jest.fn().mockResolvedValue([{ course_id: courseId }]),
      course: { findMany: jest.fn().mockResolvedValue([{ id: courseId, title: 'Maths', subjectId: 's1', subject: { name: 'Mathematics' } }]) },
      assignment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'a1', title: 'Algebra', status: 'PUBLISHED', courseId, dueAt: future, createdAt: past,
            targets: [
              { targetType: 'STUDENT', targetId: 'rahul' },
              { targetType: 'STUDENT', targetId: 'amit' },
              { targetType: 'STUDENT', targetId: 'neha' },
            ],
          },
        ]),
      },
      assignmentSubmission: {
        findMany: jest.fn().mockResolvedValue([
          { assignmentId: 'a1', studentId: 'amit', submissionStatus: 'SUBMITTED', attemptNumber: 1 },
          { assignmentId: 'a1', studentId: 'neha', submissionStatus: 'EVALUATED', attemptNumber: 1 },
        ]),
      },
    });
    const o = await service.overview('tutor-1', now);
    expect(o.items[0].counts).toMatchObject({ PENDING: 1, SUBMITTED: 1, EVALUATED: 1 });
    expect(o.items[0].subjectName).toBe('Mathematics');
    expect(o.totals).toMatchObject({ totalAssignments: 1, pending: 1, submitted: 1, evaluated: 1, overdue: 0 });
  });

  it('loads options with course status, grade level and batched eligibleStudentCount', async () => {
    const courseId = '22222222-2222-4222-8222-222222222222';
    const subjectId = '33333333-3333-4333-8333-333333333333';
    const { service } = build({
      $queryRaw: jest.fn().mockResolvedValue([{ course_id: courseId }]),
      tutorProfile: { findUnique: jest.fn().mockResolvedValue({ id: 'tp-1', subjectExpertise: [{ subjectId }] }) },
      course: {
        findMany: jest.fn().mockResolvedValue([
          { id: courseId, title: 'Cell Biology', subjectId, status: 'PUBLISHED', educationLevel: { name: 'Grade 11' } },
        ]),
      },
      studentCourseEnrolment: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([{ courseId, _count: { studentId: 12 } }]),
      },
      subject: { findMany: jest.fn().mockResolvedValue([{ id: subjectId, name: 'Biology' }]) },
    });
    const res = await service.options('tutor-1');
    expect(res.hasExpertise).toBe(true);
    expect(res.subjects).toEqual([{ id: subjectId, name: 'Biology' }]);
    expect(res.courses[0]).toMatchObject({
      id: courseId,
      title: 'Cell Biology',
      status: 'PUBLISHED',
      educationLevelName: 'Grade 11',
      eligibleStudentCount: 12,
    });
  });

  it('bounds eligibleStudents results with limit', async () => {
    const courseId = '22222222-2222-4222-8222-222222222222';
    const enrolments = [
      { studentId: 's1', courseId },
      { studentId: 's2', courseId },
      { studentId: 's3', courseId },
    ];
    const { service } = build({
      $queryRaw: jest.fn().mockResolvedValue([{ course_id: courseId }]),
      studentCourseEnrolment: { findMany: jest.fn().mockResolvedValue(enrolments) },
      userProfile: {
        findMany: jest.fn().mockResolvedValue([
          { userId: 's1', displayName: 'Aarav', firstName: 'Aarav', lastName: null },
          { userId: 's2', displayName: 'Diya', firstName: 'Diya', lastName: null },
          { userId: 's3', displayName: 'Kabir', firstName: 'Kabir', lastName: null },
        ]),
      },
      studentProfile: { findMany: jest.fn().mockResolvedValue([]) },
      course: { findMany: jest.fn().mockResolvedValue([{ id: courseId, title: 'Bio', subjectId: 'sub1' }]) },
    });
    const res = await service.eligibleStudents('tutor-1', courseId, undefined, 2);
    expect(res.items).toHaveLength(2);
    expect(res.items.map((i) => i.name)).toEqual(['Aarav', 'Diya']);
  });
});
