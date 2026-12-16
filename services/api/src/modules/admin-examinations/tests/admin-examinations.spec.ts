import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AssessmentsService } from '../../assessments/assessments.service';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { REQUIRED_PERMISSIONS_KEY } from '../../authorization/decorators/authorization.decorators';
import { AdminExaminationsController } from '../admin-examinations.controller';
import { AdminExaminationsService } from '../admin-examinations.service';

function makePrismaMock() {
  return {
    examination: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
    },
    examinationAttempt: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    examinationAuditLog: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    },
    studentCourseEnrolment: {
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
  };
}

function makeAssessmentsMock() {
  return {
    createExamination: jest.fn(),
    publishExamination: jest.fn(),
    cancelExamination: jest.fn(),
    publishAttemptResult: jest.fn(),
  };
}

describe('AdminExaminationsService & Controller', () => {
  it('enforces RBAC roles and academic.manage / academic.publish permissions', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, AdminExaminationsController);
    const classPerms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AdminExaminationsController);
    const publishPerms = Reflect.getMetadata(
      REQUIRED_PERMISSIONS_KEY,
      AdminExaminationsController.prototype.publishAttemptResult,
    );

    expect(roles).toEqual(['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN']);
    expect(classPerms).toEqual(['academic.manage']);
    expect(publishPerms).toEqual(['academic.publish']);
  });

  it('getSummary returns real counts for all 8 dashboard metrics', async () => {
    const prisma = makePrismaMock();
    prisma.examination.count
      .mockResolvedValueOnce(12) // total
      .mockResolvedValueOnce(8) // published
      .mockResolvedValueOnce(4) // draft
      .mockResolvedValueOnce(3) // upcoming
      .mockResolvedValueOnce(2) // active
      .mockResolvedValueOnce(3); // completed
    prisma.examinationAttempt.count
      .mockResolvedValueOnce(6) // pendingEvaluation
      .mockResolvedValueOnce(4); // resultsAwaitingRelease

    const service = new AdminExaminationsService(prisma as never, makeAssessmentsMock() as never);
    const summary = await service.getSummary();

    expect(summary).toEqual({
      totalExaminations: 12,
      publishedExaminations: 8,
      draftExaminations: 4,
      upcomingExaminations: 3,
      activeExaminations: 2,
      completedExaminations: 3,
      pendingEvaluation: 6,
      resultsAwaitingRelease: 4,
    });
  });

  it('getMonitoring distinguishes active, expired, submitted, and not-started without inferring submission', async () => {
    const prisma = makePrismaMock();
    const future = new Date(Date.now() + 30 * 60_000);
    const past = new Date(Date.now() - 30 * 60_000);

    prisma.examination.findUnique.mockResolvedValue({
      id: 'ex-1',
      title: 'Midterm',
      status: 'PUBLISHED',
      courseId: 'c-1',
      startAt: past,
      endAt: future,
      durationMinutes: 60,
      targets: [{ targetType: 'COURSE', targetId: 'c-1' }],
    });
    prisma.studentCourseEnrolment.findMany.mockResolvedValue([
      { studentId: 's-active' },
      { studentId: 's-expired' },
      { studentId: 's-submitted' },
      { studentId: 's-not-started' },
    ]);
    prisma.user.findMany.mockResolvedValue([
      { id: 's-active', email: 'a@x.com', profile: null, studentProfile: null },
      { id: 's-expired', email: 'b@x.com', profile: null, studentProfile: null },
      { id: 's-submitted', email: 'c@x.com', profile: null, studentProfile: null },
      { id: 's-not-started', email: 'd@x.com', profile: null, studentProfile: null },
    ]);
    prisma.examinationAttempt.findMany.mockResolvedValue([
      {
        id: 'att-1',
        studentId: 's-active',
        attemptNumber: 1,
        attemptStatus: 'IN_PROGRESS',
        startedAt: past,
        submittedAt: null,
        serverDeadlineAt: future,
      },
      {
        id: 'att-2',
        studentId: 's-expired',
        attemptNumber: 1,
        attemptStatus: 'IN_PROGRESS',
        startedAt: past,
        submittedAt: null,
        serverDeadlineAt: past,
      },
      {
        id: 'att-3',
        studentId: 's-submitted',
        attemptNumber: 1,
        attemptStatus: 'SUBMITTED',
        startedAt: past,
        submittedAt: past,
        serverDeadlineAt: future,
      },
    ]);

    const service = new AdminExaminationsService(prisma as never, makeAssessmentsMock() as never);
    const mon = await service.getMonitoring('ex-1');

    expect(mon.counts).toEqual({
      eligibleStudents: 4,
      startedAttempts: 3,
      activeAttempts: 1,
      submittedAttempts: 1,
      notStartedStudents: 1,
      expiredAttempts: 1,
    });
  });

  it('getResults only allows release when attempt is handed in and EVALUATED', async () => {
    const prisma = makePrismaMock();
    prisma.examination.findUnique.mockResolvedValue({
      id: 'ex-1',
      title: 'Finals',
      totalMarks: 100,
      passingMarks: 40,
      status: 'PUBLISHED',
    });
    prisma.examinationAttempt.findMany.mockResolvedValue([
      {
        id: 'att-active',
        studentId: 's-1',
        attemptNumber: 1,
        attemptStatus: 'IN_PROGRESS',
        resultStatus: 'PENDING',
        totalMarks: 100,
        marksObtained: 0,
        result: null,
      },
      {
        id: 'att-ready',
        studentId: 's-2',
        attemptNumber: 1,
        attemptStatus: 'SUBMITTED',
        resultStatus: 'EVALUATED',
        totalMarks: 100,
        marksObtained: 85,
        result: null,
      },
    ]);
    prisma.user.findMany.mockResolvedValue([
      { id: 's-1', email: 's1@x.com', profile: null, studentProfile: null },
      { id: 's-2', email: 's2@x.com', profile: null, studentProfile: null },
    ]);

    const service = new AdminExaminationsService(prisma as never, makeAssessmentsMock() as never);
    const res = await service.getResults('ex-1');

    expect(res.summary).toEqual({
      totalAttempts: 2,
      activeCount: 1,
      pendingEvaluationCount: 0,
      draftEvaluatedCount: 1,
      releasedCount: 0,
    });
    expect(res.results[0].canRelease).toBe(false);
    expect(res.results[1].canRelease).toBe(true);
  });

  it('publishAttemptResult enforces IDOR check and delegates to AssessmentsService', async () => {
    const prisma = makePrismaMock();
    const assessments = makeAssessmentsMock();
    prisma.examinationAttempt.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      examinationId: 'other-exam',
    });

    const service = new AdminExaminationsService(prisma as never, assessments as never);
    const actor = { userId: 'admin-1', roles: ['SUPER_ADMIN'] } as never;

    await expect(service.publishAttemptResult('ex-1', 'att-1', actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(assessments.publishAttemptResult).not.toHaveBeenCalled();

    prisma.examinationAttempt.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      examinationId: 'ex-1',
    });
    await service.publishAttemptResult('ex-1', 'att-1', actor);
    expect(assessments.publishAttemptResult).toHaveBeenCalledWith('att-1', actor);
  });

  it('updateExamination rejects edits on CANCELLED exams', async () => {
    const prisma = makePrismaMock();
    prisma.examination.findUnique.mockResolvedValue({
      id: 'ex-1',
      status: 'CANCELLED',
      startAt: new Date(),
      endAt: new Date(),
    });

    const service = new AdminExaminationsService(prisma as never, makeAssessmentsMock() as never);
    await expect(
      service.updateExamination('ex-1', { title: 'Updated' }, { userId: 'admin-1', roles: ['SUPER_ADMIN'] } as never),
    ).rejects.toThrow(BadRequestException);
  });

  it('AssessmentsService.publishExamination rejects CANCELLED or COMPLETED examinations (DEF-001)', async () => {
    const repo = {
      getExaminationById: jest.fn().mockResolvedValue({
        id: 'ex-1',
        courseId: null,
        createdBy: 'tut-1',
        status: 'CANCELLED',
      }),
    };
    const assessments = new AssessmentsService(repo as never, {} as never, {} as never, {} as never, {} as never);
    await expect(
      assessments.publishExamination('ex-1', { userId: 'admin-1', roles: ['SUPER_ADMIN'] } as never),
    ).rejects.toThrow(BadRequestException);
  });
});
