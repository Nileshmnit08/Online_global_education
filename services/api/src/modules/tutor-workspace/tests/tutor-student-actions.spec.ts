import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { TutorWorkspaceService } from '../tutor-workspace.service';

jest.mock('../../learning-content/tutor-course-access', () => ({
  tutorCourseIds: jest.fn(),
}));

import { tutorCourseIds } from '../../learning-content/tutor-course-access';

const mockTutorCourseIds = tutorCourseIds as jest.MockedFunction<typeof tutorCourseIds>;

function makePrismaMock() {
  const tx = {
    studentCourseEnrolment: { update: jest.fn().mockResolvedValue({}) },
    authorizationAuditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return {
    course: { findUnique: jest.fn(), findMany: jest.fn() },
    user: { findFirst: jest.fn(), findMany: jest.fn() },
    userProfile: { findMany: jest.fn() },
    userDocument: { findMany: jest.fn() },
    studentCourseEnrolment: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    authorizationAuditLog: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    tx,
  };
}

describe('Tutor Add Student & Verify Student (EDU-TUTOR-STUDENTS-UI-001 Addendum)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows an authorized tutor to add an eligible student as PENDING and records audit log', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue(['course-1']);
    prisma.course.findUnique.mockResolvedValue({ id: 'course-1', title: 'Physics 101', status: 'PUBLISHED' });
    prisma.user.findFirst.mockResolvedValue({
      id: 'student-1',
      profile: { firstName: 'Aarav', lastName: 'Sharma', displayName: null },
      studentProfile: { studentCode: 'STU1001' },
    });
    prisma.studentCourseEnrolment.findFirst.mockResolvedValue(null);
    prisma.studentCourseEnrolment.create.mockResolvedValue({
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'PENDING',
      enrolmentSource: 'TUTOR_ADDED',
      createdAt: new Date('2026-12-17T10:00:00Z'),
    });

    const service = new TutorWorkspaceService(prisma as never);
    const result = await service.addStudentToCourse('tutor-1', { courseId: 'course-1', studentId: 'student-1' });

    expect(result.status).toBe('PENDING');
    expect(result.source).toBe('TUTOR_ADDED');
    expect(prisma.authorizationAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorUserId: 'tutor-1',
          targetUserId: 'student-1',
          action: 'TUTOR_STUDENT_ADDED',
          resourceId: 'enr-1',
        }),
      }),
    );
  });

  it('blocks unauthorized or removed tutors from adding students to another course', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue([]);

    const service = new TutorWorkspaceService(prisma as never);
    await expect(
      service.addStudentToCourse('removed-tutor', { courseId: 'course-1', studentId: 'student-1' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents duplicate active or pending enrolments on addStudentToCourse', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue(['course-1']);
    prisma.course.findUnique.mockResolvedValue({ id: 'course-1', title: 'Physics 101', status: 'PUBLISHED' });
    prisma.user.findFirst.mockResolvedValue({ id: 'student-1', profile: null, studentProfile: null });
    prisma.studentCourseEnrolment.findFirst.mockResolvedValue({ id: 'enr-existing', status: 'ACTIVE' });

    const service = new TutorWorkspaceService(prisma as never);
    await expect(
      service.addStudentToCourse('tutor-1', { courseId: 'course-1', studentId: 'student-1' }),
    ).rejects.toThrow(ConflictException);
  });

  it('allows an authorized tutor to approve a pending student verification', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue(['course-1']);
    prisma.studentCourseEnrolment.findUnique.mockResolvedValue({
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'PENDING',
    });

    const service = new TutorWorkspaceService(prisma as never);
    const result = await service.verifyStudentEnrolment('tutor-1', 'enr-1', { decision: 'APPROVE' });

    expect(result).toEqual({
      id: 'enr-1',
      verificationStatus: 'VERIFIED',
      enrolmentStatus: 'ACTIVE',
      decision: 'APPROVE',
    });
    expect(prisma.tx.studentCourseEnrolment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'ACTIVE' } }),
    );
    expect(prisma.tx.authorizationAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'TUTOR_STUDENT_VERIFICATION', resourceId: 'enr-1' }),
      }),
    );
  });

  it('rejects unauthorized verification attempts when tutor is removed from course', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue([]);
    prisma.studentCourseEnrolment.findUnique.mockResolvedValue({
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'PENDING',
    });

    const service = new TutorWorkspaceService(prisma as never);
    await expect(
      service.verifyStudentEnrolment('removed-tutor', 'enr-1', { decision: 'APPROVE' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires a reason for REJECT/REQUEST_INFO and preserves rejection history', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue(['course-1']);
    prisma.studentCourseEnrolment.findUnique.mockResolvedValue({
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'PENDING',
    });

    const service = new TutorWorkspaceService(prisma as never);
    await expect(
      service.verifyStudentEnrolment('tutor-1', 'enr-1', { decision: 'REJECT', reason: '   ' }),
    ).rejects.toThrow(BadRequestException);

    const rejected = await service.verifyStudentEnrolment('tutor-1', 'enr-1', {
      decision: 'REJECT',
      reason: 'Missing prerequisite document',
    });
    expect(rejected.verificationStatus).toBe('REJECTED');
    expect(rejected.enrolmentStatus).toBe('DROPPED');
  });

  it('prevents duplicate approval on already-verified enrolment', async () => {
    const prisma = makePrismaMock();
    mockTutorCourseIds.mockResolvedValue(['course-1']);
    prisma.studentCourseEnrolment.findUnique.mockResolvedValue({
      id: 'enr-1',
      studentId: 'student-1',
      courseId: 'course-1',
      status: 'ACTIVE',
    });
    prisma.authorizationAuditLog.findFirst.mockResolvedValue({
      newValue: { decision: 'APPROVE' },
    });

    const service = new TutorWorkspaceService(prisma as never);
    await expect(
      service.verifyStudentEnrolment('tutor-1', 'enr-1', { decision: 'APPROVE' }),
    ).rejects.toThrow(ConflictException);
  });
});
