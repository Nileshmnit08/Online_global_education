import { ForbiddenException } from '@nestjs/common';
import { ParentAcademicRecordService, letterGrade } from '../academic-record/parent-academic-record.service';

/** EDU-PAR-004: the parent's monthly attendance, results and feedback reads. */

const PARENT = 'parent-1';
const CHILD = 'child-1';
const OTHER_CHILD = 'child-2';

type Perm = { permissionCode: string; permissionStatus: string };

function makeRepo(perms: string[], status = 'ACTIVE') {
  const logs: { resourceType: string; studentId: string }[] = [];
  return {
    logs,
    listRelationshipsForGuardian: jest.fn(async (guardian: string) =>
      guardian === PARENT ? [{ id: 'rel-1', studentId: CHILD, guardianUserId: PARENT, accessStatus: status }] : [],
    ),
    getPermissionsForRelationship: jest.fn(async (): Promise<Perm[]> => [
      ...perms.map((p) => ({ permissionCode: p, permissionStatus: 'GRANTED' })),
      { permissionCode: 'VIEW_FEES', permissionStatus: 'REVOKED' },
    ]),
    recordDashboardAccessLog: jest.fn(async (log: { resourceType: string; studentId: string }) => {
      logs.push(log);
      return log;
    }),
  };
}

const cls = (date: string, title = '[TEST] Mathematics class', courseId = 'course-m') => ({
  id: `class-${date}`, title, startAt: new Date(`${date}T10:00:00Z`), endAt: new Date(`${date}T11:00:00Z`), courseId,
});

function makePrisma(over: Partial<Record<string, unknown>> = {}) {
  const calls: Record<string, unknown[]> = {};
  const track = (name: string, rows: unknown[]) => jest.fn(async (args: unknown) => {
    (calls[name] ??= []).push(args);
    return rows;
  });
  return {
    calls,
    attendanceRecord: {
      findMany: track('attendance', (over.attendance as unknown[]) ?? [
        { id: 'a1', status: 'PRESENT', liveClass: cls('2026-11-02') },
        { id: 'a2', status: 'ABSENT', liveClass: cls('2026-11-03') },
        { id: 'a3', status: 'LATE', liveClass: cls('2026-11-04') },
        { id: 'a4', status: 'EXCUSED', liveClass: cls('2026-11-05') },
        // Marked on a holiday: listed, never counted.
        { id: 'a5', status: 'ABSENT', liveClass: cls('2026-11-06') },
        { id: 'a6', status: 'PRESENT', liveClass: cls('2026-10-05') },
      ]),
    },
    academicCalendarEvent: {
      findMany: track('holidays', (over.holidays as unknown[]) ?? [
        { eventName: 'Founders Day', startDatetime: new Date('2026-11-06T00:00:00Z'), endDatetime: new Date('2026-11-07T00:00:00Z') },
      ]),
    },
    course: { findMany: track('course', [{ id: 'course-m', title: '[TEST] Mathematics', subjectId: 'sub-m' }]) },
    subject: { findMany: track('subject', [{ id: 'sub-m', name: 'Mathematics' }]) },
    userProfile: {
      findMany: track('profile', [
        { userId: CHILD, displayName: 'Child One', firstName: null, lastName: null },
        { userId: 'tutor-1', displayName: 'Tutor One', firstName: null, lastName: null },
      ]),
    },
    examinationResult: {
      findMany: track('results', [
        {
          id: 'r1', totalMarks: 100, marksObtained: 74, percentage: 74, passStatus: 'PASS', publishedAt: new Date('2026-11-30T09:00:00Z'),
          attempt: { examination: { id: 'e1', title: '[TEST] Mathematics November Unit Test', description: null, subjectId: 'sub-m', courseId: 'course-m', startAt: new Date('2026-11-23T09:00:00Z') } },
        },
      ]),
    },
    assignmentEvaluation: {
      findMany: track('evaluations', [
        {
          id: 'ev1', evaluatorId: 'tutor-1', marksObtained: 39, maximumMarks: 50, percentage: 78, feedback: '[TEST] Good understanding.', publishedAt: new Date('2026-11-20T09:00:00Z'),
          privateNotes: 'never shown',
          submission: { assignment: { id: 'as1', title: '[TEST] Mathematics Worksheet 1', courseId: 'course-m' } },
        },
      ]),
    },
  };
}

function service(perms: string[], prisma = makePrisma(), status = 'ACTIVE') {
  const repo = makeRepo(perms, status);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { svc: new ParentAcademicRecordService(repo as any, prisma as any), repo, prisma };
}

