import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AdminAssignmentAnalyticsQueryDto,
  AdminAssignmentListQueryDto,
  AdminSubmissionListQueryDto,
} from './admin-assignments.dto';

const HANDED_IN_STATUSES = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];
const ALL_SUBMITTED_STATUSES = [...HANDED_IN_STATUSES, 'EVALUATED', 'REVISION_REQUIRED'];
const ACTIVE_ENROLMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];

function formatUserName(
  user?: {
    email?: string | null;
    profile?: { firstName?: string | null; lastName?: string | null; displayName?: string | null } | null;
  } | null,
  fallbackId?: string,
): string {
  if (!user) return fallbackId ?? 'Unknown';
  const display = user.profile?.displayName?.trim();
  if (display) return display;
  const full = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim();
  if (full) return full;
  return user.email ?? fallbackId ?? 'Unknown';
}

@Injectable()
export class AdminAssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(query?: { from?: string; to?: string }) {
    const now = new Date();
    const dateFilter: Prisma.DateTimeFilter = {};
    if (query?.from) dateFilter.gte = new Date(query.from);
    if (query?.to) dateFilter.lte = new Date(query.to);
    const createdAtWhere = Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {};

    const [
      totalAssignments,
      publishedAssignments,
      draftAssignments,
      totalSubmissions,
      pendingEvaluation,
      overdueAssignments,
      returnedForCorrection,
      completedAssignments,
    ] = await Promise.all([
      this.prisma.assignment.count({ where: createdAtWhere }),
      this.prisma.assignment.count({ where: { ...createdAtWhere, status: 'PUBLISHED' } }),
      this.prisma.assignment.count({ where: { ...createdAtWhere, status: 'DRAFT' } }),
      // Only actual handed-in/submitted attempts count as submissions; IN_PROGRESS drafts are excluded.
      this.prisma.assignmentSubmission.count({
        where: {
          submittedAt: { not: null },
          submissionStatus: { in: ALL_SUBMITTED_STATUSES },
        },
      }),
      this.prisma.assignmentSubmission.count({
        where: {
          submittedAt: { not: null },
          submissionStatus: { in: HANDED_IN_STATUSES },
        },
      }),
      this.prisma.assignment.count({
        where: {
          ...createdAtWhere,
          status: 'PUBLISHED',
          dueAt: { lt: now },
        },
      }),
      this.prisma.assignmentSubmission.count({
        where: {
          submittedAt: { not: null },
          submissionStatus: 'REVISION_REQUIRED',
        },
      }),
      this.prisma.assignment.count({ where: { ...createdAtWhere, status: 'CLOSED' } }),
    ]);

