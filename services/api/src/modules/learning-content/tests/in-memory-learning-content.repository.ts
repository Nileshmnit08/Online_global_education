import { randomUUID } from 'crypto';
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
} from '../interfaces/learning-content.interfaces';

export class InMemoryLearningContentRepository implements LearningContentRepository {
  public courses = new Map<string, CourseCatalogueItem>();
  public versions = new Map<string, CourseVersionRecord>();
  public modules = new Map<string, CourseModuleRecord>();
  public lessons = new Map<string, CourseLessonRecord>();
  public blocks = new Map<string, LessonContentBlockRecord[]>();
  public resources = new Map<string, LearningResourceRecord>();
  public lessonLinks = new Map<string, LessonResourceLinkRecord[]>();
  public reviews = new Map<string, ContentPublicationReviewRecord>();
  public accessRules = new Map<string, ContentAccessRuleRecord>();
  public auditLogs: ContentAuditLogRecord[] = [];
  public submittedFiles = new Map<string, { studentId: string; courseId: string }>(); // resourceId
  public handouts = new Map<string, { courseId: string; targetUserIds: string[] }>(); // resourceId

  public enrolments = new Map<string, Set<string>>(); // userId -> Set<courseId>
  public tutorAssignments = new Map<string, Set<string>>(); // userId -> Set<courseId>
  public userInstitutions = new Map<string, Set<string>>(); // userId -> Set<institutionId>

  seedCourse(item: Partial<CourseCatalogueItem> & { id?: string; courseName: string }): CourseCatalogueItem {
    const id = item.id ?? randomUUID();
    const record: CourseCatalogueItem = {
      id,
      courseCode: item.courseCode ?? `CRS-${id.slice(0, 6).toUpperCase()}`,
      courseName: item.courseName,
      shortDescription: item.shortDescription ?? null,
      difficultyLevel: item.difficultyLevel ?? 'BEGINNER',
      languageCode: item.languageCode ?? 'en',
      estimatedHours: item.estimatedHours ?? 10,
      status: item.status ?? 'PUBLISHED',
      institutionId: item.institutionId ?? null,
      subjectId: item.subjectId ?? randomUUID(),
      subjectName: item.subjectName ?? 'Mathematics',
      pathwayId: item.pathwayId ?? randomUUID(),
      pathwayName: item.pathwayName ?? 'School Education',
      curriculumId: item.curriculumId ?? null,
      curriculumName: item.curriculumName ?? null,
      educationLevelId: item.educationLevelId ?? null,
      educationLevelName: item.educationLevelName ?? null,
      countryId: item.countryId ?? null,
      countryName: item.countryName ?? null,
      publishedVersionId: item.publishedVersionId ?? null,
      publishedVersionNumber: item.publishedVersionNumber ?? null,
      moduleCount: item.moduleCount ?? 0,
      lessonCount: item.lessonCount ?? 0,
      previewLessonCount: item.previewLessonCount ?? 0,
    };
    this.courses.set(id, record);
    return record;
  }

  seedEnrolment(userId: string, courseId: string): void {
    if (!this.enrolments.has(userId)) this.enrolments.set(userId, new Set());
    this.enrolments.get(userId)!.add(courseId);
  }

  seedTutorAssignment(userId: string, courseId: string): void {
    if (!this.tutorAssignments.has(userId)) this.tutorAssignments.set(userId, new Set());
    this.tutorAssignments.get(userId)!.add(courseId);
  }

  seedUserInstitution(userId: string, institutionId: string): void {
    if (!this.userInstitutions.has(userId)) this.userInstitutions.set(userId, new Set());
    this.userInstitutions.get(userId)!.add(institutionId);
  }

