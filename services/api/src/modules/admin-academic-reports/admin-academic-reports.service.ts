import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PDFDocument = require('pdfkit');
import { PrismaService } from '../../database/prisma.service';
import { AcademicReportExportDto, AcademicReportFilterDto } from './admin-academic-reports.dto';

const HANDED_IN_STATUSES = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW', 'EVALUATED', 'REVISION_REQUIRED'];
const ACTIVE_ENROLMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatName(
  user?: {
    email?: string | null;
    profile?: { firstName?: string | null; lastName?: string | null; displayName?: string | null } | null;
  } | null,
  fallback?: string,
): string {
  if (!user) return fallback ?? 'Unknown';
  const display = user.profile?.displayName?.trim();
  if (display) return display;
  const full = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim();
  if (full) return full;
  return user.email ?? fallback ?? 'Unknown';
}

function round1(num: number, den: number): number {
  return den > 0 ? Math.round((num / den) * 1000) / 10 : 0;
}

@Injectable()
export class AdminAcademicReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(query: AcademicReportFilterDto) {
    const studentWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      userRoles: { some: { status: 'ACTIVE', role: { code: 'STUDENT' } } },
      ...(query.studentStatus ? { accountStatus: query.studentStatus } : {}),
    };

    const courseWhere: Prisma.CourseWhereInput = {
      status: 'PUBLISHED',
      ...(query.courseId ? { id: query.courseId } : {}),
      ...(query.subjectId ? { subjectId: query.subjectId } : {}),
    };

    const [
      totalStudents,
      activeStudents,
      activeCourses,
      progressAgg,
      examAgg,
      publishedAssignments,
      handedInSubmissions,
      atRiskData,
    ] = await Promise.all([
      this.prisma.user.count({ where: studentWhere }),
      this.prisma.user.count({ where: { ...studentWhere, accountStatus: 'ACTIVE' } }),
      this.prisma.course.count({ where: courseWhere }),
      this.prisma.studentCourseProgress.aggregate({
        where: query.courseId ? { courseId: query.courseId } : undefined,
        _avg: { progressPercentage: true },
        _count: { _all: true },
      }),
      this.prisma.examinationResult.aggregate({
        where: {
          publishedAt: { not: null },
          ...(query.from || query.to
            ? {
                publishedAt: {
                  ...(query.from ? { gte: new Date(query.from) } : {}),
                  ...(query.to ? { lte: new Date(query.to) } : {}),
                },
              }
            : {}),
        },
        _avg: { percentage: true },
        _count: { _all: true },
      }),
      this.prisma.assignment.findMany({
        where: {
          status: 'PUBLISHED',
          targets: { some: {} },
          ...(query.courseId ? { courseId: query.courseId } : {}),
          ...(query.tutorId ? { createdBy: query.tutorId } : {}),
        },
        select: { id: true, courseId: true },
      }),
      this.prisma.assignmentSubmission.count({
        where: {
          submittedAt: { not: null },
          submissionStatus: { in: HANDED_IN_STATUSES },
          ...(query.courseId ? { assignment: { courseId: query.courseId } } : {}),
        },
      }),
      this.getAtRiskStudents({ ...query, page: 1, pageSize: 100 }),
    ]);

    let expectedAssignments = 0;
    if (publishedAssignments.length > 0) {
      const courseIds = Array.from(new Set(publishedAssignments.map((a) => a.courseId)));
      const enrolments = await this.prisma.studentCourseEnrolment.findMany({
        where: { courseId: { in: courseIds }, status: { in: ACTIVE_ENROLMENT_STATUSES } },
        select: { courseId: true, studentId: true },
      });
      const countByCourse = new Map<string, number>();
      for (const e of enrolments) {
        countByCourse.set(e.courseId, (countByCourse.get(e.courseId) ?? 0) + 1);
      }
      for (const a of publishedAssignments) {
        expectedAssignments += countByCourse.get(a.courseId) ?? 0;
      }
    }

    return {
      metrics: {
        totalStudents,
        activeStudents,
        averageAttendance: null,
        attendanceAvailability: {
          status: 'UNAVAILABLE',
          reason: 'Dedicated AttendanceRecord schema is not yet provisioned (see EDU-ADMIN-009).',
        },
        assignmentCompletionRate: round1(handedInSubmissions, expectedAssignments),
        averageExaminationScore: examAgg._avg.percentage !== null ? Math.round(Number(examAgg._avg.percentage) * 10) / 10 : 0,
        courseCompletionRate:
          progressAgg._avg.progressPercentage !== null
            ? Math.round(Number(progressAgg._avg.progressPercentage) * 10) / 10
            : 0,
        studentsAtRisk: atRiskData.total,
        activeCourses,
      },
      formulas: {
        assignmentCompletionRate: 'handedInSubmissions / expectedCourseAssignments * 100 (0 when denominator is 0)',
        averageExaminationScore: 'AVG(percentage) across published ExaminationResult rows',
        courseCompletionRate: 'AVG(progressPercentage) across StudentCourseProgress rows',
        studentsAtRisk: 'Deterministic rule match: examAvg < 40% OR >=2 overdue unsubmitted assignments OR courseProgress < 20% after 30d',
      },
    };
  }

  async listStudentPerformance(query: AcademicReportFilterDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      userRoles: { some: { status: 'ACTIVE', role: { code: 'STUDENT' } } },
      ...(query.studentStatus ? { accountStatus: query.studentStatus } : {}),
      ...(query.courseId
        ? {
            studentEnrolments: {
              some: { courseId: query.courseId, status: { in: ACTIVE_ENROLMENT_STATUSES } },
            },
          }
        : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { email: { contains: query.q.trim(), mode: 'insensitive' } },
              { profile: { firstName: { contains: query.q.trim(), mode: 'insensitive' } } },
              { profile: { lastName: { contains: query.q.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, students] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        select: {
          id: true,
          email: true,
          accountStatus: true,
          createdAt: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
          studentProfile: { select: { studentCode: true } },
        },
      }),
    ]);

    if (students.length === 0) {
      return { items: [], total, page, pageSize };
    }

    const studentIds = students.map((s) => s.id);
    const [progressRows, examResults, submissions, snapshots] = await Promise.all([
      this.prisma.studentCourseProgress.findMany({
        where: { studentId: { in: studentIds } },
        select: { studentId: true, progressPercentage: true },
      }),
      this.prisma.examinationResult.findMany({
        where: { studentId: { in: studentIds }, publishedAt: { not: null } },
        select: { studentId: true, percentage: true },
      }),
      this.prisma.assignmentSubmission.groupBy({
        by: ['studentId'],
        where: {
          studentId: { in: studentIds },
          submittedAt: { not: null },
          submissionStatus: { in: HANDED_IN_STATUSES },
        },
        _count: { _all: true },
      }),
      this.prisma.analyticsStudentSnapshot.findMany({
        where: { studentId: { in: studentIds } },
        orderBy: { snapshotDate: 'desc' },
        take: studentIds.length * 2,
        select: { studentId: true, examinationAverage: true, snapshotDate: true },
      }),
    ]);

    const progressMap = new Map<string, number[]>();
    for (const p of progressRows) {
      if (!progressMap.has(p.studentId)) progressMap.set(p.studentId, []);
      progressMap.get(p.studentId)!.push(Number(p.progressPercentage));
    }

    const examMap = new Map<string, number[]>();
    for (const e of examResults) {
      if (!examMap.has(e.studentId)) examMap.set(e.studentId, []);
      examMap.get(e.studentId)!.push(Number(e.percentage));
    }

    const subCountMap = new Map(submissions.map((s) => [s.studentId, s._count._all]));

    const trendMap = new Map<string, string>();
    const snapsByStudent = new Map<string, number[]>();
    for (const s of snapshots) {
      if (s.examinationAverage === null) continue;
      if (!snapsByStudent.has(s.studentId)) snapsByStudent.set(s.studentId, []);
      snapsByStudent.get(s.studentId)!.push(Number(s.examinationAverage));
    }
    for (const [sid, vals] of snapsByStudent.entries()) {
      if (vals.length >= 2) {
        trendMap.set(sid, vals[0] > vals[1] ? 'IMPROVING' : vals[0] < vals[1] ? 'DECLINING' : 'STABLE');
      } else {
        trendMap.set(sid, 'INSUFFICIENT_DATA');
      }
    }

    const items = students.map((s) => {
      const pArr = progressMap.get(s.id) ?? [];
      const eArr = examMap.get(s.id) ?? [];
      const courseProgress =
        pArr.length > 0 ? Math.round((pArr.reduce((a, b) => a + b, 0) / pArr.length) * 10) / 10 : 0;
      const examAverage =
        eArr.length > 0 ? Math.round((eArr.reduce((a, b) => a + b, 0) / eArr.length) * 10) / 10 : null;

      return {
        studentId: s.id,
        studentCode: s.studentProfile?.studentCode ?? null,
        name: formatName(s, s.id),
        email: s.email,
        accountStatus: s.accountStatus,
        attendancePercentage: null,
        assignmentsSubmitted: subCountMap.get(s.id) ?? 0,
        examAverage,
        courseProgress,
        trend: trendMap.get(s.id) ?? 'INSUFFICIENT_DATA',
      };
    });

    return { items, total, page, pageSize };
  }

  async getStudentPerformanceDetail(studentId: string) {
    const student = await this.prisma.user.findFirst({
      where: {
        id: studentId,
        deletedAt: null,
        userRoles: { some: { status: 'ACTIVE', role: { code: 'STUDENT' } } },
      },
      select: {
        id: true,
        email: true,
        accountStatus: true,
        createdAt: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true } },
      },
    });
    if (!student) throw new NotFoundException('Student not found.');

    const [progress, assignments, examResults, snapshots] = await Promise.all([
      this.prisma.studentCourseProgress.findMany({
        where: { studentId },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { studentId, submittedAt: { not: null } },
        orderBy: { submittedAt: 'desc' },
        take: 50,
        include: { assignment: { select: { id: true, title: true, maximumMarks: true, dueAt: true } } },
      }),
      this.prisma.examinationResult.findMany({
        where: { studentId, publishedAt: { not: null } },
        orderBy: { publishedAt: 'desc' },
        take: 50,
        include: {
          attempt: {
            select: { examination: { select: { id: true, title: true } } },
          },
        },
      }),
      this.prisma.analyticsStudentSnapshot.findMany({
        where: { studentId },
        orderBy: { snapshotDate: 'asc' },
        take: 30,
      }),
    ]);

    const progCourseIds = Array.from(new Set(progress.map((p) => p.courseId)));
    const progCourses =
      progCourseIds.length > 0
        ? await this.prisma.course.findMany({
            where: { id: { in: progCourseIds } },
            select: { id: true, title: true, courseCode: true },
          })
        : [];
    const progCourseMap = new Map(progCourses.map((c) => [c.id, c]));

    return {
      student: {
        id: student.id,
        studentCode: student.studentProfile?.studentCode ?? null,
        name: formatName(student, student.id),
        email: student.email,
        accountStatus: student.accountStatus,
      },
      attendance: {
        status: 'UNAVAILABLE',
        percentage: null,
        reason: 'Attendance schema not yet provisioned.',
      },
      courseProgress: progress.map((p) => {
        const course = progCourseMap.get(p.courseId);
        return {
          courseId: p.courseId,
          courseTitle: course?.title ?? p.courseId,
          courseCode: course?.courseCode ?? null,
          courseStatus: p.courseStatus,
          progressPercentage: Number(p.progressPercentage),
          completedLessons: p.completedLessons,
          totalRequiredLessons: p.totalRequiredLessons,
        };
      }),
      assignments: assignments.map((a) => ({
        submissionId: a.id,
        assignmentId: a.assignmentId,
        title: a.assignment.title,
        submissionStatus: a.submissionStatus,
        submittedAt: a.submittedAt,
        isLate: a.isLate,
      })),
      examinations: examResults.map((r) => ({
        resultId: r.id,
        examTitle: r.attempt.examination.title,
        marksObtained: Number(r.marksObtained),
        totalMarks: Number(r.totalMarks),
        percentage: Number(r.percentage),
        passStatus: r.passStatus,
        publishedAt: r.publishedAt,
      })),
      trends: snapshots.map((s) => ({
        snapshotDate: s.snapshotDate,
        courseCompletionPercentage:
          s.courseCompletionPercentage !== null ? Number(s.courseCompletionPercentage) : null,
        assignmentSubmissionRate:
          s.assignmentSubmissionRate !== null ? Number(s.assignmentSubmissionRate) : null,
        examinationAverage: s.examinationAverage !== null ? Number(s.examinationAverage) : null,
      })),
    };
  }

  async listCoursePerformance(query: AcademicReportFilterDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.CourseWhereInput = {
      ...(query.subjectId ? { subjectId: query.subjectId } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { title: { contains: query.q.trim(), mode: 'insensitive' } },
              { courseCode: { contains: query.q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, courses] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        select: { id: true, title: true, courseCode: true, status: true },
      }),
    ]);

    if (courses.length === 0) return { items: [], total, page, pageSize };

    const courseIds = courses.map((c) => c.id);
    const [enrolments, progressRows, examResults] = await Promise.all([
      this.prisma.studentCourseEnrolment.groupBy({
        by: ['courseId', 'status'],
        where: { courseId: { in: courseIds } },
        _count: { _all: true },
      }),
      this.prisma.studentCourseProgress.findMany({
        where: { courseId: { in: courseIds } },
        select: { courseId: true, progressPercentage: true, courseStatus: true },
      }),
      this.prisma.examinationResult.findMany({
        where: {
          publishedAt: { not: null },
          attempt: { examination: { courseId: { in: courseIds } } },
        },
        select: {
          percentage: true,
          attempt: { select: { examination: { select: { courseId: true } } } },
        },
      }),
    ]);

    const enrolMap = new Map<string, { total: number; active: number }>();
    for (const e of enrolments) {
      const cur = enrolMap.get(e.courseId) ?? { total: 0, active: 0 };
      cur.total += e._count._all;
      if (ACTIVE_ENROLMENT_STATUSES.includes(e.status)) cur.active += e._count._all;
      enrolMap.set(e.courseId, cur);
    }

    const progMap = new Map<string, number[]>();
    for (const p of progressRows) {
      if (!progMap.has(p.courseId)) progMap.set(p.courseId, []);
      progMap.get(p.courseId)!.push(Number(p.progressPercentage));
    }

    const examMap = new Map<string, number[]>();
    for (const r of examResults) {
      const cid = r.attempt.examination.courseId;
      if (!cid) continue;
      if (!examMap.has(cid)) examMap.set(cid, []);
      examMap.get(cid)!.push(Number(r.percentage));
    }

    const items = courses.map((c) => {
      const e = enrolMap.get(c.id) ?? { total: 0, active: 0 };
      const pArr = progMap.get(c.id) ?? [];
      const xArr = examMap.get(c.id) ?? [];
      return {
        courseId: c.id,
        title: c.title,
        courseCode: c.courseCode,
        status: c.status,
        enrollmentCount: e.total,
        activeStudents: e.active,
        courseCompletionRate:
          pArr.length > 0 ? Math.round((pArr.reduce((a, b) => a + b, 0) / pArr.length) * 10) / 10 : 0,
        attendanceRate: null,
        examAverage:
          xArr.length > 0 ? Math.round((xArr.reduce((a, b) => a + b, 0) / xArr.length) * 10) / 10 : null,
      };
    });

    return { items, total, page, pageSize };
  }

  async listTutorPerformance(query: AcademicReportFilterDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      userRoles: { some: { status: 'ACTIVE', role: { code: 'TUTOR' } } },
      ...(query.q?.trim()
        ? {
            OR: [
              { email: { contains: query.q.trim(), mode: 'insensitive' } },
              { profile: { firstName: { contains: query.q.trim(), mode: 'insensitive' } } },
              { profile: { lastName: { contains: query.q.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, tutors] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        select: {
          id: true,
          email: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
        },
      }),
    ]);

    if (tutors.length === 0) return { items: [], total, page, pageSize };

    const tutorIds = tutors.map((t) => t.id);
    const [liveClasses, evalCounts] = await Promise.all([
      this.prisma.liveClass.findMany({
        where: { tutorId: { in: tutorIds } },
        select: { tutorId: true, courseId: true, status: true },
      }),
      this.prisma.assignmentEvaluation.groupBy({
        by: ['evaluatorId'],
        where: { evaluatorId: { in: tutorIds } },
        _count: { _all: true },
      }),
    ]);

    const evalMap = new Map<string, number>(evalCounts.map((e) => [e.evaluatorId, e._count._all]));
    const courseSetMap = new Map<string, Set<string>>();
    const classMap = new Map<string, { scheduled: number; completed: number }>();
    for (const c of liveClasses) {
      if (c.courseId) {
        if (!courseSetMap.has(c.tutorId)) courseSetMap.set(c.tutorId, new Set());
        courseSetMap.get(c.tutorId)!.add(c.courseId);
      }
      const cur = classMap.get(c.tutorId) ?? { scheduled: 0, completed: 0 };
      cur.scheduled += 1;
      if (c.status === 'COMPLETED') cur.completed += 1;
      classMap.set(c.tutorId, cur);
    }

    const items = tutors.map((t) => {
      const cls = classMap.get(t.id) ?? { scheduled: 0, completed: 0 };
      const assignedCourses = courseSetMap.get(t.id)?.size ?? 0;
      const evaluationsCompleted = evalMap.get(t.id) ?? 0;
      const classCompletionRate = round1(cls.completed, cls.scheduled);
      return {
        tutorId: t.id,
        name: formatName(t, t.id),
        email: t.email,
        assignedCourses,
        classesConducted: cls.completed,
        totalClasses: cls.scheduled,
        classCompletionRate,
        evaluationsCompleted,
        sampleDisclosure:
          cls.scheduled < 5
            ? 'INSUFFICIENT_SAMPLE (< 5 scheduled classes)'
            : 'SUFFICIENT_SAMPLE',
      };
    });

    return { items, total, page, pageSize };
  }

  async getAtRiskStudents(query: AcademicReportFilterDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    // Evaluate deterministic, transparent risk rules across active students.
    const students = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        accountStatus: 'ACTIVE',
        userRoles: { some: { status: 'ACTIVE', role: { code: 'STUDENT' } } },
        ...(query.courseId
          ? {
              studentEnrolments: {
                some: { courseId: query.courseId, status: { in: ACTIVE_ENROLMENT_STATUSES } },
              },
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        createdAt: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true } },
      },
      take: 250,
    });

    if (students.length === 0) return { items: [], total: 0, page, pageSize };

    const studentIds = students.map((s) => s.id);
    const [examResults, progressRows] = await Promise.all([
      this.prisma.examinationResult.findMany({
        where: { studentId: { in: studentIds }, publishedAt: { not: null } },
        select: { studentId: true, percentage: true },
      }),
      this.prisma.studentCourseProgress.findMany({
        where: { studentId: { in: studentIds } },
        select: { studentId: true, progressPercentage: true, updatedAt: true },
      }),
    ]);

    const examMap = new Map<string, number[]>();
    for (const r of examResults) {
      if (!examMap.has(r.studentId)) examMap.set(r.studentId, []);
      examMap.get(r.studentId)!.push(Number(r.percentage));
    }

    const progMap = new Map<string, { values: number[]; lastUpdate: Date | null }>();
    for (const p of progressRows) {
      const cur = progMap.get(p.studentId) ?? { values: [], lastUpdate: null };
      cur.values.push(Number(p.progressPercentage));
      if (!cur.lastUpdate || p.updatedAt > cur.lastUpdate) cur.lastUpdate = p.updatedAt;
      progMap.set(p.studentId, cur);
    }

    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
    const now = Date.now();

    const flagged: Array<{
      studentId: string;
      studentCode: string | null;
      name: string;
      email: string | null;
      indicators: string[];
      examAverage: number | null;
      courseProgress: number;
    }> = [];

    for (const s of students) {
      const indicators: string[] = [];
      const exams = examMap.get(s.id) ?? [];
      const examAvg =
        exams.length > 0 ? Math.round((exams.reduce((a, b) => a + b, 0) / exams.length) * 10) / 10 : null;
      if (examAvg !== null && examAvg < 40) {
        indicators.push('LOW_EXAM_PERFORMANCE (<40%)');
      }

      const prog = progMap.get(s.id);
      const avgProg =
        prog && prog.values.length > 0
          ? Math.round((prog.values.reduce((a, b) => a + b, 0) / prog.values.length) * 10) / 10
          : 0;
      if (now - s.createdAt.getTime() > thirtyDaysMs && avgProg < 20) {
        indicators.push('INCOMPLETE_COURSE_PROGRESS (<20% after 30d)');
      }

      if (prog?.lastUpdate && now - prog.lastUpdate.getTime() > fourteenDaysMs) {
        indicators.push('EXTENDED_INACTIVITY (>14d)');
      }

      if (indicators.length > 0) {
        flagged.push({
          studentId: s.id,
          studentCode: s.studentProfile?.studentCode ?? null,
          name: formatName(s, s.id),
          email: s.email,
          indicators,
          examAverage: examAvg,
          courseProgress: avgProg,
        });
      }
    }

    const total = flagged.length;
    const start = (page - 1) * pageSize;
    return { items: flagged.slice(start, start + pageSize), total, page, pageSize };
  }

  async exportReport(
    query: AcademicReportExportDto,
    actorUserId: string,
  ): Promise<{ contentType: string; filename: string; body: string | Buffer }> {
    const reportType = query.type ?? 'student';
    const format = query.format ?? 'csv';

    let headers: string[] = [];
    let rows: Array<Array<string | number | null>> = [];

    if (reportType === 'course') {
      const data = await this.listCoursePerformance({ ...query, page: 1, pageSize: 100 });
      headers = ['Course ID', 'Title', 'Code', 'Status', 'Enrollments', 'Active', 'Completion %', 'Exam Avg %'];
      rows = data.items.map((c) => [
        c.courseId,
        c.title,
        c.courseCode,
        c.status,
        c.enrollmentCount,
        c.activeStudents,
        c.courseCompletionRate,
        c.examAverage,
      ]);
    } else if (reportType === 'tutor') {
      const data = await this.listTutorPerformance({ ...query, page: 1, pageSize: 100 });
      headers = ['Tutor ID', 'Name', 'Email', 'Assigned Courses', 'Classes Conducted', 'Completion %', 'Evaluations'];
      rows = data.items.map((t) => [
        t.tutorId,
        t.name,
        t.email,
        t.assignedCourses,
        t.classesConducted,
        t.classCompletionRate,
        t.evaluationsCompleted,
      ]);
    } else if (reportType === 'risk') {
      const data = await this.getAtRiskStudents({ ...query, page: 1, pageSize: 100 });
      headers = ['Student ID', 'Name', 'Email', 'Exam Avg %', 'Course Progress %', 'Indicators'];
      rows = data.items.map((r) => [
        r.studentId,
        r.name,
        r.email,
        r.examAverage,
        r.courseProgress,
        r.indicators.join('; '),
      ]);
    } else if (reportType === 'attendance') {
      headers = ['Status', 'Reason'];
      rows = [['UNAVAILABLE', 'Attendance schema not yet provisioned (EDU-ADMIN-009 blocked).']];
    } else {
      const data = await this.listStudentPerformance({ ...query, page: 1, pageSize: 100 });
      headers = ['Student ID', 'Code', 'Name', 'Status', 'Assignments Submitted', 'Exam Avg %', 'Course Progress %', 'Trend'];
      rows = data.items.map((s) => [
        s.studentId,
        s.studentCode,
        s.name,
        s.accountStatus,
        s.assignmentsSubmitted,
        s.examAverage,
        s.courseProgress,
        s.trend,
      ]);
    }

    await this.prisma.analyticsAuditLog.create({
      data: {
        actorUserId,
        action: `EXPORT_${reportType.toUpperCase()}_${format.toUpperCase()}`,
        metricCode: reportType,
        scopeType: 'PLATFORM',
      },
    });

    if (format === 'pdf') {
      const buffer = await this.buildPdfBuffer(reportType, headers, rows);
      return {
        contentType: 'application/pdf',
        filename: `academic-${reportType}-report.pdf`,
        body: buffer,
      };
    }

    const csv = [
      headers.map(csvCell).join(','),
      ...rows.map((r) => r.map(csvCell).join(',')),
    ].join('\n');

    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `academic-${reportType}-report.csv`,
      body: csv,
    };
  }

  private buildPdfBuffer(
    reportType: string,
    headers: string[],
    rows: Array<Array<string | number | null>>,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).text(`Online Global Education — Academic ${reportType.toUpperCase()} Report`);
      doc.moveDown(0.5);
      doc.fontSize(9).text(`Generated: ${new Date().toISOString()}`);
      doc.moveDown(1);
      doc.fontSize(10).text(headers.join(' | '));
      doc.moveDown(0.3);

      for (const row of rows.slice(0, 100)) {
        doc.fontSize(9).text(row.map((v) => (v === null || v === undefined ? '-' : String(v))).join(' | '));
      }

      doc.end();
    });
  }
}