describe('ParentAcademicRecordService.monthlyAttendance', () => {
  it('counts a month by status, excludes weekends and holidays, and compares with the month before', async () => {
    const { svc, repo } = service(['VIEW_ATTENDANCE']);
    const r = await svc.monthlyAttendance(PARENT, CHILD, { month: '2026-11' });
    expect(r.summary).toMatchObject({ month: '2026-11', present: 1, absent: 1, late: 1, excused: 1, totalSessions: 4, attendanceRate: 50 });
    // November 2026 has 21 weekdays; the 6th is a holiday.
    expect(r.summary.teachingDays).toBe(20);
    expect(r.summary.holidays).toBe(1);
    const holiday = r.days.find((d) => d.date === '2026-11-06')!;
    expect(holiday).toMatchObject({ teachingDay: false, holiday: 'Founders Day', countedInTotals: false, status: 'ABSENT' });
    expect(r.days.find((d) => d.date === '2026-11-01')).toMatchObject({ teachingDay: false, status: null });
    expect(r.previous).toMatchObject({ month: '2026-10', present: 1, totalSessions: 1, attendanceRate: 100 });
    expect(r.rateChange).toBe(-50);
    expect(r.containsTestData).toBe(true);
    expect(repo.logs).toEqual([expect.objectContaining({ resourceType: 'ATTENDANCE', studentId: CHILD })]);
  });

  it('never counts an unmarked teaching day as an absence', async () => {
    const { svc } = service(['VIEW_ATTENDANCE'], makePrisma({ attendance: [], holidays: [] }));
    const r = await svc.monthlyAttendance(PARENT, CHILD, { month: '2026-12' });
    expect(r.summary).toMatchObject({ absent: 0, totalSessions: 0, attendanceRate: null, teachingDays: 23, unmarkedTeachingDays: 23 });
    expect(r.days.every((d) => d.status === null)).toBe(true);
    expect(r.containsTestData).toBe(false);
  });

  it('reads only the requested child and leaves cancelled classes out', async () => {
    const { svc, prisma } = service(['VIEW_ATTENDANCE']);
    await svc.monthlyAttendance(PARENT, CHILD, { month: '2026-11' });
    expect(prisma.calls.attendance[0]).toMatchObject({ where: { studentId: CHILD, liveClass: { status: { not: 'CANCELLED' } } } });
  });

  it('refuses without VIEW_ATTENDANCE', async () => {
    const { svc, prisma } = service(['VIEW_PROGRESS']);
    await expect(svc.monthlyAttendance(PARENT, CHILD, { month: '2026-11' })).rejects.toThrow('VIEW_ATTENDANCE');
    expect(prisma.calls.attendance).toBeUndefined();
  });

  it('refuses a child that is not actively linked to this parent', async () => {
    const { svc } = service(['VIEW_ATTENDANCE']);
    await expect(svc.monthlyAttendance(PARENT, OTHER_CHILD, { month: '2026-11' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.monthlyAttendance('someone-else', CHILD, { month: '2026-11' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a pending link', async () => {
    const { svc } = service(['VIEW_ATTENDANCE'], makePrisma(), 'PENDING_VERIFICATION');
    await expect(svc.monthlyAttendance(PARENT, CHILD, { month: '2026-11' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects an unknown time zone', async () => {
    const { svc } = service(['VIEW_ATTENDANCE']);
    await expect(svc.monthlyAttendance(PARENT, CHILD, { month: '2026-11', timezone: 'Mars/Olympus' })).rejects.toThrow('Unknown time zone');
  });
});

describe('ParentAcademicRecordService.academicRecord', () => {
  it('returns published results with grades and released feedback, and nothing private', async () => {
    const { svc, prisma } = service(['VIEW_RESULTS', 'VIEW_ASSIGNMENTS']);
    const r = await svc.academicRecord(PARENT, CHILD);
    expect(r.results).toEqual([
      expect.objectContaining({ examinationTitle: '[TEST] Mathematics November Unit Test', subjectName: 'Mathematics', marksObtained: 74, maximumMarks: 100, grade: 'B', isTest: true }),
    ]);
    expect(r.feedback).toEqual([expect.objectContaining({ feedback: '[TEST] Good understanding.', tutorName: 'Tutor One', percentage: 78, isTest: true })]);
    expect(JSON.stringify(r)).not.toContain('never shown');
    expect(r.containsTestData).toBe(true);
    // Only published results of this child, from examinations that are neither draft nor cancelled.
    expect(prisma.calls.results[0]).toMatchObject({
      where: { studentId: CHILD, publishedAt: { not: null }, attempt: { studentId: CHILD, resultStatus: 'PUBLISHED', examination: { status: { notIn: ['DRAFT', 'CANCELLED'] } } } },
    });
    expect(prisma.calls.evaluations[0]).toMatchObject({ where: { evaluationStatus: 'PUBLISHED', publishedAt: { not: null }, submission: { studentId: CHILD } } });
  });

  it('withholds each section the link does not share', async () => {
    const { svc, prisma } = service(['VIEW_PROGRESS']);
    const r = await svc.academicRecord(PARENT, CHILD);
    expect(r).toMatchObject({ results: null, feedback: null });
    expect(r.resultsRestriction).toContain('VIEW_RESULTS');
    expect(r.feedbackRestriction).toContain('VIEW_ASSIGNMENTS');
    expect(prisma.calls.results).toBeUndefined();
    expect(prisma.calls.evaluations).toBeUndefined();
  });

  it('refuses an unlinked child', async () => {
    const { svc } = service(['VIEW_RESULTS']);
    await expect(svc.academicRecord(PARENT, OTHER_CHILD)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('letterGrade', () => {
  it('uses the report card scale', () => {
    expect([95, 85, 74, 61, 50, 49].map(letterGrade)).toEqual(['A+', 'A', 'B', 'C', 'D', 'F']);
  });
});
