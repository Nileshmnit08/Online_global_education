/**
 * EDU-TUTOR-E2E-003: a tutor marks the register of the tutor's own classes only; the register lists seat holders
 * (STUDENT participants) only, never the tutor; and a student appears at most once in one submission.
 */
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { TutorAttendanceController } from '../attendance.controller';
import { AttendanceService } from '../attendance.service';

const tutor = { userId: 'tutor-user', roles: ['TUTOR'] } as never;
const started = new Date(Date.now() - 3600_000);

function prismaMock(owned = true) {
  const client = {
    tutorProfile: {
      findUnique: jest.fn().mockResolvedValue({ id: 'tutor-profile' }),
      findMany: jest.fn().mockResolvedValue([{ id: 'tutor-profile', professionalDisplayName: 'Dr Rao', user: null }]),
    },
    liveClass: {
      findFirst: jest.fn().mockResolvedValue(owned ? { id: 'cls' } : null),
      findUnique: jest.fn(),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    studentProfile: { findMany: jest.fn().mockResolvedValue([]) },
    attendanceRecord: { upsert: jest.fn().mockResolvedValue({ id: 'rec' }) },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };
  return client;
}

const participants = [
  { userId: 'tutor-user', participantRole: 'TUTOR', status: 'JOINED' },
  { userId: 'stu-1', participantRole: 'STUDENT', status: 'BOOKED' },
  { userId: 'stu-2', participantRole: 'STUDENT', status: 'BOOKED' },
];

describe('tutor attendance register', () => {
  it('is open to tutors and teachers only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, TutorAttendanceController)).toEqual(['TUTOR', 'TEACHER']);
  });

  it('answers another tutor’s class as not found, and a user with no tutor profile as forbidden', async () => {
    const prisma = prismaMock(false);
    const service = new AttendanceService(prisma as never);
    await expect(service.getTutorClassAttendance(tutor, 'cls')).rejects.toThrow(NotFoundException);
    await expect(service.submitTutorClassAttendance(tutor, 'cls', { entries: [{ studentId: 'stu-1', status: 'PRESENT' }] })).rejects.toThrow(NotFoundException);
    expect(prisma.liveClass.findFirst).toHaveBeenCalledWith({ where: { id: 'cls', tutorId: 'tutor-profile' }, select: { id: true } });
    expect(prisma.attendanceRecord.upsert).not.toHaveBeenCalled();

    prisma.tutorProfile.findUnique.mockResolvedValue(null);
    await expect(service.getTutorClassAttendance(tutor, 'cls')).rejects.toThrow(ForbiddenException);
  });

  it('lists only seat holders, with the tutor’s name taken from the tutor profile', async () => {
    const prisma = prismaMock();
    prisma.liveClass.findUnique.mockResolvedValue({
      id: 'cls', title: 'Algebra', status: 'SCHEDULED', startAt: started, endAt: new Date(), tutorId: 'tutor-profile',
      bookingType: 'GROUP', deliveryFormat: 'OFFLINE', venueName: 'Room 4', participants, attendanceRecords: [],
    });
    const register = await new AttendanceService(prisma as never).getTutorClassAttendance(tutor, 'cls');
    expect(register.participants.map((p) => p.studentId)).toEqual(['stu-1', 'stu-2']);
    expect(register.tutorName).toBe('Dr Rao');
    expect(register).toMatchObject({ bookingType: 'GROUP', deliveryFormat: 'OFFLINE', venueName: 'Room 4' });
    expect(prisma.tutorProfile.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['tutor-profile'] } } }));
  });

  it('refuses to mark the tutor, an outsider, or the same student twice; records the rest as the tutor', async () => {
    const prisma = prismaMock();
    prisma.liveClass.findUnique.mockResolvedValue({ id: 'cls', status: 'SCHEDULED', startAt: started, participants });
    const service = new AttendanceService(prisma as never);
    const submit = (entries: { studentId: string; status: 'PRESENT' | 'ABSENT' }[]) => service.submitTutorClassAttendance(tutor, 'cls', { entries });

    await expect(submit([{ studentId: 'tutor-user', status: 'PRESENT' }])).rejects.toThrow(BadRequestException);
    await expect(submit([{ studentId: 'outsider', status: 'PRESENT' }])).rejects.toThrow(BadRequestException);
    await expect(submit([{ studentId: 'stu-1', status: 'PRESENT' }, { studentId: 'stu-1', status: 'ABSENT' }])).rejects.toThrow('only once');
    expect(prisma.attendanceRecord.upsert).not.toHaveBeenCalled();

    await submit([{ studentId: 'stu-1', status: 'PRESENT' }, { studentId: 'stu-2', status: 'ABSENT' }]);
    expect(prisma.attendanceRecord.upsert).toHaveBeenCalledTimes(2);
    for (const [arg] of prisma.attendanceRecord.upsert.mock.calls) {
      expect(arg.create.recordedBy).toBe('tutor-user');
    }
  });

  it('refuses a register before the class starts', async () => {
    const prisma = prismaMock();
    prisma.liveClass.findUnique.mockResolvedValue({ id: 'cls', status: 'SCHEDULED', startAt: new Date(Date.now() + 3600_000), participants });
    await expect(new AttendanceService(prisma as never).submitTutorClassAttendance(tutor, 'cls', { entries: [{ studentId: 'stu-1', status: 'PRESENT' }] }))
      .rejects.toThrow(BadRequestException);
  });
});
