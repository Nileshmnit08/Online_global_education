import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { REQUIRED_PERMISSIONS_KEY } from '../../authorization/decorators/authorization.decorators';
import { AdminAcademicReportsController } from '../admin-academic-reports.controller';
import { AdminAcademicReportsService } from '../admin-academic-reports.service';

function makePrismaMock() {
  return {
    user: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    course: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    studentCourseProgress: {
      aggregate: jest.fn().mockResolvedValue({ _avg: { progressPercentage: null }, _count: { _all: 0 } }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    examinationResult: {
      aggregate: jest.fn().mockResolvedValue({ _avg: { percentage: null }, _count: { _all: 0 } }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    assignment: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    assignmentSubmission: {
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue([]),
      findMany: jest.fn().mockResolvedValue([]),
    },
    studentCourseEnrolment: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    analyticsStudentSnapshot: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    liveClass: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    assignmentEvaluation: {
      groupBy: jest.fn().mockResolvedValue([]),
    },
    analyticsAuditLog: {
      create: jest.fn().mockResolvedValue({ id: 'log-1' }),
    },
  };
}

describe('AdminAcademicReportsService & Controller', () => {
  it('enforces RBAC roles and report.view permission', () => {
    const classRoles = Reflect.getMetadata(ROLES_KEY, AdminAcademicReportsController);
    const classPerms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AdminAcademicReportsController);
    const exportRoles = Reflect.getMetadata(
      ROLES_KEY,
      AdminAcademicReportsController.prototype.exportReport,
    );

    expect(classRoles).toEqual(['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN']);
    expect(classPerms).toEqual(['report.view']);
    expect(exportRoles).toEqual(['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN']);
  });

  it('getOverview handles zero denominators safely and discloses attendance unavailability', async () => {
    const prisma = makePrismaMock();
    const service = new AdminAcademicReportsService(prisma as never);
    const overview = await service.getOverview({});

    expect(overview.metrics.assignmentCompletionRate).toBe(0);
    expect(overview.metrics.averageExaminationScore).toBe(0);
    expect(overview.metrics.courseCompletionRate).toBe(0);
    expect(overview.metrics.averageAttendance).toBeNull();
    expect(overview.metrics.attendanceAvailability.status).toBe('UNAVAILABLE');
  });

  it('getAtRiskStudents flags deterministic indicators without inventing risk scores', async () => {
    const prisma = makePrismaMock();
    const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'stu-1',
        email: 'risk@example.com',
        createdAt: oldDate,
        profile: { firstName: 'Sam', lastName: 'Lee', displayName: null },
        studentProfile: { studentCode: 'ST99' },
      },
    ]);
    prisma.examinationResult.findMany.mockResolvedValue([
      { studentId: 'stu-1', percentage: 32 },
    ]);
    prisma.studentCourseProgress.findMany.mockResolvedValue([
      { studentId: 'stu-1', progressPercentage: 10, updatedAt: oldDate },
    ]);

    const service = new AdminAcademicReportsService(prisma as never);
    const res = await service.getAtRiskStudents({});

    expect(res.total).toBe(1);
    expect(res.items[0].indicators).toEqual([
      'LOW_EXAM_PERFORMANCE (<40%)',
      'INCOMPLETE_COURSE_PROGRESS (<20% after 30d)',
      'EXTENDED_INACTIVITY (>14d)',
    ]);
  });

  it('listTutorPerformance discloses insufficient sample sizes', async () => {
    const prisma = makePrismaMock();
    prisma.user.count.mockResolvedValue(1);
    prisma.user.findMany.mockResolvedValue([
      { id: 'tut-1', email: 't@example.com', profile: { firstName: 'Jane', lastName: 'Doe', displayName: null } },
    ]);
    prisma.liveClass.findMany.mockResolvedValue([
      { tutorId: 'tut-1', courseId: 'c-1', status: 'COMPLETED' },
      { tutorId: 'tut-1', courseId: 'c-1', status: 'COMPLETED' },
    ]);

    const service = new AdminAcademicReportsService(prisma as never);
    const res = await service.listTutorPerformance({});

    expect(res.items[0].sampleDisclosure).toContain('INSUFFICIENT_SAMPLE');
    expect(res.items[0].classCompletionRate).toBe(100);
  });

  it('exportReport sanitizes CSV cells, supports PDF, and writes audit log', async () => {
    const prisma = makePrismaMock();
    prisma.user.count.mockResolvedValue(1);
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'stu-1',
        email: 's@example.com',
        accountStatus: 'ACTIVE',
        profile: { firstName: '=CMD()', lastName: 'Test', displayName: null },
        studentProfile: { studentCode: 'ST01' },
      },
    ]);

    const service = new AdminAcademicReportsService(prisma as never);
    const csvRes = await service.exportReport({ type: 'student', format: 'csv' }, 'admin-1');
    expect(csvRes.contentType).toContain('text/csv');
    expect(String(csvRes.body)).toContain("'=CMD() Test");
    expect(prisma.analyticsAuditLog.create).toHaveBeenCalledTimes(1);

    const pdfRes = await service.exportReport({ type: 'student', format: 'pdf' }, 'admin-1');
    expect(pdfRes.contentType).toBe('application/pdf');
    expect(Buffer.isBuffer(pdfRes.body)).toBe(true);
    expect((pdfRes.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });
});
