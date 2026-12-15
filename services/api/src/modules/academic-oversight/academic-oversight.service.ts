import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PENDING_IN_DATABASE } from '../learning-content/review-decision';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { EnrolmentListQueryDto, PageQueryDto, StudentListQueryDto, TutorListQueryDto } from './academic-oversight.dto';
import {
  AWAITING_REVIEW,
  ENROLLED_STATUSES,
  examState,
  pairKey,
  personName,
  progressByPair,
  progressView,
  rate,
  submissionState,
} from './academic-oversight.rules';

const person = {
  id: true,
  email: true,
  accountStatus: true,
  createdAt: true,
  profile: { select: { displayName: true, firstName: true, lastName: true } },
} satisfies Prisma.UserSelect;

const holding = (code: string): Prisma.UserWhereInput => ({ deletedAt: null, userRoles: { some: { role: { code } } } });

/** Every word of the search must appear in the email or a name, so "asha rao" finds Asha Rao. */
const matching = (search?: string): Prisma.UserWhereInput[] =>
  (search?.trim().split(/\s+/).filter(Boolean) ?? []).map((word) => {
    const contains = { contains: word, mode: 'insensitive' as const };
    return {
      OR: [
        { email: contains },
        { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } },
      ],
    };
  });

const paging = (q: PageQueryDto) => {
  const page = q.page ?? 1;
  const limit = q.limit ?? 20;
  return { page, limit, skip: (page - 1) * limit, take: limit };
};