  async listCatalogueCourses(
    filter: CourseCatalogueFilter,
  ): Promise<{ items: CourseCatalogueItem[]; total: number }> {
    let items = Array.from(this.courses.values());
    if (!filter.includeUnpublished) {
      items = items.filter((c) => c.status === 'PUBLISHED');
    } else if (filter.status) {
      items = items.filter((c) => c.status === filter.status);
    }
    if (filter.search) {
      const q = filter.search.toLowerCase();
      items = items.filter(
        (c) =>
          c.courseName.toLowerCase().includes(q) ||
          c.courseCode.toLowerCase().includes(q) ||
          (c.shortDescription ?? '').toLowerCase().includes(q),
      );
    }
    if (filter.subjectId) items = items.filter((c) => c.subjectId === filter.subjectId);
    if (filter.pathwayId) items = items.filter((c) => c.pathwayId === filter.pathwayId);
    if (filter.curriculumId) items = items.filter((c) => c.curriculumId === filter.curriculumId);
    if (filter.educationLevelId)
      items = items.filter((c) => c.educationLevelId === filter.educationLevelId);
    if (filter.languageCode) items = items.filter((c) => c.languageCode === filter.languageCode);
    if (filter.difficultyLevel)
      items = items.filter((c) => c.difficultyLevel === filter.difficultyLevel);
    if (filter.institutionId) items = items.filter((c) => c.institutionId === filter.institutionId);

    const enriched = items.map((c) => this.computeCourseCounts(c));
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const start = (page - 1) * limit;
    return {
      items: enriched.slice(start, start + limit),
      total: enriched.length,
    };
  }

  async listPublishedLanguages(): Promise<string[]> {
    const { items } = await this.listCatalogueCourses({ limit: 1000 });
    return [...new Set(items.map((c) => c.languageCode))].sort();
  }

  async getCourseCatalogueItem(courseId: string): Promise<CourseCatalogueItem | null> {
    const c = this.courses.get(courseId);
    return c ? this.computeCourseCounts(c) : null;
  }

  async getCourseCatalogueItems(courseIds: string[]): Promise<CourseCatalogueItem[]> {
    return courseIds.flatMap((id) => { const c = this.courses.get(id); return c ? [this.computeCourseCounts(c)] : []; });
  }

  async countRequiredLessonsByVersion(versionIds: string[]): Promise<Map<string, number>> {
    return new Map(versionIds.map((versionId) => {
      const mods = Array.from(this.modules.values()).filter((m) => m.courseVersionId === versionId);
      const count = mods.reduce((n, m) => n + Array.from(this.lessons.values()).filter((l) => l.moduleId === m.id && l.isMandatory).length, 0);
      return [versionId, count];
    }));
  }

  private computeCourseCounts(course: CourseCatalogueItem): CourseCatalogueItem {
    const versions = Array.from(this.versions.values()).filter((v) => v.courseId === course.id);
    const pub = versions.find((v) => v.status === 'PUBLISHED') ?? null;
    const active = pub ?? versions[0] ?? null;
    const mods = active
      ? Array.from(this.modules.values()).filter((m) => m.courseVersionId === active.id)
      : [];
    const lessons = mods.flatMap((m) =>
      Array.from(this.lessons.values()).filter((l) => l.moduleId === m.id),
    );
    return {
      ...course,
      publishedVersionId: pub?.id ?? null,
      publishedVersionNumber: pub?.versionNumber ?? null,
      moduleCount: mods.length,
      lessonCount: lessons.length,
      previewLessonCount: lessons.filter((l) => l.isPreview).length,
    };
  }

  async isUserEnrolledInCourse(userId: string, courseId: string): Promise<boolean> {
    return this.enrolments.get(userId)?.has(courseId) ?? false;
  }

  async listEnrolledUserIds(userIds: string[], courseId: string): Promise<string[]> {
    return userIds.filter((id) => this.enrolments.get(id)?.has(courseId));
  }

  async isTutorAssignedToCourse(userId: string, courseId: string): Promise<boolean> {
    return this.tutorAssignments.get(userId)?.has(courseId) ?? false;
  }

  async listTutorCourseIds(userId: string): Promise<string[]> {
    return Array.from(this.tutorAssignments.get(userId) ?? []);
  }

  async getUserInstitutionIds(userId: string): Promise<string[]> {
    return Array.from(this.userInstitutions.get(userId) ?? []);
  }

