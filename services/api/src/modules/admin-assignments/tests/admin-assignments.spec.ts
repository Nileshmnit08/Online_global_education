import { NotFoundException } from '@nestjs/common';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { REQUIRED_PERMISSIONS_KEY } from '../../authorization/decorators/authorization.decorators';
import { AdminAssignmentsController } from '../admin-assignments.controller';
import { AdminAssignmentsService } from '../admin-assignments.service';

function makePrismaMock() {
  return {
    assignment: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    assignmentSubmission: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    assignmentAuditLog: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    course: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    studentCourseEnrolment: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('AdminAssignmentsService & Controller', () => {
  it('enforces RBAC roles and academic.manage permission on controller', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, AdminAssignmentsController);
    const perms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AdminAssignmentsController);
    expect(roles).toEqual(['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN']);
    expect(perms).toEqual(['academic.manage']);
  });

  it('getSummary excludes IN_PROGRESS drafts from totalSubmissions and pendingEvaluation', async () => {
    const prisma = makePrismaMock();
    prisma.assignment.count
      .mockResolvedValueOnce(10) // total
      .mockResolvedValueOnce(7) // published
      .mockResolvedValueOnce(3) // draft
      .mockResolvedValueOnce(2) // overdue
      .mockResolvedValueOnce(4); // completed
    prisma.assignmentSubmission.count
      .mockResolvedValueOnce(25) // totalSubmissions (submittedAt != null)
      .mockResolvedValueOnce(5) // pendingEvaluation
      .mockResolvedValueOnce(1); // returnedForCorrection

    const service = new AdminAssignmentsService(prisma as never);
    const result = await service.getSummary();

    expect(result).toEqual({
      totalAssignments: 10,
      publishedAssignments: 7,
      draftAssignments: 3,
      completedAssignments: 4,
      totalSubmissions: 25,
      pendingEvaluation: 5,
      overdueAssignments: 2,
      returnedForCorrection: 1,
    });

    // Verify submittedAt: { not: null } is enforced on submission counts.
    for (const call of prisma.assignmentSubmission.count.mock.calls) {
      expect(call[0].where.submittedAt).toEqual({ not: null });
    }
  });

  it('listSubmissions marks IN_PROGRESS attempts as isSubmitted=false and hides unreleased marks', async () => {
    const prisma = makePrismaMock();
    prisma.assignment.findUnique.mockResolvedValue({
      id: 'a-1',
      title: 'Homework 1',
      dueAt: new Date('2026-12-20T00:00:00Z'),
      maximumMarks: 100,
      status: 'PUBLISHED',
    });
    prisma.assignmentSubmission.count.mockResolvedValue(2);
    prisma.assignmentSubmission.findMany.mockResolvedValue([
      {
        id: 'sub-draft',
        assignmentId: 'a-1',
        studentId: 'stu-1',
        attemptNumber: 1,
        submittedAt: null,
        submissionStatus: 'IN_PROGRESS',
        isLate: false,
        files: [],
        evaluations: [],
      },
      {
        id: 'sub-eval',
        assignmentId: 'a-1',
        studentId: 'stu-2',
        attemptNumber: 1,
        submittedAt: new Date('2026-12-15T10:00:00Z'),
        submissionStatus: 'EVALUATED',
        isLate: false,
        files: [{ id: 'f-1' }],
        evaluations: [
          {
            id: 'ev-1',
            marksObtained: 88,
            maximumMarks: 100,
            percentage: 88,
            evaluationStatus: 'DRAFT', // Not yet published!
            publishedAt: null,
          },
        ],
      },
    ]);
    prisma.user.findMany.mockResolvedValue([
      { id: 'stu-1', email: 's1@example.com', profile: { firstName: 'A', lastName: 'One', displayName: null }, studentProfile: { studentCode: 'ST01' } },
      { id: 'stu-2', email: 's2@example.com', profile: { firstName: 'B', lastName: 'Two', displayName: null }, studentProfile: { studentCode: 'ST02' } },
    ]);

    const service = new AdminAssignmentsService(prisma as never);
    const res = await service.listSubmissions('a-1', { page: 1, pageSize: 20 });

    expect(res.items[0].isSubmitted).toBe(false);
    expect(res.items[0].submissionStatus).toBe('IN_PROGRESS');
    expect(res.items[1].isSubmitted).toBe(true);
    expect(res.items[1].releasedMarks).toBeNull(); // DRAFT evaluation marks must not be exposed as released
  });

  it('getSubmissionDetail enforces IDOR check and never selects or returns privateNotes', async () => {
    const prisma = makePrismaMock();
    prisma.assignmentSubmission.findUnique.mockResolvedValue({
      id: 'sub-1',
      assignmentId: 'other-assignment',
      studentId: 'stu-1',
      assignment: { id: 'other-assignment', title: 'X', dueAt: new Date(), maximumMarks: 100, passingMarks: 40, courseId: 'c-1' },
      files: [],
      evaluations: [],
      revisionRequests: [],
    });

    const service = new AdminAssignmentsService(prisma as never);
    await expect(service.getSubmissionDetail('a-1', 'sub-1')).rejects.toThrow(NotFoundException);

    // Also verify select clause excludes privateNotes
    const selectArg = prisma.assignmentSubmission.findUnique.mock.calls[0][0].include.evaluations.select;
    expect(selectArg.privateNotes).toBeUndefined();
  });

  it('getAnalytics only queries PUBLISHED targeted assignments and computes rates accurately', async () => {
    const prisma = makePrismaMock();
    prisma.assignment.findMany.mockResolvedValue([
      {
        id: 'a-1',
        courseId: 'c-1',
        createdBy: 'tut-1',
        targets: [{ targetType: 'COURSE', targetId: 'c-1' }],
      },
    ]);
    prisma.course.findMany.mockResolvedValue([{ id: 'c-1', title: 'Physics', courseCode: 'PHY101' }]);
    prisma.user.findMany.mockResolvedValue([
      { id: 'tut-1', email: 't@example.com', profile: { firstName: 'Dr.', lastName: 'Ray', displayName: null } },
    ]);
    prisma.studentCourseEnrolment.findMany.mockResolvedValue([
      { courseId: 'c-1', studentId: 'stu-1' },
      { courseId: 'c-1', studentId: 'stu-2' },
    ]);
    prisma.assignmentSubmission.findMany.mockResolvedValue([
      { assignmentId: 'a-1', studentId: 'stu-1', submissionStatus: 'EVALUATED', isLate: true },
    ]);

    const service = new AdminAssignmentsService(prisma as never);
    const analytics = await service.getAnalytics({});

    expect(prisma.assignment.findMany.mock.calls[0][0].where).toMatchObject({
      status: 'PUBLISHED',
      targets: { some: {} },
    });
    expect(analytics.totals).toMatchObject({
      publishedTargetedAssignments: 1,
      expectedSubmissions: 2,
      totalHandedIn: 1,
      lateSubmissions: 1,
      evaluatedCount: 1,
      submissionRate: 50,
      completionRate: 50,
      lateSubmissionPercentage: 100,
    });
  });
});
