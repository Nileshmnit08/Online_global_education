import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { IParentsRepository, PARENTS_REPOSITORY } from '../interfaces/parents.interfaces';

/**
 * EDU-PAR-004: what a parent may read of a linked child's attendance by month, published examination results and
 * released tutor feedback. It only reads. Every path goes through an ACTIVE guardian relationship and the permission
 * for that kind of record; the student ID in the route only picks among the parent's own linked children.
 *
 * Records whose title starts with `[TEST]` are flagged `isTest`, so the dashboard can label demonstration data.
 */

export type AttendanceMark = 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT';

interface Child {
  studentId: string;
  studentName: string;
  granted: Set<string>;
}

interface Tally {
  present: number;
  late: number;
  excused: number;
  absent: number;
}

export interface MonthSummary extends Tally {
  month: string;
  totalSessions: number;
  /** Present and late over every marked class, as on the report card. Null when nothing was marked. */
  attendanceRate: number | null;
  teachingDays: number;
  holidays: number;
  /** Teaching days with no marked class. Never counted as absences. */
  unmarkedTeachingDays: number;
}

const TEST_PREFIX = '[TEST]';
const isTest = (...texts: (string | null | undefined)[]) => texts.some((t) => !!t && t.trimStart().startsWith(TEST_PREFIX));

/** When a day has more than one class, the mark that most needs a parent's attention shows on the calendar. */
const DAY_PRIORITY: AttendanceMark[] = ['ABSENT', 'LATE', 'EXCUSED', 'PRESENT'];