  async listCourseVersions(courseId: string): Promise<CourseVersionRecord[]> {
    return Array.from(this.versions.values())
      .filter((v) => v.courseId === courseId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }

  async getCourseVersionById(versionId: string): Promise<CourseVersionRecord | null> {
    return this.versions.get(versionId) ?? null;
  }

  async createCourseVersion(input: {
    courseId: string;
    versionNumber: number;
    changeSummary?: string;
    status: ContentStatus;
    createdBy: string;
  }): Promise<CourseVersionRecord> {
    const rec: CourseVersionRecord = {
      id: randomUUID(),
      courseId: input.courseId,
      versionNumber: input.versionNumber,
      changeSummary: input.changeSummary ?? null,
      status: input.status,
      publishedAt: null,
      createdBy: input.createdBy,
      createdAt: new Date(),
    };
    this.versions.set(rec.id, rec);
    return rec;
  }

  async updateCourseVersionStatus(
    versionId: string,
    status: ContentStatus,
    publishedAt?: Date | null,
  ): Promise<CourseVersionRecord> {
    const existing = this.versions.get(versionId)!;
    const updated: CourseVersionRecord = {
      ...existing,
      status,
      publishedAt: publishedAt === undefined ? existing.publishedAt : publishedAt,
    };
    this.versions.set(versionId, updated);
    return updated;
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
    const rec: CourseModuleRecord = {
      id: randomUUID(),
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
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.modules.set(rec.id, rec);
    return rec;
  }

  async listModulesByVersion(versionId: string): Promise<CourseModuleRecord[]> {
    return Array.from(this.modules.values())
      .filter((m) => m.courseVersionId === versionId)
      .sort((a, b) => (a.sequenceNumber ?? a.sequenceOrder) - (b.sequenceNumber ?? b.sequenceOrder));
  }

  async getModuleById(moduleId: string): Promise<CourseModuleRecord | null> {
    return this.modules.get(moduleId) ?? null;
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
    const existing = this.modules.get(moduleId)!;
    const updated: CourseModuleRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      sequenceOrder: patch.sequenceNumber ?? existing.sequenceOrder,
      updatedAt: new Date(),
    };
    this.modules.set(moduleId, updated);
    return updated;
  }

  async deleteModule(moduleId: string): Promise<void> {
    this.modules.delete(moduleId);
    for (const [lid, l] of this.lessons.entries()) {
      if (l.moduleId === moduleId) this.lessons.delete(lid);
    }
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
    const rec: CourseLessonRecord = {
      id: randomUUID(),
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
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.lessons.set(rec.id, rec);
    return rec;
  }

  async listLessonsByModule(moduleId: string): Promise<CourseLessonRecord[]> {
    return Array.from(this.lessons.values())
      .filter((l) => l.moduleId === moduleId)
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  }

  async listLessonsByModules(moduleIds: string[]): Promise<Map<string, CourseLessonRecord[]>> {
    return new Map(await Promise.all(moduleIds.map(async (id) => [id, await this.listLessonsByModule(id)] as const)));
  }

  async getLessonById(lessonId: string): Promise<CourseLessonRecord | null> {
    return this.lessons.get(lessonId) ?? null;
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
    const existing = this.lessons.get(lessonId)!;
    const updated: CourseLessonRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      updatedAt: new Date(),
    };
    this.lessons.set(lessonId, updated);
    return updated;
  }

  async deleteLesson(lessonId: string): Promise<void> {
    this.lessons.delete(lessonId);
    this.blocks.delete(lessonId);
    this.lessonLinks.delete(lessonId);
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
    const now = new Date();
    const list: LessonContentBlockRecord[] = blocks
      .map((b) => ({
        id: randomUUID(),
        lessonId,
        blockType: b.blockType,
        title: b.title ?? null,
        contentPayload: b.contentPayload,
        sequenceNumber: b.sequenceNumber,
        isRequired: b.isRequired,
        createdAt: now,
        updatedAt: now,
      }))
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    this.blocks.set(lessonId, list);
    return list;
  }

  async listContentBlocksByLesson(lessonId: string): Promise<LessonContentBlockRecord[]> {
    return this.blocks.get(lessonId) ?? [];
  }

  async listContentBlocksByLessons(lessonIds: string[]): Promise<Map<string, LessonContentBlockRecord[]>> {
    return new Map(await Promise.all(lessonIds.map(async (id) => [id, await this.listContentBlocksByLesson(id)] as const)));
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
    const rec: LearningResourceRecord = {
      id: randomUUID(),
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
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.resources.set(rec.id, rec);
    return rec;
  }

  async listLearningResources(filter: {
    ownerUserId?: string;
    resourceType?: string;
    scanStatus?: string;
    institutionId?: string;
    search?: string;
  }): Promise<LearningResourceRecord[]> {
    let list = Array.from(this.resources.values()).filter((r) => r.status !== 'DELETED');
    if (filter.ownerUserId) list = list.filter((r) => r.ownerUserId === filter.ownerUserId);
    if (filter.resourceType) list = list.filter((r) => r.resourceType === filter.resourceType);
    if (filter.scanStatus) list = list.filter((r) => r.scanStatus === filter.scanStatus);
    if (filter.institutionId) list = list.filter((r) => r.institutionId === filter.institutionId);
    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter((r) => r.title.toLowerCase().includes(q));
    }
    return list;
  }

  async getResourceGrants(resourceId: string, ownerUserId: string, userId: string): Promise<ResourceGrants> {
    const submitted = this.submittedFiles.get(resourceId);
    const handout = this.handouts.get(resourceId);
    const modules = [...this.lessonLinks.entries()]
      .filter(([, links]) => links.some((l) => l.resourceId === resourceId))
      .map(([lessonId]) => this.modules.get(this.lessons.get(lessonId)?.moduleId ?? ''))
      .filter((m) => m !== undefined);
    const courseIdsOf = (list: typeof modules) => list.flatMap((m) => (m.courseId ? [m.courseId] : []));
    return {
      submittedForCourseIds: submitted?.studentId === ownerUserId ? [submitted.courseId] : [],
      lessonCourseIds: courseIdsOf(modules),
      publishedLessonCourseIds: courseIdsOf(
        modules.filter((m) => this.versions.get(m.courseVersionId ?? '')?.status === 'PUBLISHED'),
      ),
      handoutCourseIds: handout ? [handout.courseId] : [],
      handoutTargetsUser: handout?.targetUserIds.includes(userId) ?? false,
    };
  }

  async getLearningResourceById(resourceId: string): Promise<LearningResourceRecord | null> {
    return this.resources.get(resourceId) ?? null;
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
    const existing = this.resources.get(resourceId)!;
    const updated: LearningResourceRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      updatedAt: new Date(),
    };
    this.resources.set(resourceId, updated);
    return updated;
  }

