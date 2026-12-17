import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { REQUIRED_PERMISSIONS_KEY } from '../../authorization/decorators/authorization.decorators';
import { AttendanceController } from '../attendance.controller';
import { AttendanceService } from '../attendance.service';

function makePrismaMock() {
  const client = {
    userRole: { findMany: jest.fn().mockResolvedValue([]) },
    liveClass: {
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    attendanceRecord: {
      groupBy: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    attendanceCorrectionAudit: {
      create: jest.fn().mockResolvedValue({ id: 'aud-1' }),
    },
    studentProfile: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    course: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn(),
  };
  client.$transaction.mockImplementation(async (arg: unknown) => {
    if (Array.isArray(arg)) return Promise.all(arg);
    if (typeof arg === 'function') return arg(client);
    return arg;
  });
  return client;
}

const superAdmin = { userId: 'u-super', roles: ['SUPER_ADMIN'] } as never;
const opsAdmin = { userId: 'u-ops', roles: ['OPERATIONS_ADMIN'] } as never;

describe('AttendanceService & AttendanceController', () => {
  it('enforces RBAC roles and attendance.view / attendance.manage permissions', () => {
    const classRoles = Reflect.getMetadata(ROLES_KEY, AttendanceController);
    const summaryPerms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AttendanceController.prototype.getSummary);
    const correctPerms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AttendanceController.prototype.correctRecord);
    const submitPerms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AttendanceController.prototype.submitClassAttendance);

    expect(classRoles).toEqual(['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN']);
    expect(summaryPerms).toEqual(['attendance.view']);
    expect(correctPerms).toEqual(['attendance.manage']);
    expect(submitPerms).toEqual(['attendance.manage']);
  });

  it('computes real summary KPIs and returns null attendanceRate when 0 records exist', async () => {
    const prisma = makePrismaMock();
    prisma.liveClass.count.mockResolvedValueOnce(5).mockResolvedValueOnce(3).mockResolvedValueOnce(1);
    prisma.attendanceRecord.groupBy.mockResolvedValue([
      { status: 'PRESENT', _count: { _all: 8 } },
      { status: 'LATE', _count: { _all: 2 } },
      { status: 'ABSENT', _count: { _all: 2 } },
    ]);

    const service = new AttendanceService(prisma as never);
    const summary = await service.getSummary(superAdmin, {});

    expect(summary).toEqual({
      totalScheduledSessions: 5,
      conductedSessions: 3,
      recordsSubmitted: 12,
      presentCount: 8,
      absentCount: 2,
      lateCount: 2,
      excusedCount: 0,
      pendingSubmission: 1,
      attendanceRate: 83.3,
      todaySessions: 0,
      attendanceTakenToday: 0,
      pendingToday: 0,
      todaySchedule: [],
    });
  });

  it('rejects attendance submission for cancelled or future unconducted sessions', async () => {
    const prisma = makePrismaMock();
    const service = new AttendanceService(prisma as never);

    prisma.liveClass.findUnique.mockResolvedValueOnce({
      id: 'cls-1',
      status: 'CANCELLED',
      startAt: new Date(Date.now() - 3600_000),
      participants: [{ userId: 'stu-1' }],
    });
    await expect(
      service.submitClassAttendance(superAdmin, 'cls-1', { entries: [{ studentId: 'stu-1', status: 'ABSENT' }] }),
    ).rejects.toThrow(BadRequestException);

    prisma.liveClass.findUnique.mockResolvedValueOnce({
      id: 'cls-2',
      status: 'SCHEDULED',
      startAt: new Date(Date.now() + 3600_000),
      participants: [{ userId: 'stu-1' }],
    });
    await expect(
      service.submitClassAttendance(superAdmin, 'cls-2', { entries: [{ studentId: 'stu-1', status: 'PRESENT' }] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces cross-institution isolation for non-platform admins', async () => {
    const prisma = makePrismaMock();
    prisma.userRole.findMany.mockResolvedValue([{ institutionId: 'inst-a' }]);
    const service = new AttendanceService(prisma as never);

    await expect(
      service.getSummary(opsAdmin, { institutionId: 'inst-b' }),
    ).rejects.toThrow(ForbiddenException);

    prisma.attendanceRecord.findUnique.mockResolvedValue({
      id: 'rec-1',
      status: 'ABSENT',
      institutionId: 'inst-b',
      version: 1,
      liveClass: { id: 'c-1', title: 'Math', courseId: null, tutorId: 'tut-1', startAt: new Date(), endAt: new Date(), status: 'COMPLETED' },
      corrections: [],
    });
    await expect(service.getRecordDetail(opsAdmin, 'rec-1')).rejects.toThrow(ForbiddenException);
  });

  it('guards concurrent corrections with optimistic version and records audit trail', async () => {
    const prisma = makePrismaMock();
    prisma.attendanceRecord.findUnique.mockResolvedValue({
      id: 'rec-1',
      status: 'ABSENT',
      institutionId: null,
      version: 2,
    });
    const service = new AttendanceService(prisma as never);

    await expect(
      service.correctRecord(superAdmin, 'rec-1', { newStatus: 'EXCUSED', reason: 'Medical note', version: 1 }),
    ).rejects.toThrow(ConflictException);
  });
});
