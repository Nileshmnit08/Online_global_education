import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AssessmentsService } from '../assessments/assessments.service';
import { CreateExaminationDto } from '../assessments/dto/assessments.dto';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminExaminationAttemptsQueryDto,
  AdminExaminationListQueryDto,
  UpdateAdminExaminationDto,
} from './admin-examinations.dto';

const ACTIVE_ENROLMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];
const SUBMITTED_ATTEMPT_STATUSES = ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'];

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
export class AdminExaminationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assessments: AssessmentsService,
  ) {}

  async getSummary(query?: { from?: string; to?: string }) {
    const now = new Date();
    const dateFilter: Prisma.DateTimeFilter = {};
    if (query?.from) dateFilter.gte = new Date(query.from);
    if (query?.to) dateFilter.lte = new Date(query.to);
    const createdAtWhere = Object.keys(dateFilter).length > 0 ? { startAt: dateFilter } : {};

    const [
      totalExaminations,
      publishedExaminations,
      draftExaminations,
      upcomingExaminations,
      activeExaminations,
      completedExaminations,
      pendingEvaluation,
      resultsAwaitingRelease,
    ] = await Promise.all([
      this.prisma.examination.count({ where: createdAtWhere }),
      this.prisma.examination.count({ where: { ...createdAtWhere, status: 'PUBLISHED' } }),
      this.prisma.examination.count({ where: { ...createdAtWhere, status: 'DRAFT' } }),
      this.prisma.examination.count({
        where: { ...createdAtWhere, status: 'PUBLISHED', startAt: { gt: now } },
      }),
      this.prisma.examination.count({
        where: {
          ...createdAtWhere,
          status: 'PUBLISHED',
          startAt: { lte: now },
          endAt: { gte: now },
        },
      }),
      this.prisma.examination.count({
        where: {
          ...createdAtWhere,
          OR: [{ status: 'COMPLETED' }, { status: 'PUBLISHED', endAt: { lt: now } }],
        },
      }),
      // Submitted attempts waiting for evaluation.
      this.prisma.examinationAttempt.count({
        where: {
          attemptStatus: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
          resultStatus: 'PENDING',
        },
      }),
      // Evaluated attempts awaiting authorized release.
      this.prisma.examinationAttempt.count({
        where: {
          attemptStatus: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
          resultStatus: 'EVALUATED',
        },
      }),
    ]);

    return {
      totalExaminations,
      publishedExaminations,
      draftExaminations,
      upcomingExaminations,
      activeExaminations,
      completedExaminations,
      pendingEvaluation,
      resultsAwaitingRelease,
    };
  }

  async listExaminations(query: AdminExaminationListQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.ExaminationWhereInput = {};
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
    if (query.from || query.to) {
      where.startAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }
    if (query.resultStatus) {
      where.attempts = { some: { resultStatus: query.resultStatus } };
    }

    const [total, exams] = await Promise.all([
      this.prisma.examination.count({ where }),
      this.prisma.examination.findMany({
        where,
        orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          _count: { select: { targets: true, attempts: true } },
        },
      }),
    ]);

    if (exams.length === 0) {
      return { items: [], total, page, pageSize };
    }

    const examIds = exams.map((e) => e.id);
    const courseIds = Array.from(new Set(exams.map((e) => e.courseId).filter(Boolean) as string[]));
    const tutorIds = Array.from(new Set(exams.map((e) => e.createdBy)));

    const [courses, tutors, activeAttempts, pendingEvalAttempts, publishedResults] = await Promise.all([
      courseIds.length > 0
        ? this.prisma.course.findMany({
            where: { id: { in: courseIds } },
            select: { id: true, title: true, courseCode: true },
          })
        : Promise.resolve([]),
      this.prisma.user.findMany({
        where: { id: { in: tutorIds } },
        select: {
          id: true,
          email: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
        },
      }),
      this.prisma.examinationAttempt.groupBy({
        by: ['examinationId'],
        where: { examinationId: { in: examIds }, attemptStatus: 'IN_PROGRESS' },
        _count: { _all: true },
      }),
      this.prisma.examinationAttempt.groupBy({
        by: ['examinationId'],
        where: {
          examinationId: { in: examIds },
          attemptStatus: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
          resultStatus: 'PENDING',
        },
        _count: { _all: true },
      }),
      this.prisma.examinationAttempt.groupBy({
        by: ['examinationId'],
        where: { examinationId: { in: examIds }, resultStatus: 'PUBLISHED' },
        _count: { _all: true },
      }),
    ]);

    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const tutorMap = new Map(tutors.map((t) => [t.id, t]));
    const activeMap = new Map(activeAttempts.map((r) => [r.examinationId, r._count._all]));
    const pendingMap = new Map(pendingEvalAttempts.map((r) => [r.examinationId, r._count._all]));
    const publishedMap = new Map(publishedResults.map((r) => [r.examinationId, r._count._all]));

    const items = exams.map((e) => {
      const course = e.courseId ? courseMap.get(e.courseId) : undefined;
      const tutor = tutorMap.get(e.createdBy);
      return {
        id: e.id,
        title: e.title,
        status: e.status,
        courseId: e.courseId,
        courseTitle: course?.title ?? null,
        courseCode: course?.courseCode ?? null,
        tutorId: e.createdBy,
        tutorName: formatUserName(tutor, e.createdBy),
        durationMinutes: e.durationMinutes,
        startAt: e.startAt,
        endAt: e.endAt,
        totalMarks: Number(e.totalMarks),
        passingMarks: Number(e.passingMarks),
        targetCount: e._count.targets,
        attemptCount: e._count.attempts,
        activeAttemptCount: activeMap.get(e.id) ?? 0,
        pendingEvaluationCount: pendingMap.get(e.id) ?? 0,
        publishedResultCount: publishedMap.get(e.id) ?? 0,
      };
    });

    return { items, total, page, pageSize };
  }

  async createExamination(dto: CreateExaminationDto, actor: AuthenticatedUser) {
    return this.assessments.createExamination(dto, actor);
  }

  async getExaminationDetail(examId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: examId },
      include: { targets: true },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const [course, tutor, auditLogs] = await Promise.all([
      exam.courseId
        ? this.prisma.course.findUnique({
            where: { id: exam.courseId },
            select: { id: true, title: true, courseCode: true },
          })
        : Promise.resolve(null),
      this.prisma.user.findUnique({
        where: { id: exam.createdBy },
        select: {
          id: true,
          email: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
        },
      }),
      this.prisma.examinationAuditLog.findMany({
        where: { examinationId: examId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      id: exam.id,
      title: exam.title,
      description: exam.description,
      courseId: exam.courseId,
      courseTitle: course?.title ?? null,
      courseCode: course?.courseCode ?? null,
      subjectId: exam.subjectId,
      tutorId: exam.createdBy,
      tutorName: formatUserName(tutor, exam.createdBy),
      durationMinutes: exam.durationMinutes,
      startAt: exam.startAt,
      endAt: exam.endAt,
      totalMarks: Number(exam.totalMarks),
      passingMarks: Number(exam.passingMarks),
      examinationPolicy: exam.examinationPolicy,
      status: exam.status,
      targets: exam.targets,
      auditLogs,
      createdAt: exam.createdAt,
    };
  }

  async updateExamination(
    examId: string,
    dto: UpdateAdminExaminationDto,
    actor: AuthenticatedUser,
  ) {
    const existing = await this.prisma.examination.findUnique({ where: { id: examId } });
    if (!existing) throw new NotFoundException('Examination not found.');
    if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
      throw new BadRequestException(`Cannot edit an examination with status ${existing.status}.`);
    }

    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (endAt <= startAt) {
      throw new BadRequestException('endAt must be strictly after startAt.');
    }

    const updated = await this.prisma.examination.update({
      where: { id: examId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.durationMinutes !== undefined ? { durationMinutes: dto.durationMinutes } : {}),
        ...(dto.startAt !== undefined ? { startAt } : {}),
        ...(dto.endAt !== undefined ? { endAt } : {}),
        ...(dto.passingMarks !== undefined ? { passingMarks: dto.passingMarks } : {}),
      },
    });

    await this.prisma.examinationAuditLog.create({
      data: {
        examinationId: examId,
        actorUserId: actor.userId,
        action: 'ADMIN_UPDATE_EXAMINATION',
        eventData: dto as unknown as Prisma.InputJsonValue,
      },
    });

    return updated;
  }

  async publishExamination(examId: string, actor: AuthenticatedUser) {
    return this.assessments.publishExamination(examId, actor);
  }

  async cancelExamination(examId: string, actor: AuthenticatedUser) {
    return this.assessments.cancelExamination(examId, actor);
  }

  async getMonitoring(examId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: examId },
      include: { targets: true },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const eligibleStudents = await this.resolveEligibleStudents(exam.courseId, exam.targets);
    const attempts = await this.prisma.examinationAttempt.findMany({
      where: { examinationId: examId },
      orderBy: [{ studentId: 'asc' }, { attemptNumber: 'desc' }],
    });

    const now = new Date();
    const latestByStudent = new Map<string, (typeof attempts)[number]>();
    for (const a of attempts) {
      if (!latestByStudent.has(a.studentId)) {
        latestByStudent.set(a.studentId, a);
      }
    }

    let startedAttempts = 0;
    let activeAttempts = 0;
    let submittedAttempts = 0;
    let expiredAttempts = 0;
    let notStartedStudents = 0;

    const studentRows = eligibleStudents.map((s) => {
      const latest = latestByStudent.get(s.id);
      if (!latest) {
        notStartedStudents += 1;
        return {
          studentId: s.id,
          studentCode: s.studentCode,
          studentName: s.name,
          email: s.email,
          state: 'NOT_STARTED',
          attemptId: null,
          attemptNumber: 0,
          startedAt: null,
          submittedAt: null,
          serverDeadlineAt: null,
        };
      }

      startedAttempts += 1;
      const isExpired =
        latest.attemptStatus === 'AUTO_SUBMITTED' ||
        (latest.attemptStatus === 'IN_PROGRESS' && now > latest.serverDeadlineAt);
      const isSubmitted = SUBMITTED_ATTEMPT_STATUSES.includes(latest.attemptStatus);
      const isActive = latest.attemptStatus === 'IN_PROGRESS' && now <= latest.serverDeadlineAt;

      if (isActive) activeAttempts += 1;
      if (isSubmitted) submittedAttempts += 1;
      if (isExpired) expiredAttempts += 1;

      return {
        studentId: s.id,
        studentCode: s.studentCode,
        studentName: s.name,
        email: s.email,
        state: isActive ? 'ACTIVE' : isExpired && latest.attemptStatus === 'IN_PROGRESS' ? 'EXPIRED' : latest.attemptStatus,
        attemptId: latest.id,
        attemptNumber: latest.attemptNumber,
        startedAt: latest.startedAt,
        submittedAt: latest.submittedAt,
        serverDeadlineAt: latest.serverDeadlineAt,
      };
    });

    return {
      examination: {
        id: exam.id,
        title: exam.title,
        status: exam.status,
        startAt: exam.startAt,
        endAt: exam.endAt,
        durationMinutes: exam.durationMinutes,
      },
      counts: {
        eligibleStudents: eligibleStudents.length,
        startedAttempts,
        activeAttempts,
        submittedAttempts,
        notStartedStudents,
        expiredAttempts,
      },
      students: studentRows,
    };
  }

  async listAttempts(examId: string, query: AdminExaminationAttemptsQueryDto) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: examId },
      select: { id: true, title: true, durationMinutes: true, totalMarks: true },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.ExaminationAttemptWhereInput = { examinationId: examId };
    if (query.status) where.attemptStatus = query.status;

    if (query.q?.trim()) {
      const q = query.q.trim();
      const users = await this.prisma.user.findMany({
        where: {
          deletedAt: null,
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { profile: { firstName: { contains: q, mode: 'insensitive' } } },
            { profile: { lastName: { contains: q, mode: 'insensitive' } } },
          ],
        },
        select: { id: true },
        take: 100,
      });
      where.studentId = { in: users.map((u) => u.id) };
    }

    const [total, rows] = await Promise.all([
      this.prisma.examinationAttempt.count({ where }),
      this.prisma.examinationAttempt.findMany({
        where,
        orderBy: [{ startedAt: 'desc' }, { attemptNumber: 'desc' }],
        skip,
        take: pageSize,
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

    return {
      examination: {
        id: exam.id,
        title: exam.title,
        durationMinutes: exam.durationMinutes,
        totalMarks: Number(exam.totalMarks),
      },
      items: rows.map((r) => {
        const student = studentMap.get(r.studentId);
        return {
          id: r.id,
          studentId: r.studentId,
          studentCode: student?.studentProfile?.studentCode ?? null,
          studentName: formatUserName(student, r.studentId),
          studentEmail: student?.email ?? null,
          attemptNumber: r.attemptNumber,
          attemptStatus: r.attemptStatus,
          resultStatus: r.resultStatus,
          startedAt: r.startedAt,
          submittedAt: r.submittedAt,
          serverDeadlineAt: r.serverDeadlineAt,
          totalMarks: Number(r.totalMarks),
          marksObtained: Number(r.marksObtained),
        };
      }),
      total,
      page,
      pageSize,
    };
  }

  async getResults(examId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: examId },
      select: { id: true, title: true, totalMarks: true, passingMarks: true, status: true },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const [attempts, releaseLogs] = await Promise.all([
      this.prisma.examinationAttempt.findMany({
        where: { examinationId: examId },
        orderBy: [{ studentId: 'asc' }, { attemptNumber: 'desc' }],
        include: { result: true },
      }),
      this.prisma.examinationAuditLog.findMany({
        where: { examinationId: examId, action: 'PUBLISH_RESULT' },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const studentIds = Array.from(new Set(attempts.map((a) => a.studentId)));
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

    let activeCount = 0;
    let pendingEvaluationCount = 0;
    let draftEvaluatedCount = 0;
    let releasedCount = 0;

    const rows = attempts.map((a) => {
      if (a.attemptStatus === 'IN_PROGRESS') activeCount += 1;
      else if (a.resultStatus === 'PENDING') pendingEvaluationCount += 1;
      else if (a.resultStatus === 'EVALUATED') draftEvaluatedCount += 1;
      else if (a.resultStatus === 'PUBLISHED') releasedCount += 1;

      const student = studentMap.get(a.studentId);
      const canRelease =
        (a.attemptStatus === 'SUBMITTED' || a.attemptStatus === 'AUTO_SUBMITTED') &&
        a.resultStatus === 'EVALUATED';

      return {
        attemptId: a.id,
        studentId: a.studentId,
        studentCode: student?.studentProfile?.studentCode ?? null,
        studentName: formatUserName(student, a.studentId),
        attemptNumber: a.attemptNumber,
        attemptStatus: a.attemptStatus,
        resultStatus: a.resultStatus,
        totalMarks: Number(a.totalMarks),
        marksObtained: Number(a.marksObtained),
        percentage: a.result ? Number(a.result.percentage) : null,
        passStatus: a.result?.passStatus ?? null,
        publishedAt: a.result?.publishedAt ?? null,
        canRelease,
      };
    });

    return {
      examination: {
        id: exam.id,
        title: exam.title,
        totalMarks: Number(exam.totalMarks),
        passingMarks: Number(exam.passingMarks),
        status: exam.status,
      },
      summary: {
        totalAttempts: attempts.length,
        activeCount,
        pendingEvaluationCount,
        draftEvaluatedCount,
        releasedCount,
      },
      results: rows,
      releaseHistory: releaseLogs,
    };
  }

  async publishAttemptResult(examId: string, attemptId: string, actor: AuthenticatedUser) {
    const attempt = await this.prisma.examinationAttempt.findUnique({
      where: { id: attemptId },
      select: { id: true, examinationId: true },
    });
    // IDOR guard: ensure attempt belongs to the requested examination.
    if (!attempt || attempt.examinationId !== examId) {
      throw new NotFoundException('Examination attempt not found for this examination.');
    }
    return this.assessments.publishAttemptResult(attemptId, actor);
  }

  private async resolveEligibleStudents(
    courseId: string | null,
    targets: Array<{ targetType: string; targetId: string }>,
  ) {
    const studentIds = new Set<string>();
    const hasCourseTarget = targets.some((t) => t.targetType === 'COURSE');

    if (courseId && (hasCourseTarget || targets.length === 0)) {
      const enrolments = await this.prisma.studentCourseEnrolment.findMany({
        where: { courseId, status: { in: ACTIVE_ENROLMENT_STATUSES } },
        select: { studentId: true },
      });
      for (const e of enrolments) studentIds.add(e.studentId);
    }

    for (const t of targets) {
      if (t.targetType === 'STUDENT') studentIds.add(t.targetId);
    }

    if (studentIds.size === 0) return [];

    const users = await this.prisma.user.findMany({
      where: { id: { in: Array.from(studentIds) }, deletedAt: null },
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