  async attachResourceToLesson(input: {
    lessonId: string;
    resourceId: string;
    displayOrder: number;
    isDownloadable: boolean;
  }): Promise<LessonResourceLinkRecord> {
    const existing = this.lessonLinks.get(input.lessonId) ?? [];
    const filtered = existing.filter((l) => l.resourceId !== input.resourceId);
    const link: LessonResourceLinkRecord = {
      id: randomUUID(),
      lessonId: input.lessonId,
      resourceId: input.resourceId,
      displayOrder: input.displayOrder,
      isDownloadable: input.isDownloadable,
      createdAt: new Date(),
      resource: this.resources.get(input.resourceId),
    };
    filtered.push(link);
    filtered.sort((a, b) => a.displayOrder - b.displayOrder);
    this.lessonLinks.set(input.lessonId, filtered);
    return link;
  }

  async listLessonResourceLinksByLessons(lessonIds: string[]): Promise<Map<string, LessonResourceLinkRecord[]>> {
    return new Map(await Promise.all(lessonIds.map(async (id) => [id, await this.listLessonResourceLinks(id)] as const)));
  }

  async listLessonResourceLinks(lessonId: string): Promise<LessonResourceLinkRecord[]> {
    return (this.lessonLinks.get(lessonId) ?? []).map((l) => ({
      ...l,
      resource: this.resources.get(l.resourceId),
    }));
  }

