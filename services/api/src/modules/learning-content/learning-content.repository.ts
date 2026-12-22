import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { fromStoredDecision, toStoredDecision } from './review-decision';
import {
  ContentAccessRuleRecord,
  ContentAuditLogRecord,
  ContentBlockType,
  ContentPublicationReviewRecord,
  ContentStatus,
  CourseAccessType,
  CourseCatalogueFilter,
  CourseCatalogueItem,
  CourseLessonRecord,
  CourseModuleRecord,
  CourseVersionRecord,
  LearningContentRepository,
  LearningResourceRecord,
  LessonContentBlockRecord,
  LessonResourceLinkRecord,
  LessonType,
  ResourceAccessLevel,
  ResourceGrants,
  ResourceType,
  ReviewContentType,
  ReviewDecision,
  ScanStatus,
} from './interfaces/learning-content.interfaces';
import { tutorCourseIds } from './tutor-course-access';

const CATALOGUE_INCLUDE = {
  subject: true,
  educationLevel: true,
  prerequisites: {
    where: { requirementType: 'REQUIRED' },
    include: { prerequisiteCourse: { select: { id: true, title: true, status: true } } },
  },
  versions: {
    orderBy: { versionNumber: 'desc' },
    include: {
      modules: {
        include: {
          // Only what the counts need: a lesson with no author would otherwise fail the whole request.
          lessons: { select: { isPreview: true } },
        },
      },
    },
  },
} satisfies Prisma.CourseInclude;

interface CatalogueRow {
  id: string; course_code: string | null; slug: string; title: string; description: string | null; difficulty_level: string;
  language_code: string; estimated_hours: number | null; status: string; subject_id: string | null; education_level_id: string | null;
  subject_name: string | null; level_name: string | null; pathway_id: string | null;
  published_version_id: string | null; published_version_number: number | null;
  module_count: number; lesson_count: number; preview_lesson_count: number;
  prerequisites: { id: string; title: string | null }[];
}

