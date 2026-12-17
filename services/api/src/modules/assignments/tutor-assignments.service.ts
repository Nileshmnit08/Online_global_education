import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';

const ACTIVE_ENROLMENT = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];
const HANDED_IN = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];

export type RecipientStatus = 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'RETURNED' | 'EVALUATED' | 'OVERDUE';

/** Per-student status derived from that student's own attempts only; one student never influences another. */
export function recipientStatus(
  attempts: { submissionStatus: string; attemptNumber: number }[],
  dueAt: Date,
  now: Date,
): RecipientStatus {
  const latest = [...attempts].sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
  if (latest) {
    if (latest.submissionStatus === 'EVALUATED') return 'EVALUATED';
    if (HANDED_IN.includes(latest.submissionStatus)) return 'SUBMITTED';
    if (latest.submissionStatus === 'RETURNED_FOR_REVISION') return 'RETURNED';
  }
  if (dueAt < now) return 'OVERDUE';
  return latest ? 'IN_PROGRESS' : 'PENDING';
}

@Injectable()
export class TutorAssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Subjects, courses and eligible students, all derived from this tutor's own teaching assignments. */
  async options(userId: string) {
    const [courseIds, profile] = await Promise.all([
      tutorCourseIds(this.prisma, userId),
      this.prisma.tutorProfile.findUnique({
        where: { userId },
        select: { id: true, subjectExpertise: { select: { subjectId: true } } },
      }),
    ]);

    const [courses, enrolmentCounts] = courseIds.length
      ? await Promise.all([
          this.prisma.course.findMany({
            where: { id: { in: courseIds }, status: { not: 'ARCHIVED' } },
            select: {
              id: true,
              title: true,
              subjectId: true,
              status: true,
              educationLevel: { select: { name: true } },
            },
            orderBy: { title: 'asc' },
          }),
          this.prisma.studentCourseEnrolment.groupBy({
            by: ['courseId'],
            where: { courseId: { in: courseIds }, status: { in: ACTIVE_ENROLMENT } },
            _count: { studentId: true },
          }),
        ])
      : [[], []];

    const countByCourse = new Map(enrolmentCounts.map((e) => [e.courseId, e._count.studentId]));
    const subjectIds = [
      ...new Set([
        ...(profile?.subjectExpertise ?? []).map((e) => e.subjectId),
        ...courses.map((c) => c.subjectId).filter((s): s is string => !!s),
      ]),
    ];
    const subjects = subjectIds.length
      ? await this.prisma.subject.findMany({
          where: { id: { in: subjectIds } },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      : [];

    return {
      hasProfile: !!profile,
      hasExpertise: subjects.length > 0,
      subjects: subjects.map((s) => ({ id: s.id, name: s.name })),
      courses: courses.map((c) => ({
        id: c.id,
        title: c.title,
        subjectId: c.subjectId,
        status: c.status,
        educationLevelName: c.educationLevel?.name ?? null,
        eligibleStudentCount: countByCourse.get(c.id) ?? 0,
      })),
    };
  }

  /** Only students enrolled on a course this tutor teaches. Others are invisible, not merely disabled. */
  async eligibleStudents(userId: string, courseId?: string, search?: string, limit = 200) {
    const courseIds = await tutorCourseIds(this.prisma, userId, courseId);
    if (courseId && courseIds.length === 0) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
    if (courseIds.length === 0) return { items: [] };
    const safeLimit = Math.min(Math.max(Number.isFinite(limit) ? limit : 200, 1), 200);
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId: { in: courseIds }, status: { in: ACTIVE_ENROLMENT } },
      select: { studentId: true, courseId: true },
    });
    const studentIds = [...new Set(enrolments.map((e) => e.studentId))];
    if (studentIds.length === 0) return { items: [] };
    const [profiles, students, courses] = await Promise.all([
      this.prisma.userProfile.findMany({
        where: { userId: { in: studentIds } },
        select: { userId: true, displayName: true, firstName: true, lastName: true },
      }),
      this.prisma.studentProfile.findMany({ where: { userId: { in: studentIds } }, select: { userId: true, studentCode: true } }),
      this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true, subjectId: true } }),
    ]);
    const nameOf = new Map(profiles.map((p) => [p.userId, p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ').trim()]));
    const codeOf = new Map(students.map((s) => [s.userId, s.studentCode]));
    const courseOf = new Map(courses.map((c) => [c.id, c]));
    const needle = search?.trim().toLowerCase();
    const items = studentIds
      .map((id) => ({
        studentId: id,
        name: nameOf.get(id) || 'Student',
        studentCode: codeOf.get(id) ?? null,
        courses: enrolments
          .filter((e) => e.studentId === id)
          .map((e) => ({ courseId: e.courseId, title: courseOf.get(e.courseId)?.title ?? 'Course', subjectId: courseOf.get(e.courseId)?.subjectId ?? null })),
      }))
      .filter((s) => !needle || s.name.toLowerCase().includes(needle) || (s.studentCode ?? '').toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, safeLimit);
    return { items };
  }

  /** Dashboard figures and one row per assignment, with progress counted per individual recipient. */
  async overview(userId: string, now = new Date()) {
    const courseIds = await tutorCourseIds(this.prisma, userId);
    const [assignments, courses] = courseIds.length
      ? await Promise.all([
          this.prisma.assignment.findMany({
            where: { createdBy: userId, courseId: { in: courseIds } },
            include: { targets: true },
            orderBy: { createdAt: 'desc' },
          }),
          this.prisma.course.findMany({
            where: { id: { in: courseIds } },
            select: { id: true, title: true, subjectId: true, subject: { select: { name: true } } },
          }),
        ])
      : [[], []];
    const ids = assignments.map((a) => a.id);
    const submissions = ids.length
      ? await this.prisma.assignmentSubmission.findMany({
          where: { assignmentId: { in: ids } },
          select: { assignmentId: true, studentId: true, submissionStatus: true, attemptNumber: true },
        })
      : [];
    const courseOf = new Map(courses.map((c) => [c.id, c]));
    const subsByAssignment = new Map<string, Map<string, { submissionStatus: string; attemptNumber: number }[]>>();
    for (const s of submissions) {
      let byStudent = subsByAssignment.get(s.assignmentId);
      if (!byStudent) {
        byStudent = new Map();
        subsByAssignment.set(s.assignmentId, byStudent);
      }
      const list = byStudent.get(s.studentId);
      if (list) list.push(s);
      else byStudent.set(s.studentId, [s]);
    }

    const totals = { totalAssignments: assignments.length, pending: 0, submitted: 0, evaluated: 0, overdue: 0 };
    const items = assignments.map((a) => {
      const studentIds = a.targets.filter((t) => t.targetType === 'STUDENT').map((t) => t.targetId);
      const byStudent = subsByAssignment.get(a.id) ?? new Map();
      const counts = { PENDING: 0, IN_PROGRESS: 0, SUBMITTED: 0, RETURNED: 0, EVALUATED: 0, OVERDUE: 0 };
      if (a.status === 'PUBLISHED') {
        for (const sid of studentIds) counts[recipientStatus(byStudent.get(sid) ?? [], a.dueAt, now)] += 1;
        totals.pending += counts.PENDING + counts.IN_PROGRESS + counts.RETURNED;
        totals.submitted += counts.SUBMITTED;
        totals.evaluated += counts.EVALUATED;
        totals.overdue += counts.OVERDUE;
      }
      const course = courseOf.get(a.courseId);
      return {
        id: a.id,
        title: a.title,
        status: a.status,
        courseId: a.courseId,
        courseTitle: course?.title ?? null,
        subjectId: course?.subjectId ?? null,
        subjectName: course?.subject?.name ?? null,
        assignedStudents: studentIds.length,
        counts,
        dueAt: a.dueAt,
        createdAt: a.createdAt,
      };
    });
    return { totals, items };
  }
}