  async detachResourceFromLesson(lessonId: string, resourceId: string): Promise<void> {
    const existing = this.lessonLinks.get(lessonId) ?? [];
    this.lessonLinks.set(
      lessonId,
      existing.filter((l) => l.resourceId !== resourceId),
    );
  }

  async createPublicationReview(input: {
    contentType: ReviewContentType;
    contentId: string;
    courseVersionId?: string | null;
    submittedBy: string;
    decision: ReviewDecision;
    reviewNotes?: string | null;
  }): Promise<ContentPublicationReviewRecord> {
    const rec: ContentPublicationReviewRecord = {
      id: randomUUID(),
      contentType: input.contentType,
      contentId: input.contentId,
      courseVersionId: input.courseVersionId ?? null,
      submittedBy: input.submittedBy,
      reviewedBy: null,
      decision: input.decision,
      reviewNotes: input.reviewNotes ?? null,
      submittedAt: new Date(),
      reviewedAt: null,
    };
    this.reviews.set(rec.id, rec);
    return rec;
  }

  async listPublicationReviews(filter: {
    contentType?: string;
    contentId?: string;
    decision?: string;
  }): Promise<ContentPublicationReviewRecord[]> {
    let list = Array.from(this.reviews.values());
    if (filter.contentType) list = list.filter((r) => r.contentType === filter.contentType);
    if (filter.contentId) list = list.filter((r) => r.contentId === filter.contentId);
    if (filter.decision) list = list.filter((r) => r.decision === filter.decision);
    return list.sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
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
    const existing = this.reviews.get(reviewId)!;
    const updated: ContentPublicationReviewRecord = {
      ...existing,
      ...patch,
    };
    this.reviews.set(reviewId, updated);
    return updated;
  }

  async resequenceLessons(lessonIds: string[]): Promise<void> {
    for (const [i, id] of lessonIds.entries()) await this.updateLesson(id, { sequenceNumber: i + 1 });
  }

  async getAccessRule(
    courseId: string,
    courseVersionId?: string | null,
  ): Promise<ContentAccessRuleRecord | null> {
    const rules = Array.from(this.accessRules.values()).filter((r) => r.courseId === courseId);
    if (courseVersionId) {
      return rules.find((r) => r.courseVersionId === courseVersionId) ?? rules[0] ?? null;
    }
    return rules[0] ?? null;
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
      const updated: ContentAccessRuleRecord = {
        ...existing,
        accessType: input.accessType,
        institutionId: input.institutionId ?? null,
        requiresEnrolment: input.requiresEnrolment,
        allowPreviewLessons: input.allowPreviewLessons,
        allowDownloads: input.allowDownloads,
        updatedAt: new Date(),
      };
      this.accessRules.set(existing.id, updated);
      return updated;
    }
    const created: ContentAccessRuleRecord = {
      id: randomUUID(),
      courseId: input.courseId,
      courseVersionId: input.courseVersionId ?? null,
      accessType: input.accessType,
      institutionId: input.institutionId ?? null,
      requiresEnrolment: input.requiresEnrolment,
      allowPreviewLessons: input.allowPreviewLessons,
      allowDownloads: input.allowDownloads,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.accessRules.set(created.id, created);
    return created;
  }

  async appendAuditLog(input: {
    actorUserId: string;
    actionType: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): Promise<ContentAuditLogRecord> {
    const rec: ContentAuditLogRecord = {
      id: randomUUID(),
      actorUserId: input.actorUserId,
      actionType: input.actionType,
      entityType: input.entityType,
      entityId: input.entityId,
      details: input.details ?? {},
      createdAt: new Date(),
    };
    this.auditLogs.unshift(rec);
    return rec;
  }

  async listAuditLogs(filter: {
    entityType?: string;
    entityId?: string;
    limit?: number;
  }): Promise<ContentAuditLogRecord[]> {
    let list = this.auditLogs;
    if (filter.entityType) list = list.filter((l) => l.entityType === filter.entityType);
    if (filter.entityId) list = list.filter((l) => l.entityId === filter.entityId);
    return list.slice(0, filter.limit ?? 50);
  }
}