    return {
      totalAssignments,
      publishedAssignments,
      draftAssignments,
      completedAssignments,
      totalSubmissions,
      pendingEvaluation,
      overdueAssignments,
      returnedForCorrection,
    };
  }

  async listAssignments(query: AdminAssignmentListQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.AssignmentWhereInput = {};
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (query.courseId) where.courseId = query.courseId;
    if (query.tutorId) where.createdBy = query.tutorId;
    if (query.status) where.status = query.status;
    if (query.dueFrom || query.dueTo) {
      where.dueAt = {
        ...(query.dueFrom ? { gte: new Date(query.dueFrom) } : {}),
        ...(query.dueTo ? { lte: new Date(query.dueTo) } : {}),
      };
    }

    if (query.submissionStatus) {
      if (query.submissionStatus === 'SUBMITTED') {
        where.submissions = { some: { submittedAt: { not: null }, submissionStatus: { in: ALL_SUBMITTED_STATUSES } } };
      } else if (query.submissionStatus === 'LATE') {
        where.submissions = { some: { submittedAt: { not: null }, isLate: true } };
      } else if (query.submissionStatus === 'PENDING_EVALUATION') {
        where.submissions = { some: { submittedAt: { not: null }, submissionStatus: { in: HANDED_IN_STATUSES } } };
      } else if (query.submissionStatus === 'EVALUATED') {
        where.submissions = { some: { submittedAt: { not: null }, submissionStatus: 'EVALUATED' } };
      } else if (query.submissionStatus === 'RETURNED') {
        where.submissions = { some: { submittedAt: { not: null }, submissionStatus: 'REVISION_REQUIRED' } };
      } else if (query.submissionStatus === 'NOT_SUBMITTED') {
        where.submissions = { none: { submittedAt: { not: null } } };
      }
    }

    const [total, assignments] = await Promise.all([
      this.prisma.assignment.count({ where }),
      this.prisma.assignment.findMany({
        where,
        orderBy: [{ dueAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          _count: {
            select: { targets: true },
          },
        },
      }),
    ]);

    if (assignments.length === 0) {
      return { items: [], total, page, pageSize };
    }

    const assignmentIds = assignments.map((a) => a.id);
    const courseIds = Array.from(new Set(assignments.map((a) => a.courseId)));
    const tutorIds = Array.from(new Set(assignments.map((a) => a.createdBy)));

    const [courses, tutors, submittedCounts, pendingEvalCounts, evaluatedCounts] = await Promise.all([
      this.prisma.course.findMany({
        where: { id: { in: courseIds } },
        select: { id: true, title: true, courseCode: true },
      }),
      this.prisma.user.findMany({
        where: { id: { in: tutorIds } },
        select: {
          id: true,
          email: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
        },
      }),
      this.prisma.assignmentSubmission.groupBy({
        by: ['assignmentId'],
        where: {
          assignmentId: { in: assignmentIds },
          submittedAt: { not: null },
          submissionStatus: { in: ALL_SUBMITTED_STATUSES },
        },
        _count: { _all: true },
      }),
      this.prisma.assignmentSubmission.groupBy({
        by: ['assignmentId'],
        where: {
          assignmentId: { in: assignmentIds },
          submittedAt: { not: null },
          submissionStatus: { in: HANDED_IN_STATUSES },
        },
        _count: { _all: true },
      }),
      this.prisma.assignmentSubmission.groupBy({
        by: ['assignmentId'],
        where: {
          assignmentId: { in: assignmentIds },
          submittedAt: { not: null },
          submissionStatus: 'EVALUATED',
        },
        _count: { _all: true },
      }),
    ]);

    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const tutorMap = new Map(tutors.map((t) => [t.id, t]));
    const submittedMap = new Map(submittedCounts.map((r) => [r.assignmentId, r._count._all]));
    const pendingMap = new Map(pendingEvalCounts.map((r) => [r.assignmentId, r._count._all]));
    const evaluatedMap = new Map(evaluatedCounts.map((r) => [r.assignmentId, r._count._all]));

    const items = assignments.map((a) => {
      const course = courseMap.get(a.courseId);
      const tutor = tutorMap.get(a.createdBy);
      return {
        id: a.id,
        title: a.title,
        assignmentType: a.assignmentType,
        status: a.status,
        courseId: a.courseId,
        courseTitle: course?.title ?? null,
        courseCode: course?.courseCode ?? null,
        tutorId: a.createdBy,
        tutorName: formatUserName(tutor, a.createdBy),
        maximumMarks: Number(a.maximumMarks),
        passingMarks: a.passingMarks !== null ? Number(a.passingMarks) : null,
        startAt: a.startAt,
        dueAt: a.dueAt,
        allowLateSubmission: a.allowLateSubmission,
        targetCount: a._count.targets,
        submittedCount: submittedMap.get(a.id) ?? 0,
        pendingEvaluationCount: pendingMap.get(a.id) ?? 0,
        evaluatedCount: evaluatedMap.get(a.id) ?? 0,
        createdAt: a.createdAt,
      };
    });

    return { items, total, page, pageSize };
  }

  async getAssignmentDetail(assignmentId: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        targets: true,
        resources: { orderBy: { sequenceNumber: 'asc' } },
      },
    });
    if (!assignment) {
      throw new NotFoundException('Assignment not found.');
    }

    const [course, tutor, assignedStudents, submissions, auditLogs] = await Promise.all([
      this.prisma.course.findUnique({
        where: { id: assignment.courseId },
        select: { id: true, title: true, courseCode: true, status: true },
      }),
      this.prisma.user.findUnique({
        where: { id: assignment.createdBy },
        select: {
          id: true,
          email: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
        },
      }),
      this.resolveAssignedStudents(assignment.courseId, assignment.targets),
      this.prisma.assignmentSubmission.findMany({
        where: { assignmentId },
        orderBy: [{ studentId: 'asc' }, { attemptNumber: 'desc' }],
        select: {
          id: true,
          studentId: true,
          attemptNumber: true,
          submissionStatus: true,
          submittedAt: true,
          isLate: true,
        },
      }),
      this.prisma.assignmentAuditLog.findMany({
        where: { assignmentId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const latestByStudent = new Map<string, (typeof submissions)[number]>();
    for (const sub of submissions) {
      if (!latestByStudent.has(sub.studentId)) {
        latestByStudent.set(sub.studentId, sub);
      }
    }

    const handedInCount = Array.from(latestByStudent.values()).filter(
      (s) => s.submittedAt !== null && ALL_SUBMITTED_STATUSES.includes(s.submissionStatus),
    ).length;
    const pendingEvalCount = Array.from(latestByStudent.values()).filter(
      (s) => s.submittedAt !== null && HANDED_IN_STATUSES.includes(s.submissionStatus),
    ).length;
    const evaluatedCount = Array.from(latestByStudent.values()).filter(
      (s) => s.submittedAt !== null && s.submissionStatus === 'EVALUATED',
    ).length;
    const returnedCount = Array.from(latestByStudent.values()).filter(
      (s) => s.submittedAt !== null && s.submissionStatus === 'REVISION_REQUIRED',
    ).length;
    const lateCount = Array.from(latestByStudent.values()).filter(
      (s) => s.submittedAt !== null && s.isLate,
    ).length;

    const assignedCount = assignedStudents.length;
    const submissionRate = assignedCount > 0 ? Math.round((handedInCount / assignedCount) * 1000) / 10 : 0;

    return {
      id: assignment.id,
      title: assignment.title,
      description: assignment.description,
      instructions: assignment.instructions,
      assignmentType: assignment.assignmentType,
      status: assignment.status,
      courseId: assignment.courseId,
      courseTitle: course?.title ?? null,
      courseCode: course?.courseCode ?? null,
      tutorId: assignment.createdBy,
      tutorName: formatUserName(tutor, assignment.createdBy),
      maximumMarks: Number(assignment.maximumMarks),
      passingMarks: assignment.passingMarks !== null ? Number(assignment.passingMarks) : null,
      startAt: assignment.startAt,
      dueAt: assignment.dueAt,
      allowLateSubmission: assignment.allowLateSubmission,
      lateSubmissionPolicy: assignment.lateSubmissionPolicy,
      allowResubmission: assignment.allowResubmission,
      maximumAttempts: assignment.maximumAttempts,
      targets: assignment.targets,
      resources: assignment.resources,
      assignedStudents: assignedStudents.map((s) => {
        const latest = latestByStudent.get(s.id);
        return {
          ...s,
          latestSubmissionId: latest?.id ?? null,
          submissionStatus: latest?.submittedAt ? latest.submissionStatus : latest ? 'IN_PROGRESS' : 'NOT_SUBMITTED',
          submittedAt: latest?.submittedAt ?? null,
          isLate: latest?.isLate ?? false,
        };
      }),
      metrics: {
        assignedCount,
        submittedCount: handedInCount,
        pendingEvaluationCount: pendingEvalCount,
        evaluatedCount,
        returnedCount,
        lateCount,
        submissionRate,
      },
      activityHistory: auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        actorUserId: log.actorUserId,
        createdAt: log.createdAt,
        previousData: log.previousData,
        newData: log.newData,
      })),
      createdAt: assignment.createdAt,
      updatedAt: assignment.updatedAt,
    };
  }

  private async buildSubmissionWhere(
    query: AdminSubmissionListQueryDto,
    assignmentId?: string,
  ): Promise<Prisma.AssignmentSubmissionWhereInput> {
    const where: Prisma.AssignmentSubmissionWhereInput = assignmentId ? { assignmentId } : {};
    if (query.status === 'NOT_SUBMITTED') {
      where.submittedAt = null;
      where.submissionStatus = 'IN_PROGRESS';
    } else if (query.status === 'SUBMITTED') {
      where.submittedAt = { not: null };
      where.submissionStatus = { in: ALL_SUBMITTED_STATUSES };
    } else if (query.status === 'LATE') {
      where.submittedAt = { not: null };
      where.isLate = true;
    } else if (query.status === 'PENDING_EVALUATION') {
      where.submittedAt = { not: null };
      where.submissionStatus = { in: HANDED_IN_STATUSES };
    } else if (query.status === 'EVALUATED') {
      where.submittedAt = { not: null };
      where.submissionStatus = 'EVALUATED';
    } else if (query.status === 'RETURNED') {
      where.submittedAt = { not: null };
      where.submissionStatus = 'REVISION_REQUIRED';
    }

    if (query.q?.trim()) {
      const q = query.q.trim();
      const matchingUsers = await this.prisma.user.findMany({
        where: {
          deletedAt: null,
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { profile: { firstName: { contains: q, mode: 'insensitive' } } },
            { profile: { lastName: { contains: q, mode: 'insensitive' } } },
            { profile: { displayName: { contains: q, mode: 'insensitive' } } },
          ],
        },
        select: { id: true },
        take: 100,
      });
      where.studentId = { in: matchingUsers.map((u) => u.id) };
    }
    return where;
  }

  async listAllSubmissions(query: AdminSubmissionListQueryDto, assignmentId?: string) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;
    const where = await this.buildSubmissionWhere(query, assignmentId);

    const [total, rows] = await Promise.all([
      this.prisma.assignmentSubmission.count({ where }),
      this.prisma.assignmentSubmission.findMany({
        where,
        orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          assignment: {
            select: {
              id: true,
              title: true,
              maximumMarks: true,
              courseId: true,
            },
          },
          files: { select: { id: true } },
          evaluations: {
            orderBy: { evaluatedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              marksObtained: true,
              maximumMarks: true,
              evaluationStatus: true,
            },
          },
        },
      }),
    ]);

    const studentIds = Array.from(new Set(rows.map((r) => r.studentId)));
    const courseIds = Array.from(new Set(rows.map((r) => r.assignment.courseId).filter((id): id is string => !!id)));
    const [students, courses] = await Promise.all([
      studentIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: studentIds } },
            select: {
              id: true,
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
              studentProfile: { select: { studentCode: true } },
            },
          })
        : Promise.resolve([]),
      courseIds.length > 0
        ? this.prisma.course.findMany({
            where: { id: { in: courseIds } },
            select: { id: true, title: true },
          })
        : Promise.resolve([]),
    ]);
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const courseMap = new Map(courses.map((c) => [c.id, c.title]));

    return {
      items: rows.map((row) => {
        const student = studentMap.get(row.studentId);
        const latestEval = row.evaluations[0];
        const isReleased = latestEval?.evaluationStatus === 'PUBLISHED';
        const isSubmitted = row.submittedAt !== null && ALL_SUBMITTED_STATUSES.includes(row.submissionStatus);

        return {
          id: row.id,
          assignmentId: row.assignmentId,
          assignmentTitle: row.assignment.title,
          courseTitle: row.assignment.courseId ? (courseMap.get(row.assignment.courseId) ?? null) : null,
          studentId: row.studentId,
          studentCode: student?.studentProfile?.studentCode ?? null,
          studentName: formatUserName(student, row.studentId),
          attemptNumber: row.attemptNumber,
          submittedAt: row.submittedAt,
          submissionStatus: isSubmitted ? row.submissionStatus : 'IN_PROGRESS',
          isSubmitted,
          isLate: row.isLate,
          attachmentCount: row.files.length,
          evaluationStatus: latestEval?.evaluationStatus ?? (isSubmitted ? 'PENDING' : 'NOT_APPLICABLE'),
          releasedMarks: isReleased ? Number(latestEval.marksObtained) : null,
          maximumMarks: Number(row.assignment.maximumMarks),
        };
      }),
      total,
      page,
      pageSize,
    };
  }

  async listSubmissions(assignmentId: string, query: AdminSubmissionListQueryDto) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: { id: true, title: true, dueAt: true, maximumMarks: true, status: true },
    });
    if (!assignment) {
      throw new NotFoundException('Assignment not found.');
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where = await this.buildSubmissionWhere(query, assignmentId);

    const [total, rows] = await Promise.all([
      this.prisma.assignmentSubmission.count({ where }),
      this.prisma.assignmentSubmission.findMany({
        where,
        orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          files: { select: { id: true } },
          evaluations: {
            orderBy: { evaluatedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              marksObtained: true,
              maximumMarks: true,
              percentage: true,
              evaluationStatus: true,
              publishedAt: true,
            },
          },
        },
      }),
    ]);

    const studentIds = Array.from(new Set(rows.map((r) => r.studentId)));
    const students =
      studentIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: studentIds } },
            select: {
              id: true,
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
              studentProfile: { select: { studentCode: true } },
            },
          })
        : [];
    const studentMap = new Map(students.map((s) => [s.id, s]));

    const items = rows.map((row) => {
      const student = studentMap.get(row.studentId);
      const latestEval = row.evaluations[0];
      const isReleased = latestEval?.evaluationStatus === 'PUBLISHED';
      const isSubmitted = row.submittedAt !== null && ALL_SUBMITTED_STATUSES.includes(row.submissionStatus);

      return {
        id: row.id,
        assignmentId: row.assignmentId,
        studentId: row.studentId,
        studentCode: student?.studentProfile?.studentCode ?? null,
        studentName: formatUserName(student, row.studentId),
        studentEmail: student?.email ?? null,
        attemptNumber: row.attemptNumber,
        submittedAt: row.submittedAt,
        submissionStatus: isSubmitted ? row.submissionStatus : 'IN_PROGRESS',
        isSubmitted,
        isLate: row.isLate,
        attachmentCount: row.files.length,
        evaluationStatus: latestEval?.evaluationStatus ?? (isSubmitted ? 'PENDING' : 'NOT_APPLICABLE'),
        releasedMarks: isReleased ? Number(latestEval.marksObtained) : null,
        maximumMarks: Number(assignment.maximumMarks),
      };
    });

    return {
      assignment: {
        id: assignment.id,
        title: assignment.title,
        dueAt: assignment.dueAt,
        maximumMarks: Number(assignment.maximumMarks),
        status: assignment.status,
      },
      items,
      total,
      page,
      pageSize,
    };
  }

  async getSubmissionDetail(assignmentId: string, submissionId: string) {
    const submission = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            dueAt: true,
            maximumMarks: true,
            passingMarks: true,
            courseId: true,
          },
        },
        files: { orderBy: { sequenceNumber: 'asc' } },
        evaluations: {
          orderBy: { evaluatedAt: 'desc' },
          select: {
            id: true,
            evaluatorId: true,
            marksObtained: true,
            maximumMarks: true,
            percentage: true,
            feedback: true,
            // Explicitly omit privateNotes (marking guidance / internal notes) from admin/learner read-only payloads.
            evaluationStatus: true,
            evaluatedAt: true,
            publishedAt: true,
          },
        },
        revisionRequests: { orderBy: { requestedAt: 'desc' } },
      },
    });

    // IDOR guard: ensure submission belongs to the requested assignment.
    if (!submission || submission.assignmentId !== assignmentId) {
      throw new NotFoundException('Submission not found for this assignment.');
    }

    const [student, attempts] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: submission.studentId },
        select: {
          id: true,
          email: true,
          accountStatus: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
          studentProfile: { select: { studentCode: true } },
        },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { assignmentId, studentId: submission.studentId },
        orderBy: { attemptNumber: 'desc' },
        select: {
          id: true,
          attemptNumber: true,
          submissionStatus: true,
          submittedAt: true,
          isLate: true,
        },
      }),
    ]);

    const publishedEvaluation = submission.evaluations.find((e) => e.evaluationStatus === 'PUBLISHED') ?? null;
    const latestEvaluation = submission.evaluations[0] ?? null;

    return {
      id: submission.id,
      assignmentId: submission.assignmentId,
      assignmentTitle: submission.assignment.title,
      dueAt: submission.assignment.dueAt,
      maximumMarks: Number(submission.assignment.maximumMarks),
      readOnly: true,
      student: {
        id: submission.studentId,
        studentCode: student?.studentProfile?.studentCode ?? null,
        name: formatUserName(student, submission.studentId),
        email: student?.email ?? null,
        accountStatus: student?.accountStatus ?? null,
      },
      attemptNumber: submission.attemptNumber,
      submissionStatus: submission.submissionStatus,
      isSubmitted: submission.submittedAt !== null && ALL_SUBMITTED_STATUSES.includes(submission.submissionStatus),
      submittedAt: submission.submittedAt,
      isLate: submission.isLate,
      writtenAnswer: submission.writtenAnswer,
      submissionComments: submission.submissionComments,
      attachments: submission.files.map((f) => ({
        id: f.id,
        resourceId: f.resourceId,
        fileCategory: f.fileCategory,
        displayName: f.displayName,
        sequenceNumber: f.sequenceNumber,
      })),
      attemptHistory: attempts,
      evaluation: {
        status: latestEvaluation?.evaluationStatus ?? 'PENDING',
        releasedMarks: publishedEvaluation ? Number(publishedEvaluation.marksObtained) : null,
        percentage: publishedEvaluation ? Number(publishedEvaluation.percentage) : null,
        tutorFeedback: publishedEvaluation?.feedback ?? null,
        evaluatedAt: latestEvaluation?.evaluatedAt ?? null,
        publishedAt: publishedEvaluation?.publishedAt ?? null,
      },
      correctionHistory: submission.revisionRequests.map((r) => ({
        id: r.id,
        evaluatorId: r.evaluatorId,
        revisionInstructions: r.revisionInstructions,
        status: r.status,
        requestedAt: r.requestedAt,
        resolvedAt: r.resolvedAt,
      })),
    };
  }

  async getAnalytics(query: AdminAssignmentAnalyticsQueryDto) {
    // Only PUBLISHED assignments with at least one target count toward student obligation calculations.
    const where: Prisma.AssignmentWhereInput = {
      status: 'PUBLISHED',
      targets: { some: {} },
      ...(query.courseId ? { courseId: query.courseId } : {}),
      ...(query.tutorId ? { createdBy: query.tutorId } : {}),
      ...(query.from || query.to
        ? {
            dueAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const assignments = await this.prisma.assignment.findMany({
      where,
      select: {
        id: true,
        courseId: true,
        createdBy: true,
        targets: { select: { targetType: true, targetId: true } },
      },
    });

    if (assignments.length === 0) {
      return {
        formulas: {
          submissionRate: 'submittedStudents / assignedStudents * 100 (PUBLISHED + targeted assignments only)',
          completionRate: 'evaluatedSubmissions / assignedStudents * 100',
          lateSubmissionPercentage: 'lateSubmissions / totalHandedInSubmissions * 100',
        },
        totals: {
          publishedTargetedAssignments: 0,
          expectedSubmissions: 0,
          totalHandedIn: 0,
          lateSubmissions: 0,
          pendingEvaluationCount: 0,
          evaluatedCount: 0,
          submissionRate: 0,
          completionRate: 0,
          lateSubmissionPercentage: 0,
        },
        courseBreakdown: [],
        tutorWorkload: [],
      };
    }

    const assignmentIds = assignments.map((a) => a.id);
    const courseIds = Array.from(new Set(assignments.map((a) => a.courseId)));
    const tutorIds = Array.from(new Set(assignments.map((a) => a.createdBy)));

    const [courses, tutors, enrolments, submissions] = await Promise.all([
      this.prisma.course.findMany({
        where: { id: { in: courseIds } },
        select: { id: true, title: true, courseCode: true },
      }),
      this.prisma.user.findMany({
        where: { id: { in: tutorIds } },
        select: {
          id: true,
          email: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
        },
      }),
      this.prisma.studentCourseEnrolment.findMany({
        where: {
          courseId: { in: courseIds },
          status: { in: ACTIVE_ENROLMENT_STATUSES },
        },
        select: { courseId: true, studentId: true },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: {
          assignmentId: { in: assignmentIds },
          submittedAt: { not: null },
          submissionStatus: { in: ALL_SUBMITTED_STATUSES },
        },
        select: {
          assignmentId: true,
          studentId: true,
          submissionStatus: true,
          isLate: true,
        },
      }),
    ]);

    const courseStudents = new Map<string, Set<string>>();
    for (const e of enrolments) {
      if (!courseStudents.has(e.courseId)) courseStudents.set(e.courseId, new Set());
      courseStudents.get(e.courseId)!.add(e.studentId);
    }

    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const tutorMap = new Map(tutors.map((t) => [t.id, t]));

    let expectedSubmissions = 0;
    let totalHandedIn = 0;
    let lateSubmissions = 0;
    let pendingEvaluationCount = 0;
    let evaluatedCount = 0;

    const byCourse = new Map<
      string,
      { courseId: string; courseTitle: string; assignments: number; expected: number; submitted: number; evaluated: number }
    >();
    const byTutor = new Map<
      string,
      { tutorId: string; tutorName: string; assignments: number; pendingEvaluation: number; evaluated: number }
    >();

    // Deduplicate latest handed-in submission per (assignmentId, studentId).
    const subsByAssignment = new Map<string, typeof submissions>();
    for (const s of submissions) {
      if (!subsByAssignment.has(s.assignmentId)) subsByAssignment.set(s.assignmentId, []);
      subsByAssignment.get(s.assignmentId)!.push(s);
    }

    for (const a of assignments) {
      const targetStudentIds = new Set<string>();
      for (const t of a.targets) {
        if (t.targetType === 'COURSE') {
          for (const sid of courseStudents.get(a.courseId) ?? []) targetStudentIds.add(sid);
        } else if (t.targetType === 'STUDENT') {
          targetStudentIds.add(t.targetId);
        }
      }
      const expected = targetStudentIds.size;
      expectedSubmissions += expected;

      const uniqueStudents = new Map<string, (typeof submissions)[number]>();
      for (const s of subsByAssignment.get(a.id) ?? []) {
        uniqueStudents.set(s.studentId, s);
      }

      const subList = Array.from(uniqueStudents.values());
      const submitted = subList.length;
      const late = subList.filter((s) => s.isLate).length;
      const pendingEval = subList.filter((s) => HANDED_IN_STATUSES.includes(s.submissionStatus)).length;
      const evaluated = subList.filter((s) => s.submissionStatus === 'EVALUATED').length;

      totalHandedIn += submitted;
      lateSubmissions += late;
      pendingEvaluationCount += pendingEval;
      evaluatedCount += evaluated;

      const cEntry = byCourse.get(a.courseId) ?? {
        courseId: a.courseId,
        courseTitle: courseMap.get(a.courseId)?.title ?? a.courseId,
        assignments: 0,
        expected: 0,
        submitted: 0,
        evaluated: 0,
      };
      cEntry.assignments += 1;
      cEntry.expected += expected;
      cEntry.submitted += submitted;
      cEntry.evaluated += evaluated;
      byCourse.set(a.courseId, cEntry);

      const tEntry = byTutor.get(a.createdBy) ?? {
        tutorId: a.createdBy,
        tutorName: formatUserName(tutorMap.get(a.createdBy), a.createdBy),
        assignments: 0,
        pendingEvaluation: 0,
        evaluated: 0,
      };
      tEntry.assignments += 1;
      tEntry.pendingEvaluation += pendingEval;
      tEntry.evaluated += evaluated;
      byTutor.set(a.createdBy, tEntry);
    }

    const round1 = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

    return {
      formulas: {
        submissionRate: 'submittedStudents / assignedStudents * 100 (PUBLISHED + targeted assignments only)',
        completionRate: 'evaluatedSubmissions / assignedStudents * 100',
        lateSubmissionPercentage: 'lateSubmissions / totalHandedInSubmissions * 100',
      },
      totals: {
        publishedTargetedAssignments: assignments.length,
        expectedSubmissions,
        totalHandedIn,
        lateSubmissions,
        pendingEvaluationCount,
        evaluatedCount,
        submissionRate: round1(totalHandedIn, expectedSubmissions),
        completionRate: round1(evaluatedCount, expectedSubmissions),
        lateSubmissionPercentage: round1(lateSubmissions, totalHandedIn),
      },
      courseBreakdown: Array.from(byCourse.values()).map((c) => ({
        ...c,
        submissionRate: round1(c.submitted, c.expected),
        completionRate: round1(c.evaluated, c.expected),
      })),
      tutorWorkload: Array.from(byTutor.values()),
    };
  }

  private async resolveAssignedStudents(
    courseId: string,
    targets: Array<{ targetType: string; targetId: string }>,
  ) {
    const studentIdSet = new Set<string>();
    const hasCourseTarget = targets.some((t) => t.targetType === 'COURSE');

    if (hasCourseTarget) {
      const enrolments = await this.prisma.studentCourseEnrolment.findMany({
        where: { courseId, status: { in: ACTIVE_ENROLMENT_STATUSES } },
        select: { studentId: true },
      });
      for (const e of enrolments) studentIdSet.add(e.studentId);
    }

    for (const t of targets) {
      if (t.targetType === 'STUDENT') {
        studentIdSet.add(t.targetId);
      }
    }

    if (studentIdSet.size === 0) return [];

    const users = await this.prisma.user.findMany({
      where: { id: { in: Array.from(studentIdSet) }, deletedAt: null },
      select: {
        id: true,
        email: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true } },
      },
    });

    return users.map((u) => ({
      id: u.id,
      studentCode: u.studentProfile?.studentCode ?? null,
      name: formatUserName(u, u.id),
      email: u.email,
    }));
  }
}
