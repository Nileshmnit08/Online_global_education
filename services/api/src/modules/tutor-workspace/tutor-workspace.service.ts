import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import type {
  TutorAddStudentDto,
  TutorRosterQueryDto,
  TutorStudentCandidateQueryDto,
  TutorVerificationListQueryDto,
  TutorVerifyStudentDto,
} from './dto/tutor-roster.dto';
import { dashboardSummary, rosterPage } from './tutor-overview.queries';

const ENROLLED_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];

/** Read-only views of a tutor's own courses and the students on them. The tutor is always the signed-in user. */
@Injectable()
export class TutorWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * What the tutor dashboard shows about assignments and students, totalled in the database: counts, the five oldest
   * submissions awaiting evaluation, the latest teaching activity and the newest enrolments. Two statements (the
   * course scope, then one aggregate) however many submissions there are.
   */
  async dashboardSummary(tutorUserId: string) {
    return dashboardSummary(this.prisma, tutorUserId, await tutorCourseIds(this.prisma, tutorUserId));
  }

  /** One page of the tutor's students, searched, filtered and ordered in the database (two statements). */
  async roster(tutorUserId: string, query: TutorRosterQueryDto) {
    return rosterPage(this.prisma, tutorUserId, await tutorCourseIds(this.prisma, tutorUserId), query);
  }

  async courses(tutorUserId: string) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId);
    // A fixed number of queries however many courses the tutor has: this runs on every tutor page, against a
    // database that may be a network hop away, so one query per course (as it used to be) adds up quickly.
    const [courses, enrolments, versions] = await Promise.all([
      this.prisma.course.findMany({
        where: { id: { in: ids } },
        select: {
          id: true, title: true, status: true, updatedAt: true, estimatedDurationHours: true, description: true, difficultyLevel: true,
          subject: { select: { name: true } }, educationLevel: { select: { name: true } },
        },
        orderBy: { title: 'asc' },
      }),
      this.prisma.studentCourseEnrolment.findMany({
        where: { courseId: { in: ids }, status: { in: ENROLLED_STATUSES } },
        select: { courseId: true, studentId: true },
        distinct: ['courseId', 'studentId'],
      }),
      this.prisma.courseVersion.findMany({
        where: { courseId: { in: ids } },
        select: { id: true, courseId: true, status: true },
        orderBy: { versionNumber: 'desc' },
      }),
    ]);
    // Lessons shown: the published version, or for a course not yet published its newest version.
    // Content completion is judged on the version the tutor is working on: the newest one that is not archived.
    const shown = new Map<string, string | undefined>();
    const working = new Map<string, { id: string; status: string } | undefined>();
    for (const id of ids) {
      const own = versions.filter((v) => v.courseId === id);
      shown.set(id, (own.find((v) => v.status === 'PUBLISHED') ?? own[0])?.id);
      working.set(id, own.find((v) => v.status !== 'ARCHIVED'));
    }
    const versionIds = [...new Set([...shown.values(), ...[...working.values()].map((v) => v?.id)].filter((v): v is string => !!v))];
    const [lessons, moduleCounts] = versionIds.length
      ? await Promise.all([
          this.prisma.courseLesson.findMany({
            where: { module: { courseVersionId: { in: versionIds } } },
            select: { module: { select: { courseVersionId: true } }, _count: { select: { contentBlocks: true, resourceLinks: true } } },
          }),
          this.prisma.courseModule.groupBy({ by: ['courseVersionId'], where: { courseVersionId: { in: versionIds } }, _count: { _all: true } }),
        ])
      : [[], []];
    const perVersion = new Map<string, { lessons: number; withContent: number; modules: number }>();
    const stats = (versionId: string) => {
      let s = perVersion.get(versionId);
      if (!s) perVersion.set(versionId, (s = { lessons: 0, withContent: 0, modules: 0 }));
      return s;
    };
    for (const l of lessons) {
      if (!l.module.courseVersionId) continue;
      const s = stats(l.module.courseVersionId);
      s.lessons += 1;
      if (l._count.contentBlocks > 0 || l._count.resourceLinks > 0) s.withContent += 1;
    }
    for (const m of moduleCounts) if (m.courseVersionId) stats(m.courseVersionId).modules = m._count._all;
    const enrolledBy = new Map<string, number>();
    for (const e of enrolments) enrolledBy.set(e.courseId, (enrolledBy.get(e.courseId) ?? 0) + 1);
    return courses.map((c) => {
      const w = working.get(c.id);
      const ws = w ? stats(w.id) : null;
      const shownId = shown.get(c.id);
      return {
        courseId: c.id,
        // What a course card needs, so no page has to fetch each course separately.
        subjectName: c.subject?.name ?? null,
        educationLevelName: c.educationLevel?.name ?? null,
        difficultyLevel: c.difficultyLevel,
        shortDescription: c.description,
        moduleCount: ws?.modules ?? 0,
        workingVersionStatus: w?.status ?? null,
        contentLessons: ws?.lessons ?? 0,
        lessonsWithContent: ws?.withContent ?? 0,
        title: c.title,
        status: c.status,
        updatedAt: c.updatedAt,
        enrolledCount: enrolledBy.get(c.id) ?? 0,
        lessonCount: shownId ? stats(shownId).lessons : 0,
        estimatedDurationHours: Number(c.estimatedDurationHours),
      };
    });
  }
  /**
   * One row per student and course. Deliberately no email, phone or other profile data: the name, when they
   * enrolled and how far they are on this tutor's course.
   */
  async students(tutorUserId: string) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId);
    const [enrolments, courses, versions] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({
        where: { courseId: { in: ids }, status: { in: ENROLLED_STATUSES } },
        select: { studentId: true, courseId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.course.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } }),
      this.prisma.courseVersion.findMany({
        where: { courseId: { in: ids }, status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      }),
    ]);
    const studentIds = [...new Set(enrolments.map((e) => e.studentId))];

    // Required lessons of each course's current published version.
    // One read for all the courses (it was one per course), grouped by version afterwards.
    const currentVersion = new Map(ids.flatMap((courseId) => { const v = versions.find((x) => x.courseId === courseId); return v ? [[courseId, v.id] as [string, string]] : []; }));
    const lessonRows = currentVersion.size === 0 ? [] : await this.prisma.courseLesson.findMany({
      where: { isMandatory: true, module: { courseVersionId: { in: [...currentVersion.values()] } } },
      select: { id: true, module: { select: { courseVersionId: true } } },
    });
    const lessonsOfVersion = new Map<string, string[]>();
    for (const l of lessonRows) {
      const version = l.module.courseVersionId;
      if (version) (lessonsOfVersion.get(version) ?? lessonsOfVersion.set(version, []).get(version)!).push(l.id);
    }
    const required = new Map<string, string[]>(ids.map((courseId) => [courseId, lessonsOfVersion.get(currentVersion.get(courseId) ?? '') ?? []]));
    const [profiles, progress] = await Promise.all([
      this.prisma.userProfile.findMany({ where: { userId: { in: studentIds } } }),
      this.prisma.studentLessonProgress.findMany({
        where: { studentId: { in: studentIds }, lessonId: { in: [...required.values()].flat() } },
        select: { studentId: true, lessonId: true, lessonStatus: true },
      }),
    ]);
    const nameOf = new Map(profiles.map((p) => [p.userId, [p.firstName, p.lastName].filter(Boolean).join(' ').trim()]));
    const titleOf = new Map(courses.map((c) => [c.id, c.title]));
    const byStudent = new Map<string, Map<string, string>>();
    for (const p of progress) {
      if (!byStudent.has(p.studentId)) byStudent.set(p.studentId, new Map());
      byStudent.get(p.studentId)!.set(p.lessonId, p.lessonStatus);
    }

    const seen = new Set<string>();
    return enrolments
      .filter((e) => !seen.has(`${e.studentId}:${e.courseId}`) && seen.add(`${e.studentId}:${e.courseId}`))
      .map((e) => {
        const lessons = required.get(e.courseId) ?? [];
        const states = lessons.map((id) => byStudent.get(e.studentId)?.get(id));
        const completed = states.filter((s) => s === 'COMPLETED').length;
        const started = states.some((s) => s !== undefined && s !== 'NOT_STARTED');
        return {
          studentId: e.studentId,
          name: nameOf.get(e.studentId) || null,
          courseId: e.courseId,
          courseTitle: titleOf.get(e.courseId) ?? '',
          enrolledAt: e.createdAt,
          completedLessons: completed,
          totalLessons: lessons.length,
          completionStatus:
            lessons.length > 0 && completed === lessons.length ? 'COMPLETED' : started ? 'IN_PROGRESS' : 'NOT_STARTED',
        };
      });
  }

  private async assertTutorOwnsCourse(tutorUserId: string, courseId: string) {
    const owned = await tutorCourseIds(this.prisma, tutorUserId, courseId);
    if (!owned.includes(courseId)) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
  }

  async studentCandidates(tutorUserId: string, query: TutorStudentCandidateQueryDto) {
    await this.assertTutorOwnsCourse(tutorUserId, query.courseId);

    const search = query.search?.trim();
    const and: Prisma.UserWhereInput[] = [
      { deletedAt: null, accountStatus: 'ACTIVE' },
      { userRoles: { some: { role: { code: 'STUDENT' } } } },
    ];
    if (search) {
      const contains = { contains: search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { email: contains },
          { studentProfile: { is: { studentCode: contains } } },
          { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } },
        ],
      });
    }

    const students = await this.prisma.user.findMany({
      where: { AND: and },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true } },
      },
    });

    const studentIds = students.map((s) => s.id);
    const existing = studentIds.length
      ? await this.prisma.studentCourseEnrolment.findMany({
          where: {
            courseId: query.courseId,
            studentId: { in: studentIds },
            status: { in: ['ACTIVE', 'IN_PROGRESS', 'ENROLLED', 'PENDING'] },
          },
          select: { studentId: true, status: true },
        })
      : [];
    const existingMap = new Map(existing.map((e) => [e.studentId, e.status]));

    return {
      items: students.map((s) => ({
        id: s.id,
        name:
          s.profile?.displayName ||
          [s.profile?.firstName, s.profile?.lastName].filter(Boolean).join(' ') ||
          null,
        studentCode: s.studentProfile?.studentCode ?? null,
        existingStatus: existingMap.get(s.id) ?? null,
        alreadyEnrolled: existingMap.has(s.id),
      })),
    };
  }

  async addStudentToCourse(tutorUserId: string, dto: TutorAddStudentDto) {
    await this.assertTutorOwnsCourse(tutorUserId, dto.courseId);

    const [course, student, existing] = await Promise.all([
      this.prisma.course.findUnique({
        where: { id: dto.courseId },
        select: { id: true, title: true, status: true },
      }),
      this.prisma.user.findFirst({
        where: {
          id: dto.studentId,
          deletedAt: null,
          accountStatus: 'ACTIVE',
          userRoles: { some: { role: { code: 'STUDENT' } } },
        },
        select: {
          id: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
          studentProfile: { select: { studentCode: true } },
        },
      }),
      this.prisma.studentCourseEnrolment.findFirst({
        where: {
          courseId: dto.courseId,
          studentId: dto.studentId,
          status: { in: ['ACTIVE', 'IN_PROGRESS', 'ENROLLED', 'PENDING'] },
        },
        select: { id: true, status: true },
      }),
    ]);

    if (!course) throw new NotFoundException('Course not found.');
    if (course.status !== 'PUBLISHED') {
      throw new BadRequestException('Students can only be added to published courses.');
    }
    if (!student) {
      throw new BadRequestException('Eligible active student account not found.');
    }
    if (existing) {
      throw new ConflictException('This student already has an active or pending enrolment on this course.');
    }

    const created = await this.prisma.studentCourseEnrolment.create({
      data: {
        studentId: dto.studentId,
        courseId: dto.courseId,
        enrolmentSource: 'TUTOR_ADDED',
        status: 'PENDING',
      },
    });

    await this.prisma.authorizationAuditLog.create({
      data: {
        actorUserId: tutorUserId,
        targetUserId: dto.studentId,
        action: 'TUTOR_STUDENT_ADDED',
        resourceType: 'STUDENT_COURSE_ENROLMENT',
        resourceId: created.id,
        newValue: { courseId: dto.courseId, status: 'PENDING', source: 'TUTOR_ADDED' },
      },
    });

    return {
      id: created.id,
      studentId: dto.studentId,
      studentName:
        student.profile?.displayName ||
        [student.profile?.firstName, student.profile?.lastName].filter(Boolean).join(' ') ||
        null,
      studentCode: student.studentProfile?.studentCode ?? null,
      courseId: course.id,
      courseTitle: course.title,
      status: created.status,
      source: created.enrolmentSource,
      createdAt: created.createdAt,
    };
  }

  async listVerifications(tutorUserId: string, query: TutorVerificationListQueryDto) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId, query.courseId);
    if (query.courseId && !ids.includes(query.courseId)) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
    if (!ids.length) {
      return { items: [], counts: { pending: 0, verified: 0, rejected: 0 } };
    }

    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId: { in: ids } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    if (!enrolments.length) {
      return { items: [], counts: { pending: 0, verified: 0, rejected: 0 } };
    }

    const studentIds = Array.from(new Set(enrolments.map((e) => e.studentId)));
    const courseIds = Array.from(new Set(enrolments.map((e) => e.courseId)));
    const enrolmentIds = enrolments.map((e) => e.id);

    const [users, courses, docs, logs] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: studentIds } },
        select: {
          id: true,
          accountStatus: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
          studentProfile: { select: { studentCode: true, academicStatus: true, onboardingStatus: true } },
        },
      }),
      this.prisma.course.findMany({
        where: { id: { in: courseIds } },
        select: { id: true, title: true },
      }),
      this.prisma.userDocument.findMany({
        where: { userId: { in: studentIds } },
        select: { id: true, userId: true, documentType: true, verificationStatus: true, uploadedAt: true },
      }),
      this.prisma.authorizationAuditLog.findMany({
        where: {
          resourceType: 'STUDENT_COURSE_ENROLMENT',
          resourceId: { in: enrolmentIds },
          action: { in: ['TUTOR_STUDENT_ADDED', 'TUTOR_STUDENT_VERIFICATION'] },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const actorIds = Array.from(new Set(logs.map((l) => l.actorUserId).filter((id): id is string => !!id)));
    const actors = actorIds.length
      ? await this.prisma.userProfile.findMany({
          where: { userId: { in: actorIds } },
          select: { userId: true, firstName: true, lastName: true, displayName: true },
        })
      : [];
    const actorMap = new Map(
      actors.map((a) => [a.userId, a.displayName || [a.firstName, a.lastName].filter(Boolean).join(' ') || 'Tutor']),
    );
    const userMap = new Map(users.map((u) => [u.id, u]));
    const courseMap = new Map(courses.map((c) => [c.id, c.title]));
    const docsByUser = new Map<string, typeof docs>();
    for (const d of docs) {
      const list = docsByUser.get(d.userId) ?? [];
      list.push(d);
      docsByUser.set(d.userId, list);
    }

    const mapped = enrolments.map((e) => {
      const user = userMap.get(e.studentId);
      const itemLogs = logs.filter((l) => l.resourceId === e.id);
      const latestDecision = itemLogs.find((l) => l.action === 'TUTOR_STUDENT_VERIFICATION');
      const decisionVal = (latestDecision?.newValue as { decision?: string; reason?: string } | null) ?? null;

      let verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'INFO_REQUESTED' = 'VERIFIED';
      if (decisionVal?.decision === 'APPROVE') verificationStatus = 'VERIFIED';
      else if (decisionVal?.decision === 'REJECT') verificationStatus = 'REJECTED';
      else if (decisionVal?.decision === 'REQUEST_INFO') verificationStatus = 'INFO_REQUESTED';
      else if (e.status === 'PENDING') verificationStatus = 'PENDING';
      else if (e.status === 'DROPPED') verificationStatus = 'REJECTED';

      const studentDocs = docsByUser.get(e.studentId) ?? [];

      return {
        id: e.id,
        studentId: e.studentId,
        studentName:
          user?.profile?.displayName ||
          [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ') ||
          null,
        studentCode: user?.studentProfile?.studentCode ?? null,
        accountStatus: user?.accountStatus ?? 'ACTIVE',
        academicStatus: user?.studentProfile?.academicStatus ?? 'ACTIVE',
        onboardingStatus: user?.studentProfile?.onboardingStatus ?? 'NOT_STARTED',
        courseId: e.courseId,
        courseTitle: courseMap.get(e.courseId) ?? '',
        enrolmentStatus: e.status,
        enrolmentSource: e.enrolmentSource,
        verificationStatus,
        rejectionReason: decisionVal?.decision === 'REJECT' || decisionVal?.decision === 'REQUEST_INFO'
          ? (decisionVal.reason ?? null)
          : null,
        submittedAt: e.createdAt,
        verifiedAt: decisionVal?.decision === 'APPROVE' ? latestDecision?.createdAt ?? null : null,
        verifiedByName: latestDecision?.actorUserId ? (actorMap.get(latestDecision.actorUserId) ?? null) : null,
        documentsCount: studentDocs.length,
        documents: studentDocs.map((d) => ({
          id: d.id,
          documentType: d.documentType,
          verificationStatus: d.verificationStatus,
          uploadedAt: d.uploadedAt,
        })),
        history: itemLogs.map((l) => {
          const val = (l.newValue as { decision?: string; reason?: string; status?: string } | null) ?? null;
          return {
            id: l.id,
            action: l.action,
            decision: val?.decision ?? val?.status ?? null,
            reason: val?.reason ?? null,
            actorName: l.actorUserId ? (actorMap.get(l.actorUserId) ?? null) : null,
            at: l.createdAt,
          };
        }),
      };
    });

    const counts = {
      pending: mapped.filter((m) => m.verificationStatus === 'PENDING' || m.verificationStatus === 'INFO_REQUESTED').length,
      verified: mapped.filter((m) => m.verificationStatus === 'VERIFIED').length,
      rejected: mapped.filter((m) => m.verificationStatus === 'REJECTED').length,
    };

    const items =
      !query.status || query.status === 'ALL'
        ? mapped
        : query.status === 'PENDING'
          ? mapped.filter((m) => m.verificationStatus === 'PENDING' || m.verificationStatus === 'INFO_REQUESTED')
          : mapped.filter((m) => m.verificationStatus === query.status);

    return { items, counts };
  }

  async verifyStudentEnrolment(tutorUserId: string, enrolmentId: string, dto: TutorVerifyStudentDto) {
    const enrolment = await this.prisma.studentCourseEnrolment.findUnique({
      where: { id: enrolmentId },
    });
    if (!enrolment) {
      throw new NotFoundException('Student enrolment record not found.');
    }

    await this.assertTutorOwnsCourse(tutorUserId, enrolment.courseId);

    if ((dto.decision === 'REJECT' || dto.decision === 'REQUEST_INFO') && !dto.reason?.trim()) {
      throw new BadRequestException('A reason is required when rejecting or requesting additional information.');
    }

    if (dto.decision === 'APPROVE' && enrolment.status === 'ACTIVE') {
      const alreadyApproved = await this.prisma.authorizationAuditLog.findFirst({
        where: {
          resourceType: 'STUDENT_COURSE_ENROLMENT',
          resourceId: enrolmentId,
          action: 'TUTOR_STUDENT_VERIFICATION',
        },
        orderBy: { createdAt: 'desc' },
      });
      if ((alreadyApproved?.newValue as { decision?: string } | null)?.decision === 'APPROVE') {
        throw new ConflictException('This student verification has already been approved.');
      }
    }
    if (dto.decision === 'REJECT' && enrolment.status === 'DROPPED') {
      throw new ConflictException('This student enrolment has already been rejected or withdrawn.');
    }

    const now = new Date();
    const nextEnrolmentStatus =
      dto.decision === 'APPROVE' ? 'ACTIVE' : dto.decision === 'REJECT' ? 'DROPPED' : 'PENDING';
    const nextVerificationStatus =
      dto.decision === 'APPROVE' ? 'VERIFIED' : dto.decision === 'REJECT' ? 'REJECTED' : 'INFO_REQUESTED';

    await this.prisma.$transaction(async (tx) => {
      await tx.studentCourseEnrolment.update({
        where: { id: enrolment.id },
        data: {
          status: nextEnrolmentStatus,
          ...(dto.decision === 'REJECT' ? { actualEndDate: now } : {}),
        },
      });

      await tx.authorizationAuditLog.create({
        data: {
          actorUserId: tutorUserId,
          targetUserId: enrolment.studentId,
          action: 'TUTOR_STUDENT_VERIFICATION',
          resourceType: 'STUDENT_COURSE_ENROLMENT',
          resourceId: enrolment.id,
          oldValue: { status: enrolment.status },
          newValue: {
            decision: dto.decision,
            verificationStatus: nextVerificationStatus,
            enrolmentStatus: nextEnrolmentStatus,
            reason: dto.reason?.trim() || null,
          },
        },
      });
    });

    return {
      id: enrolment.id,
      verificationStatus: nextVerificationStatus,
      enrolmentStatus: nextEnrolmentStatus,
      decision: dto.decision,
    };
  }
}
