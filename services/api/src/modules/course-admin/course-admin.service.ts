import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AcademicService } from '../academic/academic.service';
import { PENDING_IN_DATABASE } from '../learning-content/review-decision';
import { readinessIssues } from './course-readiness';
import {
  AdminCourseListQueryDto,
  CreateAdminCourseDto,
  CreateCatalogueLevelDto,
  CreateCatalogueSubjectDto,
  UpdateAdminCourseDto,
} from './dto/course-admin.dto';

const ENROLLED_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];

/** Who may be assigned to a course: an approved profile on an active account that still holds a teaching role. */
const eligibleTutor = (now = new Date()): Prisma.TutorProfileWhereInput => ({
  verificationStatus: 'APPROVED',
  user: {
    deletedAt: null,
    accountStatus: 'ACTIVE',
    userRoles: {
      some: { status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], role: { code: { in: ['TUTOR', 'TEACHER'] } } },
    },
  },
});

const tutorName = (t: { professionalDisplayName: string | null; user: { email: string | null } }) =>
  t.professionalDisplayName ?? t.user.email ?? 'Unnamed tutor';

const versionsInclude = {
  orderBy: { versionNumber: 'desc' },
  include: {
    modules: {
      orderBy: [{ sequenceNumber: 'asc' }, { sequenceOrder: 'asc' }],
      include: {
        lessons: {
          orderBy: { sequenceNumber: 'asc' },
          include: {
            contentBlocks: { orderBy: { sequenceNumber: 'asc' } },
            resourceLinks: {
              orderBy: { displayOrder: 'asc' },
              include: { resource: { select: { title: true, scanStatus: true, externalUrl: true } } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.Course$versionsArgs;

const detailInclude = {
  subject: true,
  educationLevel: true,
  prerequisites: true,
  versions: versionsInclude,
} satisfies Prisma.CourseInclude;

type CourseRow = Prisma.CourseGetPayload<{ include: typeof detailInclude }>;
type Tx = Prisma.TransactionClient;

/** The version an admin edits and publishes: the newest one that has not been archived. */
const workingVersion = (course: CourseRow) => course.versions.find((v) => v.status !== 'ARCHIVED') ?? null;

const issuesFor = (course: CourseRow) =>
  readinessIssues({
    title: course.title,
    description: course.description,
    subjectId: course.subjectId,
    educationLevelId: course.educationLevelId,
    modules: workingVersion(course)?.modules ?? [],
  });

const codeFrom = (name: string) =>
  `${name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'ITEM'}-${Date.now()
    .toString(36)
    .toUpperCase()}`;

@Injectable()
export class CourseAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
  ) {}

  // ---------------------------------------------------------------------------
  // Dashboard and reference data
  // ---------------------------------------------------------------------------

  async summary() {
    const withRole = (code: string) =>
      this.prisma.user.count({ where: { deletedAt: null, userRoles: { some: { role: { code } } } } });

    const [byStatus, students, tutors, pendingReview, recent, underReview, enrolments] = await Promise.all([
      this.prisma.course.groupBy({ by: ['status'], _count: { _all: true } }),
      withRole('STUDENT'),
      withRole('TUTOR'),
      this.prisma.contentPublicationReview.count({ where: { decision: PENDING_IN_DATABASE } }),
      this.prisma.course.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 6,
        select: { id: true, title: true, status: true, updatedAt: true },
      }),
      this.prisma.course.count({ where: { versions: { some: { status: 'IN_REVIEW' } } } }),
      this.prisma.studentCourseEnrolment.count({ where: { status: { in: ENROLLED_STATUSES } } }),
    ]);

    const count = (status: string) => byStatus.find((g) => g.status === status)?._count._all ?? 0;
    return {
      courses: {
        total: byStatus.reduce((sum, g) => sum + g._count._all, 0),
        published: count('PUBLISHED'),
        draft: count('DRAFT'),
        archived: count('ARCHIVED'),
        underReview,
      },
      enrolments,
      pendingReview,
      students,
      tutors,
      recent,
    };
  }

  async options() {
    const [subjects, levels, pathways, tutors] = await Promise.all([
      this.prisma.subject.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
      this.prisma.educationLevel.findMany({
        orderBy: [{ sequenceOrder: 'asc' }, { name: 'asc' }],
        include: { pathway: true },
      }),
      this.prisma.educationPathway.findMany({ where: { isActive: true }, orderBy: { pathwayName: 'asc' } }),
      this.assignedTutors(),
    ]);

    return {
      subjects: subjects.map((s) => ({ id: s.id, name: s.name, category: s.subjectCategory })),
      levels: levels.map((l) => ({
        id: l.id,
        name: l.name,
        pathwayId: l.pathwayId,
        pathwayName: l.pathway?.pathwayName ?? null,
      })),
      pathways: pathways.map((p) => ({ id: p.id, name: p.pathwayName })),
      tutors,
    };
  }

  /** Tutors who are linked to at least one course, for filtering the course list. */
  private async assignedTutors() {
    const links = await this.prisma.tutorSubjectExpertise.findMany({
      where: { courseId: { not: null } },
      distinct: ['tutorId'],
      include: { tutor: { include: { user: { select: { email: true } } } } },
    });
    return links.map((l) => ({ id: l.tutorId, name: tutorName(l.tutor) })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async assignableTutors() {
    const tutors = await this.prisma.tutorProfile.findMany({
      where: eligibleTutor(),
      take: 200,
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { email: true } }, subjectExpertise: true },
    });
    const ids = tutors.map((t) => t.id);
    const expertise = tutors.flatMap((t) => t.subjectExpertise);
    const unique = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v))];
    const [subjects, levels, courses, services, rules] = await Promise.all([
      this.prisma.subject.findMany({ where: { id: { in: unique(expertise.map((e) => e.subjectId)) } } }),
      this.prisma.educationLevel.findMany({ where: { id: { in: unique(expertise.map((e) => e.educationLevelId)) } } }),
      this.prisma.course.findMany({
        where: { id: { in: unique(expertise.map((e) => e.courseId)) } },
        select: { id: true, title: true, status: true },
      }),
      this.prisma.tutorService.findMany({
        where: { tutorId: { in: ids }, serviceStatus: 'ACTIVE', publicationStatus: 'APPROVED' },
        select: { tutorId: true, serviceTitle: true },
      }),
      this.prisma.tutorAvailabilityRule.findMany({
        where: { tutorId: { in: ids }, ruleStatus: 'ACTIVE' },
        include: { windows: true },
      }),
    ]);
    const subjectName = new Map(subjects.map((s) => [s.id, s.name]));
    const levelName = new Map(levels.map((l) => [l.id, l.name]));
    const courseById = new Map(courses.map((c) => [c.id, c]));

    return tutors
      .map((t) => ({
        id: t.id,
        name: tutorName(t),
        headline: t.headline,
        experienceYears: t.experienceYears,
        expertise: unique(
          t.subjectExpertise.map((e) =>
            [subjectName.get(e.subjectId), e.educationLevelId ? levelName.get(e.educationLevelId) : null].filter(Boolean).join(' · '),
          ),
        ),
        services: services.filter((s) => s.tutorId === t.id).map((s) => s.serviceTitle),
        courses: unique(t.subjectExpertise.map((e) => e.courseId)).flatMap((id) => courseById.get(id) ?? []),
        availability: rules
          .filter((r) => r.tutorId === t.id)
          .flatMap((r) =>
            r.windows.map((w) => ({ weekday: w.weekday, startTime: w.startTime, endTime: w.endTime, timezone: r.timezone })),
          )
          .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  createSubject(actorId: string, dto: CreateCatalogueSubjectDto) {
    return this.academic.createSubject(actorId, {
      code: codeFrom(dto.name),
      name: dto.name,
      subjectCategory: dto.category || undefined,
    });
  }

  createLevel(actorId: string, dto: CreateCatalogueLevelDto) {
    return this.academic.createLevel(actorId, {
      code: codeFrom(dto.name),
      name: dto.name,
      pathwayId: dto.pathwayId,
    });
  }

  // ---------------------------------------------------------------------------
  // Courses
  // ---------------------------------------------------------------------------

  async list(query: AdminCourseListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();
    const assigned = query.tutorId
      ? await this.prisma.tutorSubjectExpertise.findMany({
          where: { tutorId: query.tutorId, courseId: { not: null } },
          select: { courseId: true },
        })
      : null;
    const where: Prisma.CourseWhereInput = {
      ...(query.status === 'IN_REVIEW' ? { versions: { some: { status: 'IN_REVIEW' } } } : { status: query.status }),
      id: assigned ? { in: assigned.map((a) => a.courseId!) } : undefined,
      educationLevelId: query.educationLevelId,
      subjectId: query.subjectId,
      subject: query.category ? { subjectCategory: query.category } : undefined,
      OR: search
        ? [
            { title: { contains: search, mode: 'insensitive' } },
            { courseCode: { contains: search, mode: 'insensitive' } },
          ]
        : undefined,
    };

    const [rows, total] = await Promise.all([
      this.prisma.course.findMany({
        where,
        include: detailInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.course.count({ where }),
    ]);

    const ids = rows.map((r) => r.id);
    const [tutors, enrolled] = await Promise.all([this.tutorsFor(ids), this.enrolledCounts(ids)]);

    return {
      items: rows.map((row) => {
        const modules = workingVersion(row)?.modules ?? [];
        return {
          id: row.id,
          courseCode: row.courseCode,
          title: row.title,
          status: row.status,
          underReview: row.versions.some((v) => v.status === 'IN_REVIEW'),
          subjectName: row.subject?.name ?? null,
          category: row.subject?.subjectCategory ?? null,
          levelName: row.educationLevel?.name ?? null,
          difficultyLevel: row.difficultyLevel,
          estimatedDurationHours: Number(row.estimatedDurationHours),
          tutors: tutors.get(row.id) ?? [],
          enrolled: enrolled.get(row.id) ?? 0,
          moduleCount: modules.length,
          lessonCount: modules.reduce((sum, m) => sum + m.lessons.length, 0),
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
      }),
      total,
      page,
      limit,
    };
  }

  async detail(courseId: string) {
    const course = await this.load(courseId);
    const [tutors, enrolled] = await Promise.all([this.tutorsFor([courseId]), this.enrolledCounts([courseId])]);
    const version = workingVersion(course);

    return {
      id: course.id,
      courseCode: course.courseCode,
      title: course.title,
      description: course.description,
      status: course.status,
      subjectId: course.subjectId,
      subjectName: course.subject?.name ?? null,
      category: course.subject?.subjectCategory ?? null,
      educationLevelId: course.educationLevelId,
      levelName: course.educationLevel?.name ?? null,
      difficultyLevel: course.difficultyLevel,
      estimatedDurationHours: Number(course.estimatedDurationHours),
      languageCode: course.languageCode,
      createdAt: course.createdAt,
      updatedAt: course.updatedAt,
      tutors: tutors.get(courseId) ?? [],
      enrolled: enrolled.get(courseId) ?? 0,
      prerequisiteCourseIds: course.prerequisites.map((p) => p.prerequisiteCourseId),
      version: version && { id: version.id, number: version.versionNumber, status: version.status },
      modules: (version?.modules ?? []).map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        lessons: m.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          description: l.description,
          lessonType: l.lessonType,
          durationMinutes: l.durationMinutes,
          isPreview: l.isPreview,
          isMandatory: l.isMandatory,
          learningObjectives: l.learningObjectives,
          resources: l.resourceLinks.map((r) => ({
            resourceId: r.resourceId,
            title: r.resource.title,
            url: r.resource.externalUrl,
            scanStatus: r.resource.scanStatus,
          })),
          contentBlocks: l.contentBlocks.map((b) => ({
            blockType: b.blockType,
            title: b.title,
            contentPayload: b.contentPayload,
            sequenceNumber: b.sequenceNumber,
            isRequired: b.isRequired,
          })),
        })),
      })),
      issues: issuesFor(course),
    };
  }

  async create(actorId: string, dto: CreateAdminCourseDto) {
    await this.assertReferences(dto.subjectId, dto.educationLevelId);
    if (dto.courseCode && (await this.prisma.course.findUnique({ where: { courseCode: dto.courseCode } }))) {
      throw new ConflictException('That course code is already in use.');
    }

    const id = await this.prisma.$transaction(async (tx) => {
      const slugBase = dto.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 150);
      const course = await tx.course.create({
        data: {
          title: dto.title,
          courseCode: dto.courseCode ?? codeFrom('CRS'),
          slug: `${slugBase || 'course'}-${Date.now().toString(36)}`,
          subjectId: dto.subjectId,
          educationLevelId: dto.educationLevelId,
          description: dto.description || null,
          difficultyLevel: dto.difficultyLevel,
          estimatedDurationHours: dto.estimatedDurationHours,
          languageCode: dto.languageCode,
          status: 'DRAFT',
        },
      });
      if (dto.tutorId) await this.assignTutor(tx, actorId, course.id, dto.tutorId, dto.subjectId, dto.educationLevelId);
      if (dto.prerequisiteCourseIds) await this.setPrerequisites(tx, course.id, dto.prerequisiteCourseIds);
      await this.audit(tx, actorId, 'COURSE_CREATED', course.id, { title: course.title });
      return course.id;
    });

    return this.detail(id);
  }

  async update(actorId: string, courseId: string, dto: UpdateAdminCourseDto) {
    const course = await this.load(courseId);
    if (course.status !== 'DRAFT') {
      throw new ConflictException('Only draft courses can be edited. Unpublish or restore the course first.');
    }
    const { tutorId, prerequisiteCourseIds, ...fields } = dto;
    const subjectId = fields.subjectId ?? course.subjectId;
    const levelId = fields.educationLevelId ?? course.educationLevelId;
    await this.assertReferences(fields.subjectId, fields.educationLevelId);

    await this.prisma.$transaction(async (tx) => {
      await tx.course.update({ where: { id: courseId }, data: fields });
      if (tutorId !== undefined) await this.assignTutor(tx, actorId, courseId, tutorId, subjectId, levelId);
      if (prerequisiteCourseIds) await this.setPrerequisites(tx, courseId, prerequisiteCourseIds);
      await this.audit(tx, actorId, 'COURSE_UPDATED', courseId, { changed: Object.keys(dto) });
    });

    return this.detail(courseId);
  }

  /** Who is, or was, enrolled in one course. */
  async enrolments(courseId: string, query: { page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    if (!(await this.prisma.course.findUnique({ where: { id: courseId }, select: { id: true } }))) {
      throw new NotFoundException('Course not found.');
    }
    const [rows, total] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({
        where: { courseId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.studentCourseEnrolment.count({ where: { courseId } }),
    ]);
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.studentId) } },
      select: { id: true, email: true, profile: { select: { displayName: true, firstName: true, lastName: true } } },
    });
    const byId = new Map(users.map((u) => [u.id, u]));

    return {
      items: rows.map((r) => {
        const user = byId.get(r.studentId);
        const p = user?.profile;
        return {
          id: r.id,
          studentName: p?.displayName || [p?.firstName, p?.lastName].filter(Boolean).join(' ') || null,
          studentEmail: user?.email ?? null,
          status: r.status,
          source: r.enrolmentSource,
          enrolledAt: r.createdAt,
          endedAt: r.actualEndDate,
        };
      }),
      total,
      page,
      limit,
    };
  }

  // ---------------------------------------------------------------------------
  // Publication
  // ---------------------------------------------------------------------------

  async publish(actorId: string, courseId: string) {
    const course = await this.load(courseId);
    if (course.status === 'ARCHIVED') {
      throw new ConflictException('Restore the course to draft before publishing it.');
    }
    const version = workingVersion(course);
    if (course.status === 'PUBLISHED' && version?.status === 'PUBLISHED') {
      throw new ConflictException('This course is already published.');
    }
    // A tutor's submission is approved first (a different admin from the submitter); publishing never approves it.
    if (version?.status === 'IN_REVIEW') {
      throw new ConflictException('This course is waiting for review. Approve it (or request changes) before publishing.');
    }
    const issues = issuesFor(course);
    if (issues.length > 0 || !version) {
      throw new BadRequestException(`This course is not ready to publish. ${issues.join(' ')}`);
    }

    await this.prisma.$transaction(async (tx) => {
      if (version.status !== 'PUBLISHED') {
        await tx.courseVersion.update({
          where: { id: version.id },
          data: { status: 'PUBLISHED', publishedAt: new Date() },
        });
      }
      await tx.course.update({ where: { id: courseId }, data: { status: 'PUBLISHED' } });
      // Publishing answers any request to review this version.
      await tx.contentPublicationReview.updateMany({
        where: { contentId: version.id, decision: PENDING_IN_DATABASE },
        data: { decision: 'APPROVED', reviewedBy: actorId, reviewedAt: new Date() },
      });
      await this.audit(tx, actorId, 'COURSE_PUBLISHED', courseId, {
        previousStatus: course.status,
        versionId: version.id,
        versionNumber: version.versionNumber,
      });
    });

    return this.detail(courseId);
  }

  /** Takes a published course off the public site, or restores an archived one, as a draft. */
  async unpublish(actorId: string, courseId: string) {
    const course = await this.load(courseId);
    if (course.status === 'DRAFT') throw new ConflictException('This course is already a draft.');
    return this.setStatus(
      actorId,
      courseId,
      course.status,
      'DRAFT',
      course.status === 'ARCHIVED' ? 'COURSE_RESTORED' : 'COURSE_UNPUBLISHED',
    );
  }

  async archive(actorId: string, courseId: string) {
    const course = await this.load(courseId);
    if (course.status === 'ARCHIVED') throw new ConflictException('This course is already archived.');
    return this.setStatus(actorId, courseId, course.status, 'ARCHIVED', 'COURSE_ARCHIVED');
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async setStatus(actorId: string, courseId: string, previous: string, status: string, action: string) {
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.course.updateMany({ where: { id: courseId, status: previous }, data: { status } });
      if (updated.count === 0) {
        throw new ConflictException('Course status changed concurrently. Refresh and try again.');
      }
      await this.audit(tx, actorId, action, courseId, { previousStatus: previous });
    });
    return this.detail(courseId);
  }

  async activity(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, versions: { select: { id: true } } },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const entityIds = [course.id, ...course.versions.map((v) => v.id)];
    const logs = await this.prisma.contentAuditLog.findMany({
      where: { entityId: { in: entityIds } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        actionType: true,
        entityType: true,
        actorUserId: true,
        createdAt: true,
      },
    });
    return { items: logs };
  }

  private async load(courseId: string): Promise<CourseRow> {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, include: detailInclude });
    if (!course) throw new NotFoundException('Course not found.');
    return course;
  }

  private async assertReferences(subjectId?: string, levelId?: string) {
    if (subjectId && !(await this.prisma.subject.findUnique({ where: { id: subjectId } }))) {
      throw new BadRequestException('The chosen subject does not exist.');
    }
    if (levelId && !(await this.prisma.educationLevel.findUnique({ where: { id: levelId } }))) {
      throw new BadRequestException('The chosen education level does not exist.');
    }
  }

  /**
   * A course-linked expertise row is the assignment itself (tutors cannot create one), so replacing it removes the
   * earlier tutor's access. Who taught before is kept in the audit log.
   */
  private async assignTutor(
    tx: Tx,
    actorId: string,
    courseId: string,
    tutorId: string | null,
    subjectId: string | null,
    levelId: string | null,
  ) {
    const before = [
      ...new Set((await tx.tutorSubjectExpertise.findMany({ where: { courseId }, select: { tutorId: true } })).map((r) => r.tutorId)),
    ];
    const keeps = !!tutorId && before.includes(tutorId);
    if (tutorId && !keeps && !(await tx.tutorProfile.findFirst({ where: { id: tutorId, ...eligibleTutor() } }))) {
      throw new BadRequestException('Only an approved tutor with an active account can be assigned.');
    }
    await tx.tutorSubjectExpertise.deleteMany({
      where: { courseId, ...(tutorId ? { tutorId: { not: tutorId } } : {}) },
    });
    const after = tutorId ? [tutorId] : [];
    if (before.join() !== after.join()) {
      await this.audit(tx, actorId, 'COURSE_TUTOR_CHANGED', courseId, { previousTutorIds: before, tutorIds: after });
    }
    if (!tutorId || keeps) return;

    const level = levelId ? await tx.educationLevel.findUnique({ where: { id: levelId } }) : null;
    if (!subjectId || !level?.pathwayId) {
      throw new BadRequestException('Assigning a tutor needs a subject and an education level within a pathway.');
    }
    await tx.tutorSubjectExpertise.create({
      data: { tutorId, courseId, subjectId, educationLevelId: level.id, educationPathwayId: level.pathwayId },
    });
  }

  private async setPrerequisites(tx: Tx, courseId: string, ids: string[]) {
    if (ids.includes(courseId)) throw new BadRequestException('A course cannot be its own prerequisite.');
    if ((await tx.course.count({ where: { id: { in: ids } } })) !== ids.length) {
      throw new BadRequestException('A chosen prerequisite course does not exist.');
    }

    // A cycle would make every course in it impossible to enrol in.
    const all = await tx.coursePrerequisite.findMany();
    const seen = new Set<string>();
    const queue = [...ids];
    while (queue.length > 0) {
      const next = queue.pop()!;
      if (next === courseId) throw new BadRequestException('These prerequisites would form a loop.');
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(...all.filter((p) => p.courseId === next).map((p) => p.prerequisiteCourseId));
    }

    await tx.coursePrerequisite.deleteMany({ where: { courseId } });
    if (ids.length > 0) {
      await tx.coursePrerequisite.createMany({
        data: ids.map((prerequisiteCourseId) => ({ courseId, prerequisiteCourseId })),
      });
    }
  }

  private async tutorsFor(courseIds: string[]) {
    const rows = await this.prisma.tutorSubjectExpertise.findMany({
      where: { courseId: { in: courseIds } },
      include: { tutor: { include: { user: { select: { email: true } } } } },
    });
    const result = new Map<string, { id: string; name: string }[]>();
    for (const row of rows) {
      const list = result.get(row.courseId!) ?? [];
      if (!list.some((t) => t.id === row.tutorId)) {
        list.push({
          id: row.tutorId,
          name: row.tutor.professionalDisplayName ?? row.tutor.user.email ?? 'Unnamed tutor',
        });
      }
      result.set(row.courseId!, list);
    }
    return result;
  }

  private async enrolledCounts(courseIds: string[]) {
    const groups = await this.prisma.studentCourseEnrolment.groupBy({
      by: ['courseId'],
      where: { courseId: { in: courseIds }, status: { in: ENROLLED_STATUSES } },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.courseId, g._count._all]));
  }

  private audit(tx: Tx, actorUserId: string, actionType: string, courseId: string, details: Prisma.InputJsonObject) {
    return tx.contentAuditLog.create({
      data: { actorUserId, actionType, entityType: 'COURSE', entityId: courseId, details },
    });
  }
}