/** Read-only academic records for administrators. Nothing here creates, changes or releases anything. */
@Injectable()
export class AcademicOversightService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Dashboard
  // ---------------------------------------------------------------------------

  async summary() {
    const [students, tutors, byStatus, activeEnrolments, completed, pendingApprovals, pendingSubmissions, registrations, enrolments, courses, audit] =
      await Promise.all([
        this.prisma.user.count({ where: holding('STUDENT') }),
        this.prisma.user.count({ where: holding('TUTOR') }),
        this.prisma.course.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.studentCourseEnrolment.count({ where: { status: 'ACTIVE' } }),
        this.prisma.studentCourseProgress.findMany({
          where: { courseStatus: 'COMPLETED' },
          select: { studentId: true, courseId: true },
          distinct: ['studentId', 'courseId'],
        }),
        this.prisma.contentPublicationReview.count({ where: { decision: PENDING_IN_DATABASE } }),
        this.prisma.assignmentSubmission.count({
          where: { submissionStatus: { in: AWAITING_REVIEW }, evaluations: { none: { evaluationStatus: 'PUBLISHED' } } },
        }),
        this.prisma.user.findMany({ where: holding('STUDENT'), select: person, orderBy: { createdAt: 'desc' }, take: 5 }),
        this.prisma.studentCourseEnrolment.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
        this.prisma.course.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: { id: true, title: true, status: true, updatedAt: true },
        }),
        this.prisma.contentAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
      ]);

    const [names, titles] = await Promise.all([
      this.names([...enrolments.map((e) => e.studentId), ...audit.map((a) => a.actorUserId)]),
      this.titles(enrolments.map((e) => e.courseId)),
    ]);
    const count = (status: string) => byStatus.find((g) => g.status === status)?._count._all ?? 0;

    return {
      students,
      tutors,
      courses: {
        total: byStatus.reduce((sum, g) => sum + g._count._all, 0),
        published: count('PUBLISHED'),
        draft: count('DRAFT'),
      },
      activeEnrolments,
      completedCourses: completed.length,
      pendingApprovals,
      pendingAssignmentReviews: pendingSubmissions,
      recentRegistrations: registrations.map((u) => ({ id: u.id, name: personName(u.profile), email: u.email, registeredAt: u.createdAt })),
      recentEnrolments: enrolments.map((e) => ({
        id: e.id,
        studentId: e.studentId,
        studentName: names.get(e.studentId) ?? null,
        courseId: e.courseId,
        courseTitle: titles.get(e.courseId) ?? '',
        status: e.status,
        enrolledAt: e.createdAt,
      })),
      recentCourses: courses,
      activity: audit.map((a) => ({
        id: a.id,
        action: a.actionType,
        entityType: a.entityType,
        actorName: names.get(a.actorUserId) ?? null,
        at: a.createdAt,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // Students
  // ---------------------------------------------------------------------------

  async students(query: StudentListQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const and: Prisma.UserWhereInput[] = [holding('STUDENT'), ...matching(query.search)];
    if (query.enrolmentStatus) {
      // Course enrolments have no relation to users in the schema, so the matching students are looked up first.
      const ids = await this.prisma.studentCourseEnrolment.findMany({
        where: { status: query.enrolmentStatus },
        select: { studentId: true },
        distinct: ['studentId'],
      });
      and.push({ id: { in: ids.map((r) => r.studentId) } });
    }
    const where: Prisma.UserWhereInput = { AND: and };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: person, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.user.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [enrolments, progress] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({ where: { studentId: { in: ids } }, select: { studentId: true, courseId: true, status: true } }),
      this.prisma.studentCourseProgress.findMany({ where: { studentId: { in: ids } } }),
    ]);
    const best = progressByPair(progress);

    return {
      items: rows.map((u) => {
        const own = enrolments.filter((e) => e.studentId === u.id && ENROLLED_STATUSES.includes(e.status));
        const courses = new Map(own.map((e) => [e.courseId, progressView(best.get(pairKey(u.id, e.courseId)), e.status)]));
        return {
          id: u.id,
          name: personName(u.profile),
          email: u.email,
          accountStatus: u.accountStatus,
          registeredAt: u.createdAt,
          enrolledCourses: courses.size,
          completedCourses: [...courses.values()].filter((v) => v.completionStatus === 'COMPLETED').length,
        };
      }),
      total,
      page,
      limit,
    };
  }

  async student(studentId: string) {
    const user = await this.prisma.user.findFirst({ where: { id: studentId, ...holding('STUDENT') }, select: person });
    if (!user) throw new NotFoundException('Student not found.');

    const [enrolments, progress, submissions, attempts, certificates] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.studentCourseProgress.findMany({ where: { studentId } }),
      this.prisma.assignmentSubmission.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          attemptNumber: true,
          submissionStatus: true,
          submittedAt: true,
          isLate: true,
          assignment: { select: { title: true, courseId: true } },
          evaluations: {
            orderBy: { evaluatedAt: 'desc' },
            select: { evaluationStatus: true, marksObtained: true, maximumMarks: true, publishedAt: true },
          },
        },
      }),
      this.prisma.examinationAttempt.findMany({
        where: { studentId },
        orderBy: { startedAt: 'desc' },
        take: 100,
        // Never the questions or answers: only where the attempt stands.
        select: {
          id: true,
          attemptNumber: true,
          attemptStatus: true,
          resultStatus: true,
          submittedAt: true,
          examination: { select: { title: true, courseId: true } },
          result: { select: { marksObtained: true, totalMarks: true, percentage: true, passStatus: true, publishedAt: true } },
        },
      }),
      this.prisma.certificate.findMany({
        where: { studentId },
        orderBy: { issuedAt: 'desc' },
        select: { id: true, certificateNumber: true, courseTitle: true, status: true, issuedAt: true, revokedAt: true },
      }),
    ]);

    const titles = await this.titles([
      ...enrolments.map((e) => e.courseId),
      ...submissions.map((s) => s.assignment.courseId),
      ...attempts.map((a) => a.examination.courseId).filter((c): c is string => !!c),
    ]);
    const best = progressByPair(progress);

    return {
      id: user.id,
      name: personName(user.profile),
      email: user.email,
      accountStatus: user.accountStatus,
      registeredAt: user.createdAt,
      enrolments: enrolments.map((e) => ({
        id: e.id,
        courseId: e.courseId,
        courseTitle: titles.get(e.courseId) ?? '',
        status: e.status,
        source: e.enrolmentSource,
        enrolledAt: e.createdAt,
        endedAt: e.actualEndDate,
        ...progressView(best.get(pairKey(studentId, e.courseId)), e.status),
      })),
      assignments: submissions.map((s) => {
        const state = submissionState(s);
        const released = s.evaluations.find((e) => e.evaluationStatus === 'PUBLISHED');
        return {
          id: s.id,
          title: s.assignment.title,
          courseTitle: titles.get(s.assignment.courseId) ?? '',
          attemptNumber: s.attemptNumber,
          submittedAt: s.submittedAt,
          isLate: s.isLate,
          state,
          marks: released ? Number(released.marksObtained) : null,
          maximumMarks: released ? Number(released.maximumMarks) : null,
        };
      }),
      examinations: attempts.map((a) => {
        const state = examState(a);
        const result = state === 'RELEASED' ? a.result : null;
        return {
          id: a.id,
          title: a.examination.title,
          courseTitle: (a.examination.courseId && titles.get(a.examination.courseId)) || null,
          attemptNumber: a.attemptNumber,
          submittedAt: a.submittedAt,
          state,
          marks: result ? Number(result.marksObtained) : null,
          maximumMarks: result ? Number(result.totalMarks) : null,
          percentage: result ? Number(result.percentage) : null,
          passStatus: result?.passStatus ?? null,
        };
      }),
      certificates,
    };
  }

  // ---------------------------------------------------------------------------
  // Tutors
  // ---------------------------------------------------------------------------

  async tutors(query: TutorListQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const and: Prisma.UserWhereInput[] = [holding('TUTOR'), ...matching(query.search)];
    if (query.accountStatus) and.push({ accountStatus: query.accountStatus });
    if (query.verificationStatus) and.push({ tutorProfile: { is: { verificationStatus: query.verificationStatus } } });
    const where: Prisma.UserWhereInput = { AND: and };
    const select = { ...person, tutorProfile: { select: { professionalDisplayName: true, verificationStatus: true } } };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, select, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.user.count({ where }),
    ]);
    const items = await Promise.all(
      rows.map(async (u) => {
        const courseIds = await tutorCourseIds(this.prisma, u.id);
        const students = await this.prisma.studentCourseEnrolment.findMany({
          where: { courseId: { in: courseIds }, status: { in: ENROLLED_STATUSES } },
          select: { studentId: true },
          distinct: ['studentId'],
        });
        return {
          id: u.id,
          name: u.tutorProfile?.professionalDisplayName ?? personName(u.profile),
          email: u.email,
          accountStatus: u.accountStatus,
          verificationStatus: u.tutorProfile?.verificationStatus ?? null,
          courses: courseIds.length,
          students: students.length,
          registeredAt: u.createdAt,
        };
      }),
    );
    return { items, total, page, limit };
  }

  async tutor(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, ...holding('TUTOR') },
      select: {
        ...person,
        tutorProfile: {
          select: {
            id: true,
            professionalDisplayName: true,
            headline: true,
            professionalBio: true,
            experienceYears: true,
            verificationStatus: true,
            profileStatus: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Tutor not found.');

    const courseIds = await tutorCourseIds(this.prisma, userId);
    const [courses, enrolments, expertise] = await Promise.all([
      this.prisma.course.findMany({
        where: { id: { in: courseIds } },
        orderBy: { title: 'asc' },
        select: { id: true, title: true, status: true },
      }),
      this.prisma.studentCourseEnrolment.findMany({
        where: { courseId: { in: courseIds }, status: { in: ENROLLED_STATUSES } },
        select: { courseId: true, studentId: true },
        distinct: ['courseId', 'studentId'],
      }),
      user.tutorProfile
        ? this.prisma.tutorSubjectExpertise.findMany({ where: { tutorId: user.tutorProfile.id }, select: { courseId: true } })
        : Promise.resolve([] as { courseId: string | null }[]),
    ]);
    const direct = new Set(expertise.map((e) => e.courseId));

    return {
      id: user.id,
      name: user.tutorProfile?.professionalDisplayName ?? personName(user.profile),
      email: user.email,
      accountStatus: user.accountStatus,
      registeredAt: user.createdAt,
      profile: user.tutorProfile && {
        headline: user.tutorProfile.headline,
        bio: user.tutorProfile.professionalBio,
        experienceYears: user.tutorProfile.experienceYears,
        verificationStatus: user.tutorProfile.verificationStatus,
        profileStatus: user.tutorProfile.profileStatus,
      },
      courses: courses.map((c) => ({
        courseId: c.id,
        title: c.title,
        status: c.status,
        enrolled: enrolments.filter((e) => e.courseId === c.id).length,
        // DIRECT is set from the course editor; GROUP comes from an academic group and is changed there.
        assignedThrough: direct.has(c.id) ? 'DIRECT' : 'GROUP',
      })),
    };
  }

  /** Everyone who can teach a course, however they were assigned, and whether a version is waiting for review. */
  async courseTutors(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, versions: { select: { id: true } } },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const [expertise, groups, subjects, pendingReviews] = await Promise.all([
      this.prisma.tutorSubjectExpertise.findMany({ where: { courseId }, select: { tutor: { select: { userId: true } } } }),
      this.prisma.groupInstructor.findMany({ where: { group: { courseId } }, select: { instructorId: true } }),
      this.prisma.groupSubject.findMany({ where: { courseId }, select: { instructorId: true } }),
      this.prisma.contentPublicationReview.count({
        where: { decision: PENDING_IN_DATABASE, contentType: 'VERSION', contentId: { in: course.versions.map((v) => v.id) } },
      }),
    ]);
    const direct = new Set(expertise.map((e) => e.tutor.userId));
    const candidates = [...new Set([...direct, ...groups.map((g) => g.instructorId), ...subjects.map((s) => s.instructorId)])].filter(
      (id): id is string => !!id,
    );
    // The same rule that grants access decides who is listed: an ended or archived group does not count.
    const current: string[] = [];
    for (const userId of candidates) {
      if ((await tutorCourseIds(this.prisma, userId, courseId)).length) current.push(userId);
    }
    const names = await this.names(current);
    return {
      tutors: current.map((userId) => ({ userId, name: names.get(userId) ?? 'Unnamed tutor', assignedThrough: direct.has(userId) ? 'DIRECT' : 'GROUP' })),
      pendingReviews,
    };
  }

  // ---------------------------------------------------------------------------
  // Enrolments
  // ---------------------------------------------------------------------------

  async enrolments(query: EnrolmentListQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const where: Prisma.StudentCourseEnrolmentWhereInput = { status: query.status, courseId: query.courseId };
    const search = query.search?.trim();
    if (search) {
      const [users, courses] = await Promise.all([
        this.prisma.user.findMany({ where: { AND: matching(search) }, select: { id: true }, take: 500 }),
        this.prisma.course.findMany({ where: { title: { contains: search, mode: 'insensitive' } }, select: { id: true } }),
      ]);
      where.OR = [{ studentId: { in: users.map((u) => u.id) } }, { courseId: { in: courses.map((c) => c.id) } }];
    }

    const [rows, total] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.studentCourseEnrolment.count({ where }),
    ]);
    const studentIds = rows.map((r) => r.studentId);
    const [names, titles, progress] = await Promise.all([
      this.names(studentIds),
      this.titles(rows.map((r) => r.courseId)),
      this.prisma.studentCourseProgress.findMany({ where: { studentId: { in: studentIds } } }),
    ]);
    const best = progressByPair(progress);

    return {
      items: rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentName: names.get(r.studentId) ?? null,
        courseId: r.courseId,
        courseTitle: titles.get(r.courseId) ?? '',
        status: r.status,
        source: r.enrolmentSource,
        enrolledAt: r.createdAt,
        endedAt: r.actualEndDate,
        ...progressView(best.get(pairKey(r.studentId, r.courseId)), r.status),
      })),
      total,
      page,
      limit,
    };
  }

  /** Every enrolment this student has had on the same course, and what was recorded about each. */
  async enrolmentHistory(enrolmentId: string) {
    const enrolment = await this.prisma.studentCourseEnrolment.findUnique({ where: { id: enrolmentId } });
    if (!enrolment) throw new NotFoundException('Enrolment not found.');
    const all = await this.prisma.studentCourseEnrolment.findMany({
      where: { studentId: enrolment.studentId, courseId: enrolment.courseId },
      orderBy: { createdAt: 'asc' },
    });
    const events = await this.prisma.authorizationAuditLog.findMany({
      where: { resourceType: 'STUDENT_COURSE_ENROLMENT', resourceId: { in: all.map((e) => e.id) } },
      orderBy: { createdAt: 'asc' },
    });
    const names = await this.names(events.map((e) => e.actorUserId).filter((id): id is string => !!id));

    return {
      enrolments: all.map((e) => ({ id: e.id, status: e.status, source: e.enrolmentSource, enrolledAt: e.createdAt, endedAt: e.actualEndDate })),
      events: events.map((e) => ({ id: e.id, action: e.action, actorName: (e.actorUserId && names.get(e.actorUserId)) || null, at: e.createdAt })),
    };
  }

  // ---------------------------------------------------------------------------
  // Performance
  // ---------------------------------------------------------------------------

  /** Totals per course. Counts only: no individual marks, answers or unreleased results. */
  async performance() {
    const [courses, enrolments, progress, submissions, attempts] = await Promise.all([
      this.prisma.course.findMany({ orderBy: { title: 'asc' }, select: { id: true, title: true, status: true } }),
      this.prisma.studentCourseEnrolment.findMany({
        where: { status: { in: ENROLLED_STATUSES } },
        select: { studentId: true, courseId: true, status: true },
      }),
      this.prisma.studentCourseProgress.findMany(),
      this.prisma.assignmentSubmission.findMany({
        select: { submissionStatus: true, assignment: { select: { courseId: true } }, evaluations: { select: { evaluationStatus: true } } },
      }),
      this.prisma.examinationAttempt.findMany({
        select: {
          studentId: true,
          attemptStatus: true,
          resultStatus: true,
          examination: { select: { courseId: true } },
          result: { select: { passStatus: true, publishedAt: true } },
        },
      }),
    ]);
    const best = progressByPair(progress);

    const items = courses.map((course) => {
      const students = new Map(enrolments.filter((e) => e.courseId === course.id).map((e) => [e.studentId, e.status]));
      const views = [...students].map(([studentId, status]) => progressView(best.get(pairKey(studentId, course.id)), status));
      const work = submissions.filter((s) => s.assignment.courseId === course.id).map(submissionState);
      const sat = attempts.filter((a) => a.examination.courseId === course.id && a.attemptStatus !== 'IN_PROGRESS');
      const states = sat.map(examState);
      const released = sat.filter((a) => examState(a) === 'RELEASED');
      const completed = views.filter((v) => v.completionStatus === 'COMPLETED').length;
      return {
        courseId: course.id,
        title: course.title,
        status: course.status,
        enrolled: students.size,
        completed,
        completionRate: rate(completed, students.size),
        averageProgress: students.size ? Math.round((views.reduce((sum, v) => sum + v.progressPercentage, 0) / students.size) * 10) / 10 : null,
        assignments: {
          submitted: work.filter((s) => s !== 'NOT_SUBMITTED').length,
          awaitingEvaluation: work.filter((s) => s === 'AWAITING_EVALUATION').length,
          evaluatedNotReleased: work.filter((s) => s === 'EVALUATED_NOT_RELEASED').length,
          released: work.filter((s) => s === 'RELEASED').length,
        },
        examinations: {
          participants: new Set(sat.map((a) => a.studentId)).size,
          awaitingEvaluation: states.filter((s) => s === 'AWAITING_EVALUATION').length,
          evaluatedNotReleased: states.filter((s) => s === 'EVALUATED_NOT_RELEASED').length,
          released: released.length,
          passRate: rate(released.filter((a) => a.result?.passStatus === 'PASS').length, released.length),
        },
      };
    });
    return { items };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, email: true, profile: { select: { displayName: true, firstName: true, lastName: true } } },
    });
    return new Map(users.map((u) => [u.id, personName(u.profile) ?? u.email]));
  }

  private async titles(ids: string[]) {
    const courses = await this.prisma.course.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, title: true } });
    return new Map(courses.map((c) => [c.id, c.title]));
  }
}