/** The report card's scale (learning-analytics `letterGrade`), so a result reads the same everywhere. */
export function letterGrade(percentage: number): string {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B';
  if (percentage >= 60) return 'C';
  if (percentage >= 50) return 'D';
  return 'F';
}

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` of an instant in a time zone. */
function localDate(at: Date, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function daysOf(month: string): { date: string; weekday: number }[] {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1, i + 1));
    return { date: d.toISOString().slice(0, 10), weekday: d.getUTCDay() };
  });
}

const tally = (): Tally => ({ present: 0, late: 0, excused: 0, absent: 0 });
const rate = (t: Tally) => {
  const total = t.present + t.late + t.excused + t.absent;
  return total > 0 ? Number((((t.present + t.late) / total) * 100).toFixed(2)) : null;
};

@Injectable()
export class ParentAcademicRecordService {
  constructor(
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * One month of a child's attendance, day by day, with the month before for comparison. Weekends and published
   * HOLIDAY calendar events are not teaching days; a class marked on a holiday is shown but not counted, and an
   * unmarked teaching day is never an absence. Tutor notes are not returned: they are the tutor's.
   */
  async monthlyAttendance(parentUserId: string, studentId: string, query: { month?: string; timezone?: string }, requestId?: string) {
    const child = await this.child(parentUserId, studentId);
    this.require(child, 'VIEW_ATTENDANCE');
    const zone = this.zone(query.timezone);
    const month = query.month ?? localDate(new Date(), zone).slice(0, 7);
    const previous = shiftMonth(month, -1);

    // Both months, with a day either side so a class near midnight lands on the right local date.
    const [py, pm] = previous.split('-').map(Number);
    const from = new Date(Date.UTC(py, pm - 1, 1) - DAY_MS);
    const [y, m] = month.split('-').map(Number);
    const to = new Date(Date.UTC(y, m, 1) + DAY_MS);

    const [records, holidayEvents] = await Promise.all([
      this.prisma.attendanceRecord.findMany({
        where: { studentId, liveClass: { startAt: { gte: from, lt: to }, status: { not: 'CANCELLED' } } },
        select: { id: true, status: true, liveClass: { select: { id: true, title: true, startAt: true, endAt: true, courseId: true } } },
        orderBy: [{ liveClass: { startAt: 'asc' } }, { id: 'asc' }],
      }),
      this.prisma.academicCalendarEvent.findMany({
        where: { eventType: 'HOLIDAY', status: 'PUBLISHED', startDatetime: { lt: to }, endDatetime: { gte: from } },
        select: { eventName: true, startDatetime: true, endDatetime: true },
      }),
    ]);

    const holidays = new Map<string, string>();
    for (const h of holidayEvents) {
      const last = Math.max(h.startDatetime.getTime(), h.endDatetime.getTime() - 1);
      for (let t = h.startDatetime.getTime(); t <= last; t += DAY_MS) holidays.set(localDate(new Date(t), zone), h.eventName);
      holidays.set(localDate(new Date(last), zone), h.eventName);
    }

    const courseIds = [...new Set(records.map((r) => r.liveClass.courseId).filter((v): v is string => !!v))];
    const courses = new Map(
      (courseIds.length ? await this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } }) : []).map((c) => [c.id, c.title]),
    );
    const byDate = new Map<string, typeof records>();
    for (const r of records) {
      const key = localDate(r.liveClass.startAt, zone);
      (byDate.get(key) ?? byDate.set(key, []).get(key)!).push(r);
    }

    const build = (which: string) => {
      const counts = tally();
      let teachingDays = 0;
      let holidayCount = 0;
      let unmarked = 0;
      const days = daysOf(which).map(({ date, weekday }) => {
        const holiday = holidays.get(date) ?? null;
        const weekend = weekday === 0 || weekday === 6;
        const teachingDay = !weekend && !holiday;
        if (holiday && !weekend) holidayCount += 1;
        if (teachingDay) teachingDays += 1;
        const classes = byDate.get(date) ?? [];
        // A holiday is never an absence: whatever is marked on one is listed but not counted.
        if (!holiday) for (const c of classes) counts[c.status.toLowerCase() as keyof Tally] += 1;
        if (teachingDay && !classes.length) unmarked += 1;
        const status = DAY_PRIORITY.find((s) => classes.some((c) => c.status === s)) ?? null;
        return {
          date,
          weekday,
          teachingDay,
          holiday,
          status,
          countedInTotals: !holiday,
          classes: classes.map((c) => ({
            classId: c.liveClass.id,
            title: c.liveClass.title,
            courseTitle: c.liveClass.courseId ? courses.get(c.liveClass.courseId) ?? null : null,
            startAt: c.liveClass.startAt.toISOString(),
            endAt: c.liveClass.endAt.toISOString(),
            status: c.status as AttendanceMark,
            isTest: isTest(c.liveClass.title),
          })),
        };
      });
      const summary: MonthSummary = {
        month: which,
        ...counts,
        totalSessions: counts.present + counts.late + counts.excused + counts.absent,
        attendanceRate: rate(counts),
        teachingDays,
        holidays: holidayCount,
        unmarkedTeachingDays: unmarked,
      };
      return { days, summary };
    };

    const current = build(month);
    const before = build(previous);
    await this.logAccess(parentUserId, studentId, 'ATTENDANCE', requestId);
    return {
      studentId: child.studentId,
      studentName: child.studentName,
      month,
      timezone: zone,
      days: current.days,
      summary: current.summary,
      previous: before.summary,
      rateChange:
        current.summary.attendanceRate !== null && before.summary.attendanceRate !== null
          ? Number((current.summary.attendanceRate - before.summary.attendanceRate).toFixed(2))
          : null,
      containsTestData: current.days.some((d) => d.classes.some((c) => c.isTest)),
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Published examination results (VIEW_RESULTS) and released tutor feedback on assignments (VIEW_ASSIGNMENTS).
   * A section the link does not share comes back as `null` with its reason; an unpublished result or a draft
   * evaluation is never read. Private tutor notes are never returned.
   */
  async academicRecord(parentUserId: string, studentId: string, requestId?: string) {
    const child = await this.child(parentUserId, studentId);
    const canResults = child.granted.has('VIEW_RESULTS');
    const canFeedback = child.granted.has('VIEW_ASSIGNMENTS');

    const [resultRows, evaluationRows] = await Promise.all([
      canResults
        ? this.prisma.examinationResult.findMany({
            where: {
              studentId,
              publishedAt: { not: null },
              attempt: { studentId, resultStatus: 'PUBLISHED', examination: { status: { notIn: ['DRAFT', 'CANCELLED'] } } },
            },
            select: {
              id: true, totalMarks: true, marksObtained: true, percentage: true, passStatus: true, publishedAt: true,
              attempt: { select: { examination: { select: { id: true, title: true, description: true, subjectId: true, courseId: true, startAt: true } } } },
            },
            orderBy: [{ attempt: { examination: { startAt: 'desc' } } }, { id: 'asc' }],
            take: 100,
          })
        : Promise.resolve([]),
      canFeedback
        ? this.prisma.assignmentEvaluation.findMany({
            where: {
              evaluationStatus: 'PUBLISHED',
              publishedAt: { not: null },
              feedback: { not: null },
              submission: { studentId, assignment: { status: 'PUBLISHED' } },
            },
            select: {
              id: true, evaluatorId: true, marksObtained: true, maximumMarks: true, percentage: true, feedback: true, publishedAt: true,
              submission: { select: { assignment: { select: { id: true, title: true, courseId: true } } } },
            },
            orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
            take: 50,
          })
        : Promise.resolve([]),
    ]);

    const courseIds = [
      ...new Set([
        ...resultRows.map((r) => r.attempt.examination.courseId),
        ...evaluationRows.map((e) => e.submission.assignment.courseId),
      ].filter((v): v is string => !!v)),
    ];
    const courses = courseIds.length
      ? await this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true, subjectId: true } })
      : [];
    const courseById = new Map(courses.map((c) => [c.id, c]));
    const subjectIds = [
      ...new Set([
        ...resultRows.map((r) => r.attempt.examination.subjectId ?? (r.attempt.examination.courseId ? courseById.get(r.attempt.examination.courseId)?.subjectId : null)),
        ...courses.map((c) => c.subjectId),
      ].filter((v): v is string => !!v)),
    ];
    const [subjects, tutors] = await Promise.all([
      subjectIds.length ? this.prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true } }) : [],
      this.names(evaluationRows.map((e) => e.evaluatorId)),
    ]);
    const subjectName = new Map(subjects.map((s) => [s.id, s.name]));

    const results = resultRows.map((r) => {
      const exam = r.attempt.examination;
      const course = exam.courseId ? courseById.get(exam.courseId) : undefined;
      const sid = exam.subjectId ?? course?.subjectId ?? null;
      const percentage = Number(r.percentage);
      return {
        id: r.id,
        examinationId: exam.id,
        examinationTitle: exam.title,
        subjectId: sid,
        subjectName: sid ? subjectName.get(sid) ?? null : null,
        courseTitle: course?.title ?? null,
        maximumMarks: Number(r.totalMarks),
        marksObtained: Number(r.marksObtained),
        percentage,
        grade: letterGrade(percentage),
        passStatus: r.passStatus,
        heldAt: exam.startAt.toISOString(),
        publishedAt: r.publishedAt!.toISOString(),
        isTest: isTest(exam.title, exam.description),
      };
    });

    const feedback = evaluationRows.map((e) => {
      const a = e.submission.assignment;
      const course = courseById.get(a.courseId);
      const sid = course?.subjectId ?? null;
      return {
        id: e.id,
        assignmentId: a.id,
        assignmentTitle: a.title,
        subjectId: sid,
        subjectName: sid ? subjectName.get(sid) ?? null : null,
        courseTitle: course?.title ?? null,
        tutorName: tutors.get(e.evaluatorId) || 'Tutor',
        marksObtained: Number(e.marksObtained),
        maximumMarks: Number(e.maximumMarks),
        percentage: Number(e.percentage),
        feedback: e.feedback!,
        releasedAt: e.publishedAt!.toISOString(),
        isTest: isTest(a.title, e.feedback),
      };
    });

    if (canResults) await this.logAccess(parentUserId, studentId, 'RESULTS', requestId);
    if (canFeedback) await this.logAccess(parentUserId, studentId, 'FEEDBACK', requestId);
    return {
      studentId: child.studentId,
      studentName: child.studentName,
      results: canResults ? results : null,
      resultsRestriction: canResults ? null : 'Missing required guardian permission: VIEW_RESULTS',
      feedback: canFeedback ? feedback : null,
      feedbackRestriction: canFeedback ? null : 'Missing required guardian permission: VIEW_ASSIGNMENTS',
      containsTestData: results.some((r) => r.isTest) || feedback.some((f) => f.isTest),
      generatedAt: new Date().toISOString(),
    };
  }

  /** ACTIVE links only: a pending, suspended or revoked link answers as if the child were not linked. */
  private async child(parentUserId: string, studentId: string): Promise<Child> {
    const rel = (await this.parentsRepo.listRelationshipsForGuardian(parentUserId)).find(
      (r) => r.studentId === studentId && r.accessStatus === 'ACTIVE',
    );
    if (!rel) throw new ForbiddenException('Active verified guardian relationship required');
    const granted = new Set(
      (await this.parentsRepo.getPermissionsForRelationship(rel.id)).filter((p) => p.permissionStatus === 'GRANTED').map((p) => p.permissionCode),
    );
    const names = await this.names([studentId]);
    return { studentId, studentName: names.get(studentId) || 'Student', granted };
  }

  private require(child: Child, code: string) {
    if (!child.granted.has(code)) throw new ForbiddenException(`Missing required guardian permission: ${code}`);
  }

  private zone(value?: string): string {
    if (!value) return 'UTC';
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return value;
    } catch {
      throw new BadRequestException('Unknown time zone');
    }
  }

  private async names(userIds: string[]) {
    const ids = [...new Set(userIds)];
    if (!ids.length) return new Map<string, string>();
    const rows = await this.prisma.userProfile.findMany({
      where: { userId: { in: ids } }, select: { userId: true, displayName: true, firstName: true, lastName: true },
    });
    return new Map(rows.map((p) => [p.userId, p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ')]));
  }

  private logAccess(parentUserId: string, studentId: string, resourceType: string, requestId?: string) {
    return this.parentsRepo.recordDashboardAccessLog({ parentUserId, studentId, resourceType, accessAction: 'VIEW', requestId });
  }
}