@Injectable()
export class PrismaLearningContentRepository implements LearningContentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listCatalogueCourses(
    filter: CourseCatalogueFilter,
  ): Promise<{ items: CourseCatalogueItem[]; total: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const where: Record<string, unknown> = {};

    if (!filter.includeUnpublished) {
      // The status filter is for administrators only; everyone else sees published courses.
      where.status = 'PUBLISHED';
    } else if (filter.status) {
      where.status = filter.status;
    }

    if (filter.subjectId) where.subjectId = filter.subjectId;
    if (filter.educationLevelId) where.educationLevelId = filter.educationLevelId;
    if (filter.languageCode) where.languageCode = filter.languageCode;
    if (filter.difficultyLevel) where.difficultyLevel = filter.difficultyLevel;
    if (filter.tutorId) {
      // Only links a visitor can already see on the tutor's public record.
      const links = await this.prisma.tutorSubjectExpertise.findMany({
        where: {
          tutorId: filter.tutorId,
          courseId: { not: null },
          tutor: { verificationStatus: 'APPROVED', publicSettings: { publicationStatus: 'PUBLISHED' } },
        },
        select: { courseId: true },
      });
      where.id = { in: links.map((l) => l.courseId) };
    }
    if (filter.search) {
      where.OR = [
        { title: { contains: filter.search, mode: 'insensitive' } },
        { courseCode: { contains: filter.search, mode: 'insensitive' } },
        { description: { contains: filter.search, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.course.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy:
          filter.sort === 'title' ? [{ title: 'asc' }, { id: 'asc' }]
          : filter.sort === 'shortest' ? [{ estimatedDurationHours: 'asc' }, { title: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'asc' }],
        include: {
          subject: true,
          educationLevel: true,
          versions: {
            orderBy: { versionNumber: 'desc' },
            include: {
              modules: {
                include: {
                  // Only what the counts need: a lesson with no author would otherwise fail the whole request.
                  lessons: { select: { isPreview: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.course.count({ where }),
    ]);

    const items: CourseCatalogueItem[] = rows.map((row) => {
      const publishedVersion = row.versions.find((v) => v.status === 'PUBLISHED') ?? null;
      const activeVersion = publishedVersion ?? row.versions[0] ?? null;
      const modules = activeVersion?.modules ?? [];
      const lessons = modules.flatMap((m) => m.lessons);
      return {
        id: row.id,
        courseCode: row.courseCode ?? row.slug,
        courseName: row.title,
        shortDescription: row.description,
        difficultyLevel: row.difficultyLevel,
        languageCode: row.languageCode,
        estimatedHours: Number(row.estimatedDurationHours ?? 0),
        status: row.status,
        institutionId: null,
        subjectId: row.subjectId ?? '',
        subjectName: row.subject?.name ?? null,
        pathwayId: row.educationLevel?.pathwayId ?? null,
        pathwayName: null,
        curriculumId: null,
        curriculumName: null,
        educationLevelId: row.educationLevelId,
        educationLevelName: row.educationLevel?.name ?? null,
        countryId: null,
        countryName: null,
        publishedVersionId: publishedVersion?.id ?? null,
        publishedVersionNumber: publishedVersion?.versionNumber ?? null,
        moduleCount: modules.length,
        lessonCount: lessons.length,
        previewLessonCount: lessons.filter((l) => l.isPreview).length,
      };
    });

    return { items, total };
  }

  async listPublishedLanguages(): Promise<string[]> {
    const rows = await this.prisma.course.findMany({
      where: { status: 'PUBLISHED' },
      distinct: ['languageCode'],
      select: { languageCode: true },
      orderBy: { languageCode: 'asc' },
    });
    return rows.map((r) => r.languageCode);
  }

  /**
   * One course as the catalogue shows it, in one statement. The same answer as `getCourseCatalogueItems([id])`, which
   * reads the course, its subject, level, prerequisites, versions, modules and lessons with a query for each
   * (seven round trips, on every course page); a database test holds the two together.
   */
  async getCourseCatalogueItem(courseId: string): Promise<CourseCatalogueItem | null> {
    const [row] = await this.prisma.$queryRaw<CatalogueRow[]>(Prisma.sql`
      with active as (
        select id, version_number, status from course_versions where course_id = ${courseId}::uuid
         order by (status = 'PUBLISHED') desc, version_number desc limit 1
      ), published as (
        select id, version_number from course_versions where course_id = ${courseId}::uuid and status = 'PUBLISHED'
         order by version_number desc limit 1
      )
      select c.id, c.course_code, c.slug, c.title, c.description, c.difficulty_level, c.language_code,
             c.estimated_duration_hours::float8 as estimated_hours, c.status, c.subject_id, c.education_level_id,
             s.name as subject_name, el.name as level_name, el.pathway_id,
             (select id from published) as published_version_id,
             (select version_number from published) as published_version_number,
             (select count(*) from course_modules m where m.course_version_id = (select id from active))::int as module_count,
             (select count(*) from course_lessons l join course_modules m on m.id = l.module_id
               where m.course_version_id = (select id from active))::int as lesson_count,
             (select count(*) from course_lessons l join course_modules m on m.id = l.module_id
               where m.course_version_id = (select id from active) and l.is_preview)::int as preview_lesson_count,
             coalesce((select json_agg(json_build_object('id', p.id, 'title', case when p.status = 'PUBLISHED' then p.title end))
                         from course_prerequisites cp join courses p on p.id = cp.prerequisite_course_id
                        where cp.course_id = c.id and cp.requirement_type = 'REQUIRED'), '[]'::json) as prerequisites
        from courses c
        left join subjects s on s.id = c.subject_id
        left join education_levels el on el.id = c.education_level_id
       where c.id = ${courseId}::uuid`);
    if (!row) return null;
    return {
      id: row.id,
      courseCode: row.course_code ?? row.slug,
      courseName: row.title,
      shortDescription: row.description,
      difficultyLevel: row.difficulty_level,
      languageCode: row.language_code,
      estimatedHours: Number(row.estimated_hours ?? 0),
      status: row.status,
      institutionId: null,
      subjectId: row.subject_id ?? '',
      subjectName: row.subject_name ?? null,
      pathwayId: row.pathway_id ?? null,
      pathwayName: null,
      curriculumId: null,
      curriculumName: null,
      educationLevelId: row.education_level_id,
      educationLevelName: row.level_name ?? null,
      countryId: null,
      countryName: null,
      publishedVersionId: row.published_version_id ?? null,
      publishedVersionNumber: row.published_version_number ?? null,
      moduleCount: row.module_count,
      lessonCount: row.lesson_count,
      previewLessonCount: row.preview_lesson_count,
      prerequisites: row.prerequisites,
    } as CourseCatalogueItem;
  }

  async getCourseCatalogueItems(courseIds: string[]): Promise<CourseCatalogueItem[]> {
    if (courseIds.length === 0) return [];
    const rows = await this.prisma.course.findMany({ where: { id: { in: courseIds } }, include: CATALOGUE_INCLUDE });
    const byId = new Map(rows.map((r) => [r.id, r]));
    // The caller's order, as when each course was asked for in turn.
    return courseIds.flatMap((id) => { const r = byId.get(id); return r ? [this.mapCatalogueItem(r)] : []; });
  }

  async countRequiredLessonsByVersion(versionIds: string[]): Promise<Map<string, number>> {
    if (versionIds.length === 0) return new Map();
    const modules = await this.prisma.courseModule.findMany({ where: { courseVersionId: { in: versionIds } }, select: { id: true, courseVersionId: true } });
    const versionOf = new Map(modules.map((m) => [m.id, m.courseVersionId]));
    const counts = await this.prisma.courseLesson.groupBy({ by: ['moduleId'], where: { moduleId: { in: [...versionOf.keys()] }, isMandatory: true }, _count: { _all: true } });
    const result = new Map<string, number>(versionIds.map((id) => [id, 0]));
    for (const c of counts) { const v = versionOf.get(c.moduleId); if (v) result.set(v, (result.get(v) ?? 0) + c._count._all); }
    return result;
  }

  private mapCatalogueItem(row: Prisma.CourseGetPayload<{ include: typeof CATALOGUE_INCLUDE }>): CourseCatalogueItem {
    const publishedVersion = row.versions.find((v) => v.status === 'PUBLISHED') ?? null;
    const activeVersion = publishedVersion ?? row.versions[0] ?? null;
    const modules = activeVersion?.modules ?? [];
    const lessons = modules.flatMap((m) => m.lessons);

    return {
      id: row.id,
      courseCode: row.courseCode ?? row.slug,
      courseName: row.title,
      shortDescription: row.description,
      difficultyLevel: row.difficultyLevel,
      languageCode: row.languageCode,
      estimatedHours: Number(row.estimatedDurationHours ?? 0),
      status: row.status,
      institutionId: null,
      subjectId: row.subjectId ?? '',
      subjectName: row.subject?.name ?? null,
      pathwayId: row.educationLevel?.pathwayId ?? null,
      pathwayName: null,
      curriculumId: null,
      curriculumName: null,
      educationLevelId: row.educationLevelId,
      educationLevelName: row.educationLevel?.name ?? null,
      countryId: null,
      countryName: null,
      publishedVersionId: publishedVersion?.id ?? null,
      publishedVersionNumber: publishedVersion?.versionNumber ?? null,
      moduleCount: modules.length,
      lessonCount: lessons.length,
      previewLessonCount: lessons.filter((l) => l.isPreview).length,
      prerequisites: row.prerequisites.map(({ prerequisiteCourse: p }) => ({ id: p.id, title: p.status === 'PUBLISHED' ? p.title : null })),
    };
  }

  async isUserEnrolledInCourse(userId: string, courseId: string): Promise<boolean> {
    const count = await this.prisma.studentCourseEnrolment.count({
      where: {
        studentId: userId,
        courseId,
        status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] },
      },
    });
    return count > 0;
  }

  async listEnrolledUserIds(userIds: string[], courseId: string): Promise<string[]> {
    if (!userIds.length) return [];
    const rows = await this.prisma.studentCourseEnrolment.findMany({
      where: {
        studentId: { in: userIds },
        courseId,
        status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] },
      },
      select: { studentId: true },
    });
    return [...new Set(rows.map((r) => r.studentId))];
  }

  async isTutorAssignedToCourse(userId: string, courseId: string): Promise<boolean> {
    return (await tutorCourseIds(this.prisma, userId, courseId)).length > 0;
  }

  async listTutorCourseIds(userId: string): Promise<string[]> {
    return tutorCourseIds(this.prisma, userId);
  }

  async getUserInstitutionIds(userId: string): Promise<string[]> {
    const studentProfile = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { institutionId: true },
    });
    return studentProfile?.institutionId ? [studentProfile.institutionId] : [];
  }

  async listCourseVersions(courseId: string): Promise<CourseVersionRecord[]> {
    const rows = await this.prisma.courseVersion.findMany({
      where: { courseId },
      orderBy: { versionNumber: 'desc' },
    });
    return rows.map((r) => this.mapVersion(r));
  }

  async getCourseVersionById(versionId: string): Promise<CourseVersionRecord | null> {
    const row = await this.prisma.courseVersion.findUnique({ where: { id: versionId } });
    return row ? this.mapVersion(row) : null;
  }

  async createCourseVersion(input: {
    courseId: string;
    versionNumber: number;
    changeSummary?: string;
    status: ContentStatus;
    createdBy: string;
  }): Promise<CourseVersionRecord> {
    const row = await this.prisma.courseVersion.create({
      data: {
        courseId: input.courseId,
        versionNumber: input.versionNumber,
        changeSummary: input.changeSummary ?? null,
        status: input.status,
        createdBy: input.createdBy,
      },
    });
    return this.mapVersion(row);
  }

  async updateCourseVersionStatus(
    versionId: string,
    status: ContentStatus,
    publishedAt?: Date | null,
  ): Promise<CourseVersionRecord> {
    const row = await this.prisma.courseVersion.update({
      where: { id: versionId },
      data: {
        status,
        publishedAt: publishedAt === undefined ? undefined : publishedAt,
      },
    });
    return this.mapVersion(row);
  }

  async createModule(input: {
    courseId: string;
    courseVersionId: string;
    title: string;
    description?: string | null;
    academicUnitId?: string | null;
    sequenceNumber: number;
    estimatedDurationMinutes: number;
    status: ContentStatus;
    createdBy: string;
  }): Promise<CourseModuleRecord> {
    const row = await this.prisma.courseModule.create({
      data: {
        courseId: input.courseId,
        courseVersionId: input.courseVersionId,
        title: input.title,
        description: input.description ?? null,
        academicUnitId: input.academicUnitId ?? null,
        sequenceOrder: input.sequenceNumber,
        sequenceNumber: input.sequenceNumber,
        estimatedDurationMinutes: input.estimatedDurationMinutes,
        status: input.status,
        createdBy: input.createdBy,
      },
    });
    return this.mapModule(row);
  }

  async listModulesByVersion(versionId: string): Promise<CourseModuleRecord[]> {
    const rows = await this.prisma.courseModule.findMany({
      where: { courseVersionId: versionId },
      orderBy: [{ sequenceNumber: 'asc' }, { sequenceOrder: 'asc' }],
    });
    return rows.map((r) => this.mapModule(r));
  }

  async getModuleById(moduleId: string): Promise<CourseModuleRecord | null> {
    const row = await this.prisma.courseModule.findUnique({ where: { id: moduleId } });
    return row ? this.mapModule(row) : null;
  }

  async updateModule(
    moduleId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      academicUnitId: string | null;
      sequenceNumber: number;
      estimatedDurationMinutes: number;
      status: ContentStatus;
    }>,
  ): Promise<CourseModuleRecord> {
    const row = await this.prisma.courseModule.update({
      where: { id: moduleId },
      data: {
        title: patch.title,
        description: patch.description,
        academicUnitId: patch.academicUnitId,
        sequenceNumber: patch.sequenceNumber,
        sequenceOrder: patch.sequenceNumber,
        estimatedDurationMinutes: patch.estimatedDurationMinutes,
        status: patch.status,
      },
    });
    return this.mapModule(row);
  }

  async deleteModule(moduleId: string): Promise<void> {
    await this.prisma.courseModule.delete({ where: { id: moduleId } });
  }

  async createLesson(input: {
    moduleId: string;
    title: string;
    description?: string | null;
    lessonType: LessonType;
    sequenceNumber: number;
    durationMinutes: number;
    isPreview: boolean;
    isMandatory: boolean;
    learningObjectives: string[];
    status: ContentStatus;
    createdBy: string;
  }): Promise<CourseLessonRecord> {
    const row = await this.prisma.courseLesson.create({
      data: {
        moduleId: input.moduleId,
        title: input.title,
        description: input.description ?? null,
        lessonType: input.lessonType,
        sequenceNumber: input.sequenceNumber,
        durationMinutes: input.durationMinutes,
        isPreview: input.isPreview,
        isMandatory: input.isMandatory,
        learningObjectives: input.learningObjectives,
        status: input.status,
        createdBy: input.createdBy,
      },
    });
    return this.mapLesson(row);
  }

  async listLessonsByModule(moduleId: string): Promise<CourseLessonRecord[]> {
    const rows = await this.prisma.courseLesson.findMany({
      where: { moduleId },
      orderBy: { sequenceNumber: 'asc' },
    });
    return rows.map((r) => this.mapLesson(r));
  }

  async listLessonsByModules(moduleIds: string[]): Promise<Map<string, CourseLessonRecord[]>> {
    const out = new Map<string, CourseLessonRecord[]>(moduleIds.map((id) => [id, []]));
    if (!moduleIds.length) return out;
    const rows = await this.prisma.courseLesson.findMany({
      where: { moduleId: { in: moduleIds } },
      orderBy: { sequenceNumber: 'asc' },
    });
    for (const r of rows) out.get(r.moduleId)?.push(this.mapLesson(r));
    return out;
  }

  async getLessonById(lessonId: string): Promise<CourseLessonRecord | null> {
    const row = await this.prisma.courseLesson.findUnique({ where: { id: lessonId } });
    return row ? this.mapLesson(row) : null;
  }

  async updateLesson(
    lessonId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      lessonType: LessonType;
      sequenceNumber: number;
      durationMinutes: number;
      isPreview: boolean;
      isMandatory: boolean;
      learningObjectives: string[];
      status: ContentStatus;
    }>,
  ): Promise<CourseLessonRecord> {
    const row = await this.prisma.courseLesson.update({
      where: { id: lessonId },
      data: patch,
    });
    return this.mapLesson(row);
  }

  async deleteLesson(lessonId: string): Promise<void> {
    await this.prisma.courseLesson.delete({ where: { id: lessonId } });
  }

  async replaceLessonContentBlocks(
    lessonId: string,
    blocks: Array<{
      blockType: ContentBlockType;
      title?: string | null;
      contentPayload: Record<string, unknown>;
      sequenceNumber: number;
      isRequired: boolean;
    }>,
  ): Promise<LessonContentBlockRecord[]> {
    // One transaction: if any new block is refused, the lesson keeps the content it had.
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.lessonContentBlock.deleteMany({ where: { lessonId } });
      const rows = [];
      for (const block of blocks) {
        rows.push(
          await tx.lessonContentBlock.create({
            data: {
              lessonId,
              blockType: block.blockType,
              title: block.title ?? null,
              contentPayload: block.contentPayload as object,
              sequenceNumber: block.sequenceNumber,
              isRequired: block.isRequired,
            },
          }),
        );
      }
      return rows;
    });
    return created.map((b) => this.mapBlock(b));
  }

  async listContentBlocksByLesson(lessonId: string): Promise<LessonContentBlockRecord[]> {
    const rows = await this.prisma.lessonContentBlock.findMany({
      where: { lessonId },
      orderBy: { sequenceNumber: 'asc' },
    });
    return rows.map((b) => this.mapBlock(b));
  }

  async listContentBlocksByLessons(lessonIds: string[]): Promise<Map<string, LessonContentBlockRecord[]>> {
    const out = new Map<string, LessonContentBlockRecord[]>(lessonIds.map((id) => [id, []]));
    if (!lessonIds.length) return out;
    const rows = await this.prisma.lessonContentBlock.findMany({
      where: { lessonId: { in: lessonIds } },
      orderBy: { sequenceNumber: 'asc' },
    });
    for (const b of rows) out.get(b.lessonId)?.push(this.mapBlock(b));
    return out;
  }

  async createLearningResource(input: {
    resourceType: ResourceType;
    title: string;
    description?: string | null;
    storageKey?: string | null;
    externalUrl?: string | null;
    mimeType?: string | null;
    fileSizeBytes?: number | null;
    checksumSha256?: string | null;
    durationSeconds?: number | null;
    scanStatus: ScanStatus;
    accessLevel: ResourceAccessLevel;
    institutionId?: string | null;
    ownerUserId: string;
    status: string;
  }): Promise<LearningResourceRecord> {
    const row = await this.prisma.learningResource.create({
      data: {
        resourceType: input.resourceType,
        title: input.title,
        description: input.description ?? null,
        storageKey: input.storageKey ?? null,
        externalUrl: input.externalUrl ?? null,
        mimeType: input.mimeType ?? null,
        fileSizeBytes: input.fileSizeBytes ?? null,
        checksumSha256: input.checksumSha256 ?? null,
        durationSeconds: input.durationSeconds ?? null,
        scanStatus: input.scanStatus,
        accessLevel: input.accessLevel,
        institutionId: input.institutionId ?? null,
        ownerUserId: input.ownerUserId,
        status: input.status,
      },
    });
    return this.mapResource(row);
  }

  async listLearningResources(filter: {
    ownerUserId?: string;
    resourceType?: string;
    scanStatus?: string;
    institutionId?: string;
    search?: string;
  }): Promise<LearningResourceRecord[]> {
    const where: Record<string, unknown> = { status: { not: 'DELETED' } };
    if (filter.ownerUserId) where.ownerUserId = filter.ownerUserId;
    if (filter.resourceType) where.resourceType = filter.resourceType;
    if (filter.scanStatus) where.scanStatus = filter.scanStatus;
    if (filter.institutionId) where.institutionId = filter.institutionId;
    if (filter.search) {
      where.title = { contains: filter.search, mode: 'insensitive' };
    }
    const rows = await this.prisma.learningResource.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapResource(r));
  }

  async getResourceGrants(resourceId: string, ownerUserId: string, userId: string): Promise<ResourceGrants> {
    const enrolled = { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] };
    const [submissions, links, handouts] = await Promise.all([
      this.prisma.assignmentSubmissionFile.findMany({
        // Only work that has been handed in is shared with the tutor; a draft stays private to the student.
        where: { resourceId, submission: { studentId: ownerUserId, submissionStatus: { not: 'IN_PROGRESS' } } },
        select: { submission: { select: { assignment: { select: { courseId: true } } } } },
      }),
      this.prisma.lessonResourceLink.findMany({
        where: { resourceId },
        select: {
          lesson: { select: { module: { select: { courseId: true, courseVersion: { select: { status: true } } } } } },
        },
      }),
      this.prisma.assignmentResource.findMany({
        where: { resourceId },
        select: { assignment: { select: { courseId: true, status: true, targets: true } } },
      }),
    ]);

    const modules = links.map((l) => l.lesson.module);
    const published = handouts.map((h) => h.assignment).filter((a) => a.status === 'PUBLISHED');
    let handoutTargetsUser = false;
    if (published.length > 0) {
      const [groups, classes, courses] = await Promise.all([
        this.prisma.academicGroupMembership.findMany({
          where: { studentId: userId, status: 'ACTIVE' },
          select: { groupId: true },
        }),
        this.prisma.studentClassAssignment.findMany({
          where: { studentEnrolment: { studentId: userId }, status: 'ACTIVE' },
          select: { classId: true },
        }),
        this.prisma.studentCourseEnrolment.findMany({
          where: { studentId: userId, status: enrolled },
          select: { courseId: true },
        }),
      ]);
      const groupIds = new Set([...groups.map((g) => g.groupId), ...classes.map((c) => c.classId)]);
      const courseIds = new Set(courses.map((c) => c.courseId));
      handoutTargetsUser = published.some((a) =>
        a.targets.some(
          (t) =>
            (t.targetType === 'STUDENT' && t.targetId === userId) ||
            ((t.targetType === 'ACADEMIC_GROUP' || t.targetType === 'CLASS') && groupIds.has(t.targetId)) ||
            (t.targetType === 'COURSE_ENROLMENT' && courseIds.has(t.targetId)),
        ),
      );
    }

    const ids = (values: Array<string | null>) => [...new Set(values.filter((v): v is string => Boolean(v)))];
    return {
      submittedForCourseIds: ids(submissions.map((s) => s.submission.assignment.courseId)),
      lessonCourseIds: ids(modules.map((m) => m.courseId)),
      publishedLessonCourseIds: ids(
        modules.filter((m) => m.courseVersion?.status === 'PUBLISHED').map((m) => m.courseId),
      ),
      handoutCourseIds: ids(handouts.map((h) => h.assignment.courseId)),
      handoutTargetsUser,
    };
  }

  async getLearningResourceById(resourceId: string): Promise<LearningResourceRecord | null> {
    const row = await this.prisma.learningResource.findUnique({ where: { id: resourceId } });
    return row ? this.mapResource(row) : null;
  }

  async updateLearningResource(
    resourceId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      externalUrl: string | null;
      durationSeconds: number | null;
      scanStatus: ScanStatus;
      accessLevel: ResourceAccessLevel;
      status: string;
      checksumSha256: string | null;
    }>,
  ): Promise<LearningResourceRecord> {
    const row = await this.prisma.learningResource.update({
      where: { id: resourceId },
      data: patch,
    });
    return this.mapResource(row);
  }

  async attachResourceToLesson(input: {
    lessonId: string;
    resourceId: string;
    displayOrder: number;
    isDownloadable: boolean;
  }): Promise<LessonResourceLinkRecord> {
    const row = await this.prisma.lessonResourceLink.upsert({
      where: {
        lessonId_resourceId: {
          lessonId: input.lessonId,
          resourceId: input.resourceId,
        },
      },
      create: {
        lessonId: input.lessonId,
        resourceId: input.resourceId,
        displayOrder: input.displayOrder,
        isDownloadable: input.isDownloadable,
      },
      update: {
        displayOrder: input.displayOrder,
        isDownloadable: input.isDownloadable,
      },
      include: { resource: true },
    });
    return {
      id: row.id,
      lessonId: row.lessonId,
      resourceId: row.resourceId,
      displayOrder: row.displayOrder,
      isDownloadable: row.isDownloadable,
      createdAt: row.createdAt,
      resource: row.resource ? this.mapResource(row.resource) : undefined,
    };
  }

  async listLessonResourceLinksByLessons(lessonIds: string[]): Promise<Map<string, LessonResourceLinkRecord[]>> {
    const out = new Map<string, LessonResourceLinkRecord[]>(lessonIds.map((id) => [id, []]));
    if (!lessonIds.length) return out;
    const rows = await this.prisma.lessonResourceLink.findMany({
      where: { lessonId: { in: lessonIds } },
      orderBy: { displayOrder: 'asc' },
      include: { resource: true },
    });
    for (const row of rows) {
      out.get(row.lessonId)?.push({
        id: row.id,
        lessonId: row.lessonId,
        resourceId: row.resourceId,
        displayOrder: row.displayOrder,
        isDownloadable: row.isDownloadable,
        createdAt: row.createdAt,
        resource: row.resource ? this.mapResource(row.resource) : undefined,
      });
    }
    return out;
  }

  async listLessonResourceLinks(lessonId: string): Promise<LessonResourceLinkRecord[]> {
    const rows = await this.prisma.lessonResourceLink.findMany({
      where: { lessonId },
      orderBy: { displayOrder: 'asc' },
      include: { resource: true },
    });
    return rows.map((row) => ({
      id: row.id,
      lessonId: row.lessonId,
      resourceId: row.resourceId,
      displayOrder: row.displayOrder,
      isDownloadable: row.isDownloadable,
      createdAt: row.createdAt,
      resource: row.resource ? this.mapResource(row.resource) : undefined,
    }));
  }

  async detachResourceFromLesson(lessonId: string, resourceId: string): Promise<void> {
    await this.prisma.lessonResourceLink.deleteMany({
      where: { lessonId, resourceId },
    });
  }

  async createPublicationReview(input: {
    contentType: ReviewContentType;
    contentId: string;
    courseVersionId?: string | null;
    submittedBy: string;
    decision: ReviewDecision;
    reviewNotes?: string | null;
  }): Promise<ContentPublicationReviewRecord> {
    const row = await this.prisma.contentPublicationReview.create({
      data: {
        contentType: input.contentType,
        contentId: input.contentId,
        courseVersionId: input.courseVersionId ?? null,
        submittedBy: input.submittedBy,
        decision: toStoredDecision(input.decision),
        reviewNotes: input.reviewNotes ?? null,
      },
    });
    return this.mapReview(row);
  }

  async listPublicationReviews(filter: {
    contentType?: string;
    contentId?: string;
    decision?: string;
  }): Promise<ContentPublicationReviewRecord[]> {
    const where: Record<string, unknown> = {};
    if (filter.contentType) where.contentType = filter.contentType;
    if (filter.contentId) where.contentId = filter.contentId;
    if (filter.decision) where.decision = toStoredDecision(filter.decision);
    const rows = await this.prisma.contentPublicationReview.findMany({
      where,
      orderBy: { submittedAt: 'desc' },
    });
    return rows.map((r) => this.mapReview(r));
  }

  async updatePublicationReview(
    reviewId: string,
    patch: {
      reviewedBy: string;
      decision: ReviewDecision;
      reviewNotes?: string | null;
      reviewedAt: Date;
    },
  ): Promise<ContentPublicationReviewRecord> {
    const row = await this.prisma.contentPublicationReview.update({
      where: { id: reviewId },
      data: { ...patch, decision: toStoredDecision(patch.decision) },
    });
    return this.mapReview(row);
  }

  async getAccessRule(
    courseId: string,
    courseVersionId?: string | null,
  ): Promise<ContentAccessRuleRecord | null> {
    const row = await this.prisma.contentAccessRule.findFirst({
      where: {
        courseId,
        ...(courseVersionId ? { courseVersionId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    return row ? this.mapAccessRule(row) : null;
  }

  async upsertAccessRule(input: {
    courseId: string;
    courseVersionId?: string | null;
    accessType: CourseAccessType;
    institutionId?: string | null;
    requiresEnrolment: boolean;
    allowPreviewLessons: boolean;
    allowDownloads: boolean;
  }): Promise<ContentAccessRuleRecord> {
    const existing = await this.getAccessRule(input.courseId, input.courseVersionId);
    if (existing) {
      const updated = await this.prisma.contentAccessRule.update({
        where: { id: existing.id },
        data: {
          accessType: input.accessType,
          institutionId: input.institutionId ?? null,
          requiresEnrolment: input.requiresEnrolment,
          allowPreviewLessons: input.allowPreviewLessons,
          allowDownloads: input.allowDownloads,
        },
      });
      return this.mapAccessRule(updated);
    }
    const created = await this.prisma.contentAccessRule.create({
      data: {
        courseId: input.courseId,
        courseVersionId: input.courseVersionId ?? null,
        accessType: input.accessType,
        institutionId: input.institutionId ?? null,
        requiresEnrolment: input.requiresEnrolment,
        allowPreviewLessons: input.allowPreviewLessons,
        allowDownloads: input.allowDownloads,
      },
    });
    return this.mapAccessRule(created);
  }

  async resequenceLessons(lessonIds: string[]): Promise<void> {
    // Positions are unique within a module, so every lesson first moves out of the way.
    await this.prisma.$transaction([
      ...lessonIds.map((id, i) => this.prisma.courseLesson.update({ where: { id }, data: { sequenceNumber: -(i + 1) } })),
      ...lessonIds.map((id, i) => this.prisma.courseLesson.update({ where: { id }, data: { sequenceNumber: i + 1 } })),
    ]);
  }

  async appendAuditLog(input: {
    actorUserId: string;
    actionType: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): Promise<ContentAuditLogRecord> {
    const row = await this.prisma.contentAuditLog.create({
      data: {
        actorUserId: input.actorUserId,
        actionType: input.actionType,
        entityType: input.entityType,
        entityId: input.entityId,
        details: (input.details ?? {}) as object,
      },
    });
    return {
      id: row.id,
      actorUserId: row.actorUserId,
      actionType: row.actionType,
      entityType: row.entityType,
      entityId: row.entityId,
      details: (row.details as Record<string, unknown>) ?? {},
      createdAt: row.createdAt,
    };
  }

  async listAuditLogs(filter: {
    entityType?: string;
    entityId?: string;
    limit?: number;
  }): Promise<ContentAuditLogRecord[]> {
    const where: Record<string, unknown> = {};
    if (filter.entityType) where.entityType = filter.entityType;
    if (filter.entityId) where.entityId = filter.entityId;
    const rows = await this.prisma.contentAuditLog.findMany({
      where,
      take: filter.limit ?? 50,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      actorUserId: row.actorUserId,
      actionType: row.actionType,
      entityType: row.entityType,
      entityId: row.entityId,
      details: (row.details as Record<string, unknown>) ?? {},
      createdAt: row.createdAt,
    }));
  }

  private mapVersion(row: {
    id: string;
    courseId: string;
    versionNumber: number;
    changeSummary: string | null;
    status: string;
    publishedAt: Date | null;
    createdBy: string | null;
    createdAt: Date;
  }): CourseVersionRecord {
    return {
      id: row.id,
      courseId: row.courseId,
      versionNumber: row.versionNumber,
      changeSummary: row.changeSummary,
      status: row.status,
      publishedAt: row.publishedAt,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  }

  private mapModule(row: {
    id: string;
    courseId: string | null;
    courseVersionId: string | null;
    title: string;
    description: string | null;
    academicUnitId: string | null;
    sequenceOrder: number;
    sequenceNumber: number | null;
    estimatedDurationMinutes: number;
    status: string;
    createdBy: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): CourseModuleRecord {
    return {
      id: row.id,
      courseId: row.courseId,
      courseVersionId: row.courseVersionId,
      title: row.title,
      description: row.description,
      academicUnitId: row.academicUnitId,
      sequenceOrder: row.sequenceOrder,
      sequenceNumber: row.sequenceNumber ?? row.sequenceOrder,
      estimatedDurationMinutes: row.estimatedDurationMinutes,
      status: row.status,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapLesson(row: {
    id: string;
    moduleId: string;
    title: string;
    description: string | null;
    lessonType: string;
    sequenceNumber: number;
    durationMinutes: number;
    isPreview: boolean;
    isMandatory: boolean;
    learningObjectives: unknown;
    status: string;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
  }): CourseLessonRecord {
    return {
      id: row.id,
      moduleId: row.moduleId,
      title: row.title,
      description: row.description,
      lessonType: row.lessonType,
      sequenceNumber: row.sequenceNumber,
      durationMinutes: row.durationMinutes,
      isPreview: row.isPreview,
      isMandatory: row.isMandatory,
      learningObjectives: Array.isArray(row.learningObjectives)
        ? (row.learningObjectives as string[])
        : [],
      status: row.status,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapBlock(row: {
    id: string;
    lessonId: string;
    blockType: string;
    title: string | null;
    contentPayload: unknown;
    sequenceNumber: number;
    isRequired: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): LessonContentBlockRecord {
    return {
      id: row.id,
      lessonId: row.lessonId,
      blockType: row.blockType,
      title: row.title,
      contentPayload: (row.contentPayload as Record<string, unknown>) ?? {},
      sequenceNumber: row.sequenceNumber,
      isRequired: row.isRequired,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapResource(row: {
    id: string;
    resourceType: string;
    title: string;
    description: string | null;
    storageKey: string | null;
    externalUrl: string | null;
    mimeType: string | null;
    fileSizeBytes: bigint | null;
    checksumSha256: string | null;
    durationSeconds: number | null;
    scanStatus: string;
    accessLevel: string;
    institutionId: string | null;
    ownerUserId: string;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  }): LearningResourceRecord {
    return {
      id: row.id,
      resourceType: row.resourceType,
      title: row.title,
      description: row.description,
      storageKey: row.storageKey,
      externalUrl: row.externalUrl,
      mimeType: row.mimeType,
      fileSizeBytes: row.fileSizeBytes !== null ? Number(row.fileSizeBytes) : null,
      checksumSha256: row.checksumSha256,
      durationSeconds: row.durationSeconds,
      scanStatus: row.scanStatus,
      accessLevel: row.accessLevel,
      institutionId: row.institutionId,
      ownerUserId: row.ownerUserId,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapReview(row: {
    id: string;
    contentType: string;
    contentId: string;
    courseVersionId: string | null;
    submittedBy: string;
    reviewedBy: string | null;
    decision: string;
    reviewNotes: string | null;
    submittedAt: Date;
    reviewedAt: Date | null;
  }): ContentPublicationReviewRecord {
    return {
      id: row.id,
      contentType: row.contentType,
      contentId: row.contentId,
      courseVersionId: row.courseVersionId,
      submittedBy: row.submittedBy,
      reviewedBy: row.reviewedBy,
      decision: fromStoredDecision(row.decision) as ContentPublicationReviewRecord['decision'],
      reviewNotes: row.reviewNotes,
      submittedAt: row.submittedAt,
      reviewedAt: row.reviewedAt,
    };
  }

  private mapAccessRule(row: {
    id: string;
    courseId: string;
    courseVersionId: string | null;
    accessType: string;
    institutionId: string | null;
    requiresEnrolment: boolean;
    allowPreviewLessons: boolean;
    allowDownloads: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): ContentAccessRuleRecord {
    return {
      id: row.id,
      courseId: row.courseId,
      courseVersionId: row.courseVersionId,
      accessType: row.accessType,
      institutionId: row.institutionId,
      requiresEnrolment: row.requiresEnrolment,
      allowPreviewLessons: row.allowPreviewLessons,
      allowDownloads: row.allowDownloads,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
