/**
 * EDU-TUTOR-E2E-004: a learner's own attendance page. The figures are checked against a real database in
 * scripts/e2e/tutor-lifecycle.e2e.js; these tests pin who is read and how the totals are formed.
 */
import { AttendanceService } from '../attendance.service';
import { MyAttendanceQueryDto } from '../attendance.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

function setup() {
  const prisma = {
    attendanceRecord: {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'PRESENT', _count: { _all: 2 } },
        { status: 'LATE', _count: { _all: 1 } },
        { status: 'ABSENT', _count: { _all: 1 } },
      ]),
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'r1', status: 'LATE', recordedAt: new Date('2026-12-01T10:00:00Z'),
          liveClass: { id: 'l1', title: 'Quadratics', startAt: new Date('2026-12-01T09:00:00Z'), endAt: new Date('2026-12-01T10:00:00Z'), courseId: 'c1', bookingType: 'GROUP', deliveryFormat: 'OFFLINE' },
        },
      ]),
    },
    $queryRaw: jest.fn().mockResolvedValue([
      { course_id: 'c1', course_title: 'Algebra', status: 'PRESENT', n: 2 },
      { course_id: 'c1', course_title: 'Algebra', status: 'LATE', n: 1 },
      { course_id: null, course_title: null, status: 'ABSENT', n: 1 },
    ]),
  };
  return { prisma, service: new AttendanceService(prisma as never) };
}

describe('a learner reads their own attendance', () => {
  it('reads the caller only, whatever else is asked', async () => {
    const { prisma, service } = setup();
    await service.getMyAttendance({ userId: 'me', roles: ['STUDENT'] } as never, { page: 2, limit: 10, studentId: 'someone-else' } as never);
    expect(prisma.attendanceRecord.groupBy.mock.calls[0][0].where).toEqual({ studentId: 'me' });
    expect(prisma.attendanceRecord.findMany.mock.calls[0][0]).toMatchObject({ where: { studentId: 'me' }, skip: 10, take: 10 });
    const sql = prisma.$queryRaw.mock.calls[0][0];
    expect(sql.values).toEqual(['me']);
  });

  it('counts present and late as attended, over marked classes only, as the report card does', async () => {
    const { service } = setup();
    const r = await service.getMyAttendance({ userId: 'me', roles: ['STUDENT'] } as never, {});
    expect(r.summary).toEqual({ present: 2, late: 1, excused: 0, absent: 1, totalSessions: 4, attendanceRate: 75 });
    expect(r.byCourse).toEqual([
      { courseId: null, courseTitle: null, present: 0, late: 0, excused: 0, absent: 1, totalSessions: 1, attendanceRate: 0 },
      { courseId: 'c1', courseTitle: 'Algebra', present: 2, late: 1, excused: 0, absent: 0, totalSessions: 3, attendanceRate: 100 },
    ]);
    expect(r.items[0]).toMatchObject({ classTitle: 'Quadratics', courseTitle: 'Algebra', status: 'LATE', deliveryFormat: 'OFFLINE' });
    expect(r.items[0]).not.toHaveProperty('notes');
    expect(r.total).toBe(4);
  });

  it('has no rate, rather than 0%, when no class has been marked', async () => {
    const { prisma, service } = setup();
    prisma.attendanceRecord.groupBy.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.attendanceRecord.findMany.mockResolvedValue([]);
    const r = await service.getMyAttendance({ userId: 'me', roles: ['STUDENT'] } as never, {});
    expect(r.summary).toEqual({ present: 0, late: 0, excused: 0, absent: 0, totalSessions: 0, attendanceRate: null });
    expect(r.items).toEqual([]);
  });

  it('refuses a page larger than 50 (unknown fields are refused by the global whitelist pipe)', async () => {
    const big = await validate(plainToInstance(MyAttendanceQueryDto, { limit: '500' }));
    expect(big.map((e) => e.property)).toEqual(['limit']);
    const ok = await validate(plainToInstance(MyAttendanceQueryDto, { page: '2', limit: '20' }));
    expect(ok).toEqual([]);
  });
});
