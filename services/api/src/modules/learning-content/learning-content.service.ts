import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AttachResourceToLessonDto,
  CompleteResourceUploadDto,
  CourseCatalogueQueryDto,
  CreateCourseLessonDto,
  CreateCourseModuleDto,
  CreateCourseVersionDto,
  CreateExternalResourceDto,
  DecideContentReviewDto,
  InitiateResourceUploadDto,
  ListResourcesQueryDto,
  PublishVersionDto,
  ReorderEntityDto,
  SubmitContentReviewDto,
  UpdateCourseLessonDto,
  UpdateCourseModuleDto,
  UpdateLearningResourceDto,
} from './dto/learning-content.dto';
import {
  ContentAuditLogRecord,
  ContentPublicationReviewRecord,
  CourseCatalogueItem,
  CourseContentTree,
  CourseLessonRecord,
  CourseModuleRecord,
  CourseVersionRecord,
  LearningContentRepository,
  LearningResourceRecord,
  LessonContentBlockRecord,
  LessonResourceLinkRecord,
  PresignedUploadResult,
  SignedDownloadResult,
} from './interfaces/learning-content.interfaces';
import { PrivateObjectStorageAdapter } from './storage/private-object-storage.adapter';
import { SupabaseObjectStorage } from './storage/supabase-object-storage';
import { SUBMISSION_DOWNLOAD_TTL_SECONDS, isSubmissionKey } from '../assignments/submission-upload.rules';
import { learnerResources, publicLink, withoutAuthor } from './learner-view';

export const LEARNING_CONTENT_REPOSITORY = 'LEARNING_CONTENT_REPOSITORY';

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'ACADEMIC_MANAGER',
  'CONTENT_MANAGER',
  'INSTITUTION_ADMIN',
]);

@Injectable()
export class LearningContentService {
  constructor(
    @Inject(LEARNING_CONTENT_REPOSITORY)
    private readonly repo: LearningContentRepository,
    private readonly storage: PrivateObjectStorageAdapter,
    @Optional() private readonly objects?: SupabaseObjectStorage,
  ) {}

  async listCatalogue(
    query: CourseCatalogueQueryDto,
    actor?: AuthenticatedUser | null,
  ): Promise<{ items: CourseCatalogueItem[]; total: number; page: number; limit: number; languages: string[] }> {
    const isAdmin = this.isAdmin(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const result = await this.repo.listCatalogueCourses({
      ...query,
      includeUnpublished: isAdmin,
      page,
      limit,
    });

    const userInstitutions = actor ? await this.repo.getUserInstitutionIds(actor.userId) : [];
    const filtered = result.items.filter((course) => {
      if (!course.institutionId || isAdmin) return true;
      return userInstitutions.includes(course.institutionId);
    });

    return {
      items: filtered,
      total: result.total,
      page,
      limit,
      languages: await this.repo.listPublishedLanguages(),
    };
  }

  async getCourseDetail(
    courseId: string,
    actor?: AuthenticatedUser | null,
  ): Promise<CourseCatalogueItem> {
    const course = await this.repo.getCourseCatalogueItem(courseId);
    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found.`);
    }
    await this.assertCanViewCourseMetadata(course, actor);
    return course;
  }

  async listCourseVersions(
    courseId: string,
    actor: AuthenticatedUser,
  ): Promise<CourseVersionRecord[]> {
    const course = await this.getCourseDetail(courseId, actor);
    const versions = await this.repo.listCourseVersions(course.id);
    if (this.isAdmin(actor) || (await this.repo.isTutorAssignedToCourse(actor.userId, courseId))) {
      return versions;
    }
    return versions.filter((v) => v.status === 'PUBLISHED');
  }

  async createDraftVersion(
    courseId: string,
    dto: CreateCourseVersionDto,
    actor: AuthenticatedUser,
  ): Promise<CourseVersionRecord> {
    await this.assertCanEditCourse(courseId, actor);
    const existing = await this.repo.listCourseVersions(courseId);
    // One piece of work at a time: a second draft beside an open one (or one under review) would fork the course.
    const open = existing.find((v) => v.status === 'DRAFT' || v.status === 'IN_REVIEW' || v.status === 'APPROVED');
    if (open) {
      throw new ConflictException(`Version ${open.versionNumber} is ${open.status} and still open. Finish or discard it before starting another draft.`);
    }
    const nextVersionNumber =
      existing.length > 0 ? Math.max(...existing.map((v) => v.versionNumber)) + 1 : 1;

    const newVersion = await this.repo.createCourseVersion({
      courseId,
      versionNumber: nextVersionNumber,
      changeSummary: dto.changeSummary,
      status: 'DRAFT',
      createdBy: actor.userId,
    });

    if (dto.cloneFromVersionId) {
      const sourceVersion = await this.repo.getCourseVersionById(dto.cloneFromVersionId);
      if (!sourceVersion || sourceVersion.courseId !== courseId) {
        throw new BadRequestException('Invalid cloneFromVersionId for this course.');
      }
      const sourceModules = await this.repo.listModulesByVersion(sourceVersion.id);
      for (const mod of sourceModules) {
        const clonedModule = await this.repo.createModule({
          courseId,
          courseVersionId: newVersion.id,
          title: mod.title,
          description: mod.description,
          academicUnitId: mod.academicUnitId,
          sequenceNumber: mod.sequenceNumber ?? mod.sequenceOrder,
          estimatedDurationMinutes: mod.estimatedDurationMinutes,
          status: 'DRAFT',
          createdBy: actor.userId,
        });
        const sourceLessons = await this.repo.listLessonsByModule(mod.id);
        for (const lesson of sourceLessons) {
          const clonedLesson = await this.repo.createLesson({
            moduleId: clonedModule.id,
            title: lesson.title,
            description: lesson.description,
            lessonType: lesson.lessonType as never,
            sequenceNumber: lesson.sequenceNumber,
            durationMinutes: lesson.durationMinutes,
            isPreview: lesson.isPreview,
            isMandatory: lesson.isMandatory,
            learningObjectives: lesson.learningObjectives,
            status: 'DRAFT',
            createdBy: actor.userId,
          });
          const blocks = await this.repo.listContentBlocksByLesson(lesson.id);
          if (blocks.length > 0) {
            await this.repo.replaceLessonContentBlocks(
              clonedLesson.id,
              blocks.map((b) => ({
                blockType: b.blockType as never,
                title: b.title,
                contentPayload: b.contentPayload,
                sequenceNumber: b.sequenceNumber,
                isRequired: b.isRequired,
              })),
            );
          }
          const links = await this.repo.listLessonResourceLinks(lesson.id);
          for (const link of links) {
            await this.repo.attachResourceToLesson({
              lessonId: clonedLesson.id,
              resourceId: link.resourceId,
              displayOrder: link.displayOrder,
              isDownloadable: link.isDownloadable,
            });
          }
        }
      }
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'CREATE_DRAFT_VERSION',
      entityType: 'VERSION',
      entityId: newVersion.id,
      details: { courseId, versionNumber: newVersion.versionNumber },
    });

    return newVersion;
  }

  async getCourseContentTree(
    courseId: string,
    versionId: string | undefined,
    actor?: AuthenticatedUser | null,
  ): Promise<CourseContentTree> {
    const course = await this.getCourseDetail(courseId, actor);
    const versions = await this.repo.listCourseVersions(courseId);
    const canEdit = actor
      ? this.isAdmin(actor) || (await this.repo.isTutorAssignedToCourse(actor.userId, courseId))
      : false;

    const targetVersion = versionId
      ? versions.find((v) => v.id === versionId)
      : versions.find((v) => v.status === 'PUBLISHED') ?? (canEdit ? versions[0] : undefined);

    if (!targetVersion) {
      throw new NotFoundException(`No accessible content version found for course ${courseId}.`);
    }
    if (targetVersion.status !== 'PUBLISHED' && !canEdit) {
      throw new ForbiddenException('Unpublished course versions are not accessible.');
    }

    const accessRule = await this.repo.getAccessRule(courseId, targetVersion.id);
    const isEnrolled = actor ? await this.repo.isUserEnrolledInCourse(actor.userId, courseId) : false;
    const isPublicCourse = accessRule?.accessType === 'PUBLIC' || accessRule?.requiresEnrolment === false;
    const hasFullLessonAccess = canEdit || isEnrolled || isPublicCourse;

    const institutionIds = actor && !canEdit ? await this.repo.getUserInstitutionIds(actor.userId) : [];
    const modules = await this.repo.listModulesByVersion(targetVersion.id);
    // Lessons, blocks and resource links are read for the whole version at once, three queries however many
    // modules and lessons there are (it was two queries per lesson plus one per module).
    const lessonsByModule = await this.repo.listLessonsByModules(modules.map((m) => m.id));
    const openLessons = [...lessonsByModule.values()].flat().filter((l) => hasFullLessonAccess || l.isPreview);
    const [blocksByLesson, linksByLesson] = await Promise.all([
      this.repo.listContentBlocksByLessons(openLessons.map((l) => l.id)),
      this.repo.listLessonResourceLinksByLessons(openLessons.map((l) => l.id)),
    ]);
    const enrichedModules = modules.map((mod) => {
      const enrichedLessons = (lessonsByModule.get(mod.id) ?? []).map((lesson) => {
        const allowLessonContent = hasFullLessonAccess || lesson.isPreview;
        const shown = canEdit ? lesson : withoutAuthor(lesson);
        if (!allowLessonContent) {
          return { ...shown };
        }
        const resources = linksByLesson.get(lesson.id) ?? [];
        return {
          ...shown,
          contentBlocks: blocksByLesson.get(lesson.id) ?? [],
          resources: canEdit ? resources : learnerResources(resources, { enrolled: isEnrolled, institutionIds }).map(publicLink),
        };
      });
      return {
        ...(canEdit ? mod : withoutAuthor(mod)),
        lessons: enrichedLessons,
      };
    });

    return {
      course,
      version: canEdit ? targetVersion : withoutAuthor(targetVersion),
      accessRule,
      modules: enrichedModules,
    } as CourseContentTree;
  }

  async createModule(
    courseId: string,
    dto: CreateCourseModuleDto,
    actor: AuthenticatedUser,
  ): Promise<CourseModuleRecord> {
    await this.assertCanEditCourse(courseId, actor);
    const version = await this.resolveEditableVersion(courseId, dto.courseVersionId, actor);
    const existingModules = await this.repo.listModulesByVersion(version.id);
    const sequenceNumber =
      existingModules.length > 0 ? Math.max(...existingModules.map((m) => m.sequenceNumber ?? m.sequenceOrder)) + 1 : 1;

    const mod = await this.repo.createModule({
      courseId,
      courseVersionId: version.id,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      academicUnitId: dto.academicUnitId ?? null,
      sequenceNumber,
      estimatedDurationMinutes: dto.estimatedDurationMinutes ?? 0,
      status: 'DRAFT',
      createdBy: actor.userId,
    });
    if (dto.sequenceNumber && dto.sequenceNumber <= existingModules.length) {
      const order = [...existingModules];
      order.splice(dto.sequenceNumber - 1, 0, mod);
      for (let i = 0; i < order.length; i++) await this.repo.updateModule(order[i].id, { sequenceNumber: i + 1 });
      mod.sequenceNumber = dto.sequenceNumber;
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'CREATE_MODULE',
      entityType: 'MODULE',
      entityId: mod.id,
      details: { courseId, versionId: version.id },
    });

    return mod;
  }

  async listModules(
    courseId: string,
    versionId: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<CourseModuleRecord[]> {
    await this.getCourseDetail(courseId, actor);
    const versions = await this.repo.listCourseVersions(courseId);
    const canEdit =
      this.isAdmin(actor) || (await this.repo.isTutorAssignedToCourse(actor.userId, courseId));

    const targetVersion = versionId
      ? versions.find((v) => v.id === versionId)
      : versions.find((v) => v.status === 'PUBLISHED') ?? (canEdit ? versions[0] : undefined);

    if (!targetVersion) return [];
    if (targetVersion.status !== 'PUBLISHED' && !canEdit) {
      throw new ForbiddenException('Cannot list modules of an unpublished version.');
    }
    return this.repo.listModulesByVersion(targetVersion.id);
  }

  async updateModule(
    moduleId: string,
    dto: UpdateCourseModuleDto,
    actor: AuthenticatedUser,
  ): Promise<CourseModuleRecord> {
    const mod = await this.repo.getModuleById(moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);

    const updated = await this.repo.updateModule(moduleId, {
      title: dto.title?.trim(),
      description: dto.description !== undefined ? dto.description.trim() : undefined,
      academicUnitId: dto.academicUnitId,
      estimatedDurationMinutes: dto.estimatedDurationMinutes,
    });

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'UPDATE_MODULE',
      entityType: 'MODULE',
      entityId: moduleId,
    });

    return updated;
  }

  async deleteModule(moduleId: string, actor: AuthenticatedUser): Promise<{ deleted: true }> {
    const mod = await this.repo.getModuleById(moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);
    await this.repo.deleteModule(moduleId);

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'DELETE_MODULE',
      entityType: 'MODULE',
      entityId: moduleId,
    });

    return { deleted: true };
  }

  async reorderModule(
    moduleId: string,
    dto: ReorderEntityDto,
    actor: AuthenticatedUser,
  ): Promise<CourseModuleRecord> {
    const mod = await this.repo.getModuleById(moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);

    const siblings = await this.repo.listModulesByVersion(mod.courseVersionId);
    const others = siblings.filter((m) => m.id !== moduleId);
    const targetIdx = Math.max(0, Math.min(dto.sequenceNumber - 1, others.length));
    others.splice(targetIdx, 0, mod);

    let updatedTarget = mod;
    for (let idx = 0; idx < others.length; idx++) {
      const seq = idx + 1;
      const saved = await this.repo.updateModule(others[idx].id, { sequenceNumber: seq });
      if (others[idx].id === moduleId) {
        updatedTarget = saved;
      }
    }
    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'REORDER_MODULE',
      entityType: 'MODULE',
      entityId: moduleId,
      details: { position: targetIdx + 1 },
    });
    return updatedTarget;
  }

  async createLesson(
    moduleId: string,
    dto: CreateCourseLessonDto,
    actor: AuthenticatedUser,
  ): Promise<CourseLessonRecord & { contentBlocks: LessonContentBlockRecord[] }> {
    const mod = await this.repo.getModuleById(moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);

    this.assertBlockPositions(dto.contentBlocks);
    const existingLessons = await this.repo.listLessonsByModule(moduleId);
    // Always created at the end (positions are unique per module); a requested position is applied afterwards by re-sequencing.
    const sequenceNumber = existingLessons.length > 0 ? Math.max(...existingLessons.map((l) => l.sequenceNumber)) + 1 : 1;

    const lesson = await this.repo.createLesson({
      moduleId,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      lessonType: dto.lessonType,
      sequenceNumber,
      durationMinutes: dto.durationMinutes ?? 0,
      isPreview: dto.isPreview ?? false,
      isMandatory: dto.isMandatory ?? true,
      learningObjectives: dto.learningObjectives ?? [],
      status: 'DRAFT',
      createdBy: actor.userId,
    });

    const sanitizedBlocks = (dto.contentBlocks ?? []).map((b) => ({
      blockType: b.blockType,
      title: b.title?.trim() ?? null,
      contentPayload: this.storage.sanitizeRichContentPayload(b.contentPayload),
      sequenceNumber: b.sequenceNumber,
      isRequired: b.isRequired ?? true,
    }));

    const contentBlocks = await this.repo.replaceLessonContentBlocks(lesson.id, sanitizedBlocks);
    if (dto.sequenceNumber && dto.sequenceNumber <= existingLessons.length) {
      const order = [...existingLessons];
      order.splice(dto.sequenceNumber - 1, 0, lesson);
      await this.repo.resequenceLessons(order.map((l) => l.id));
      lesson.sequenceNumber = dto.sequenceNumber;
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'CREATE_LESSON',
      entityType: 'LESSON',
      entityId: lesson.id,
      details: { moduleId },
    });

    return { ...lesson, contentBlocks };
  }

  async listLessons(moduleId: string, actor: AuthenticatedUser): Promise<CourseLessonRecord[]> {
    const mod = await this.repo.getModuleById(moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${moduleId} not found.`);
    }
    // A published version of an unpublished or archived course stays hidden from people without access to it.
    await this.getCourseDetail(mod.courseId, actor);
    const version = await this.repo.getCourseVersionById(mod.courseVersionId);
    const canEdit =
      this.isAdmin(actor) || (await this.repo.isTutorAssignedToCourse(actor.userId, mod.courseId));
    if (version?.status !== 'PUBLISHED' && !canEdit) {
      throw new ForbiddenException('Lessons in unpublished versions are not accessible.');
    }
    return this.repo.listLessonsByModule(moduleId);
  }

  async getLesson(
    lessonId: string,
    actor?: AuthenticatedUser | null,
  ): Promise<
    CourseLessonRecord & {
      contentBlocks: LessonContentBlockRecord[];
      resources: LessonResourceLinkRecord[];
    }
  > {
    const lesson = await this.repo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.repo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }

    const course = await this.getCourseDetail(mod.courseId, actor);
    const version = await this.repo.getCourseVersionById(mod.courseVersionId);
    const canEdit = actor
      ? this.isAdmin(actor) || (await this.repo.isTutorAssignedToCourse(actor.userId, course.id))
      : false;

    if (version?.status !== 'PUBLISHED' && !canEdit) {
      throw new ForbiddenException('Unpublished lesson content is not accessible.');
    }

    const accessRule = await this.repo.getAccessRule(course.id, version?.id);
    const isEnrolled = actor ? await this.repo.isUserEnrolledInCourse(actor.userId, course.id) : false;
    const isPublic = accessRule?.accessType === 'PUBLIC' || accessRule?.requiresEnrolment === false;

    if (!canEdit && !isEnrolled && !isPublic && !lesson.isPreview) {
      throw new ForbiddenException('Active course enrolment is required to access this lesson.');
    }

    const [contentBlocks, resources] = await Promise.all([
      this.repo.listContentBlocksByLesson(lesson.id),
      this.repo.listLessonResourceLinks(lesson.id),
    ]);

    if (canEdit) return { ...lesson, contentBlocks, resources };
    const institutionIds = actor ? await this.repo.getUserInstitutionIds(actor.userId) : [];
    return {
      ...withoutAuthor(lesson),
      contentBlocks,
      resources: learnerResources(resources, { enrolled: isEnrolled, institutionIds }).map(publicLink),
    } as Awaited<ReturnType<LearningContentService['getLesson']>>;
  }

  async updateLesson(
    lessonId: string,
    dto: UpdateCourseLessonDto,
    actor: AuthenticatedUser,
  ): Promise<CourseLessonRecord & { contentBlocks: LessonContentBlockRecord[] }> {
    const lesson = await this.repo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.repo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);
    this.assertBlockPositions(dto.contentBlocks);

    const updated = await this.repo.updateLesson(lessonId, {
      title: dto.title?.trim(),
      description: dto.description !== undefined ? dto.description.trim() : undefined,
      lessonType: dto.lessonType,
      durationMinutes: dto.durationMinutes,
      isPreview: dto.isPreview,
      isMandatory: dto.isMandatory,
      learningObjectives: dto.learningObjectives,
    });

    let contentBlocks: LessonContentBlockRecord[];
    if (dto.contentBlocks) {
      const sanitizedBlocks = dto.contentBlocks.map((b) => ({
        blockType: b.blockType,
        title: b.title?.trim() ?? null,
        contentPayload: this.storage.sanitizeRichContentPayload(b.contentPayload),
        sequenceNumber: b.sequenceNumber,
        isRequired: b.isRequired ?? true,
      }));
      contentBlocks = await this.repo.replaceLessonContentBlocks(lessonId, sanitizedBlocks);
    } else {
      contentBlocks = await this.repo.listContentBlocksByLesson(lessonId);
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'UPDATE_LESSON',
      entityType: 'LESSON',
      entityId: lessonId,
    });

    return { ...updated, contentBlocks };
  }

  async deleteLesson(lessonId: string, actor: AuthenticatedUser): Promise<{ deleted: true }> {
    const lesson = await this.repo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.repo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);
    await this.repo.deleteLesson(lessonId);

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'DELETE_LESSON',
      entityType: 'LESSON',
      entityId: lessonId,
    });

    return { deleted: true };
  }

  async reorderLesson(
    lessonId: string,
    dto: ReorderEntityDto,
    actor: AuthenticatedUser,
  ): Promise<CourseLessonRecord> {
    const lesson = await this.repo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.repo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);

    const siblings = await this.repo.listLessonsByModule(lesson.moduleId);
    const others = siblings.filter((l) => l.id !== lessonId);
    const targetIdx = Math.max(0, Math.min(dto.sequenceNumber - 1, others.length));
    others.splice(targetIdx, 0, lesson);

    await this.repo.resequenceLessons(others.map((l) => l.id));
    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'REORDER_LESSON',
      entityType: 'LESSON',
      entityId: lessonId,
      details: { position: targetIdx + 1 },
    });
    return { ...lesson, sequenceNumber: targetIdx + 1 };
  }

  async initiateResourceUpload(
    dto: InitiateResourceUploadDto,
    actor: AuthenticatedUser,
  ): Promise<{ resource: LearningResourceRecord; upload: PresignedUploadResult }> {
    this.assertCanManageResources(actor);
    const upload = this.storage.createPresignedUpload({
      resourceType: dto.resourceType,
      title: dto.title,
      description: dto.description,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      fileSizeBytes: dto.fileSizeBytes,
      checksumSha256: dto.checksumSha256,
      accessLevel: dto.accessLevel,
      institutionId: dto.institutionId,
      ownerUserId: actor.userId,
    });

    const resource = await this.repo.createLearningResource({
      resourceType: dto.resourceType,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      storageKey: upload.storageKey,
      mimeType: dto.mimeType.trim(),
      fileSizeBytes: dto.fileSizeBytes,
      checksumSha256: dto.checksumSha256 ?? null,
      scanStatus: 'PENDING',
      accessLevel: dto.accessLevel ?? 'ENROLLED',
      institutionId: dto.institutionId ?? null,
      ownerUserId: actor.userId,
      status: 'DRAFT',
    });

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'INITIATE_RESOURCE_UPLOAD',
      entityType: 'RESOURCE',
      entityId: resource.id,
      details: { resourceType: dto.resourceType, mimeType: dto.mimeType },
    });

    return { resource, upload };
  }

  async uploadResourceBinary(
    storageKey: string,
    expires: number,
    signature: string,
    mimeType: string,
    buffer: Buffer,
    actor: AuthenticatedUser,
  ): Promise<{ storageKey: string; sizeBytes: number; checksumSha256: string }> {
    this.assertCanManageResources(actor);
    if (!this.isAdmin(actor) && !storageKey.startsWith(`private/learning-resources/${actor.userId}/`)) {
      throw new ForbiddenException('You are not authorized to upload to this storage key.');
    }
    this.storage.verifyUploadSignature(storageKey, expires, signature, mimeType);
    const written = await this.storage.writeObject(storageKey, buffer, mimeType);
    return { storageKey, ...written };
  }

  async completeResourceUpload(
    dto: CompleteResourceUploadDto,
    actor: AuthenticatedUser,
  ): Promise<LearningResourceRecord> {
    const resource = await this.repo.getLearningResourceById(dto.resourceId);
    if (!resource) {
      throw new NotFoundException(`Resource ${dto.resourceId} not found.`);
    }
    if (!this.isAdmin(actor) && resource.ownerUserId !== actor.userId) {
      throw new ForbiddenException('You do not own this learning resource.');
    }

    if (resource.status === 'READY' && resource.scanStatus === 'CLEAN' && !dto.scanStatus) {
      return resource;
    }

    const stored =
      dto.scanStatus !== 'INFECTED' && resource.storageKey
        ? await this.storage.statAndHashObject(resource.storageKey)
        : null;

    if (stored && resource.fileSizeBytes && stored.sizeBytes !== resource.fileSizeBytes) {
      throw new BadRequestException('Uploaded file size does not match initialized upload metadata.');
    }

    const nextScanStatus = dto.scanStatus ?? 'CLEAN';
    const nextStatus = nextScanStatus === 'INFECTED' ? 'DRAFT' : 'READY';

    const updated = await this.repo.updateLearningResource(resource.id, {
      checksumSha256: stored?.checksumSha256 ?? dto.checksumSha256 ?? resource.checksumSha256,
      durationSeconds: dto.durationSeconds ?? resource.durationSeconds,
      scanStatus: nextScanStatus,
      status: nextStatus,
    });

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'COMPLETE_RESOURCE_UPLOAD',
      entityType: 'RESOURCE',
      entityId: resource.id,
      details: { scanStatus: updated.scanStatus, status: updated.status },
    });

    return updated;
  }

  async createExternalResource(
    dto: CreateExternalResourceDto,
    actor: AuthenticatedUser,
  ): Promise<LearningResourceRecord> {
    this.assertCanManageResources(actor);
    const safeUrl = this.storage.validateSafeExternalUrl(dto.externalUrl);

    const resource = await this.repo.createLearningResource({
      resourceType: dto.resourceType,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      externalUrl: safeUrl,
      scanStatus: 'CLEAN',
      accessLevel: dto.accessLevel ?? 'ENROLLED',
      institutionId: dto.institutionId ?? null,
      ownerUserId: actor.userId,
      status: 'READY',
    });

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'CREATE_EXTERNAL_RESOURCE',
      entityType: 'RESOURCE',
      entityId: resource.id,
    });

    return resource;
  }

  async listResources(
    query: ListResourcesQueryDto,
    actor: AuthenticatedUser,
  ): Promise<LearningResourceRecord[]> {
    this.assertCanManageResources(actor);
    return this.repo.listLearningResources({
      ownerUserId: this.isAdmin(actor) ? undefined : actor.userId,
      resourceType: query.resourceType,
      scanStatus: query.scanStatus,
      search: query.search,
    });
  }

  async getResource(
    resourceId: string,
    actor: AuthenticatedUser,
  ): Promise<LearningResourceRecord & { signedDownload?: SignedDownloadResult }> {
    const resource = await this.repo.getLearningResourceById(resourceId);
    if (!resource || resource.status === 'DELETED') {
      throw new NotFoundException(`Resource ${resourceId} not found.`);
    }

    await this.assertCanAccessResource(resource, actor);

    if (resource.storageKey) {
      if (resource.scanStatus !== 'CLEAN') {
        throw new ForbiddenException(
          `Resource is not available for download (scanStatus: ${resource.scanStatus}).`,
        );
      }
      if (isSubmissionKey(resource.storageKey)) {
        const signed = await this.signedSubmissionDownload(resource);
        return { ...resource, signedDownload: signed };
      }
      const signedDownload = this.storage.createSignedDownloadUrl(
        resource.id,
        resource.storageKey,
        resource.mimeType,
        resource.scanStatus,
      );
      return { ...resource, signedDownload };
    }

    return resource;
  }

  async updateResource(
    resourceId: string,
    dto: UpdateLearningResourceDto,
    actor: AuthenticatedUser,
  ): Promise<LearningResourceRecord> {
    const resource = await this.repo.getLearningResourceById(resourceId);
    if (!resource) {
      throw new NotFoundException(`Resource ${resourceId} not found.`);
    }
    if (!this.isAdmin(actor) && resource.ownerUserId !== actor.userId) {
      throw new ForbiddenException('You do not own this learning resource.');
    }

    const safeUrl = dto.externalUrl ? this.storage.validateSafeExternalUrl(dto.externalUrl) : undefined;
    return this.repo.updateLearningResource(resourceId, {
      title: dto.title?.trim(),
      description: dto.description !== undefined ? dto.description.trim() : undefined,
      externalUrl: safeUrl,
      accessLevel: dto.accessLevel,
      scanStatus: this.isAdmin(actor) ? dto.scanStatus : undefined,
      status: dto.status,
    });
  }

  /** A student's submission file lives in private Supabase Storage: the caller is sent to a short-lived signed address. */
  async resolveSignedRedirect(resourceId: string, actor: AuthenticatedUser): Promise<string | null> {
    const resource = await this.getResource(resourceId, actor);
    return resource.storageKey && isSubmissionKey(resource.storageKey) ? (resource.signedDownload?.downloadUrl ?? null) : null;
  }

  private async signedSubmissionDownload(resource: LearningResourceRecord): Promise<SignedDownloadResult> {
    if (!this.objects || !this.objects.isConfigured()) {
      throw new ServiceUnavailableException('File storage is not available right now. Please try again later.');
    }
    const name = (resource.storageKey ?? '').split('/').pop()!.replace(/^[0-9a-f-]{36}-/i, '') || resource.title;
    const signed = await this.objects.createSignedDownload(resource.storageKey!, name, SUBMISSION_DOWNLOAD_TTL_SECONDS);
    return { resourceId: resource.id, downloadUrl: signed.downloadUrl, expiresAt: signed.expiresAt, mimeType: resource.mimeType, scanStatus: resource.scanStatus };
  }

  async downloadResourceFile(
    resourceId: string,
    actor: AuthenticatedUser,
    expires?: number,
    signature?: string,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const resource = await this.getResource(resourceId, actor);
    if (!resource.storageKey) {
      throw new BadRequestException('External link resources do not have a stored file.');
    }
    if (expires !== undefined && signature) {
      this.storage.verifyDownloadSignature(resource.storageKey, expires, signature);
    }
    let buffer: Buffer;
    try {
      buffer = await this.storage.readObjectBuffer(resource.storageKey);
    } catch {
      throw new NotFoundException('Stored file could not be found.');
    }
    const rawKeyName = resource.storageKey.split('/').pop() ?? resource.title;
    const fileName = rawKeyName.replace(/^[0-9a-f-]{36}-/i, '') || resource.title;
    return {
      buffer,
      mimeType: resource.mimeType || 'application/octet-stream',
      fileName,
    };
  }

  async deleteResource(resourceId: string, actor: AuthenticatedUser): Promise<{ id: string; status: string }> {
    const resource = await this.repo.getLearningResourceById(resourceId);
    if (!resource || resource.status === 'DELETED') {
      throw new NotFoundException(`Resource ${resourceId} not found.`);
    }
    if (!this.isAdmin(actor) && resource.ownerUserId !== actor.userId) {
      throw new ForbiddenException('You do not own this learning resource.');
    }

    await this.repo.updateLearningResource(resourceId, { status: 'DELETED' });
    if (resource.storageKey) {
      await this.storage.deleteObject(resource.storageKey);
    }
    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'DELETE_RESOURCE',
      entityType: 'RESOURCE',
      entityId: resourceId,
    });
    return { id: resourceId, status: 'DELETED' };
  }

  async attachResourceToLesson(
    lessonId: string,
    dto: AttachResourceToLessonDto,
    actor: AuthenticatedUser,
  ): Promise<LessonResourceLinkRecord> {
    const lesson = await this.repo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.repo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);

    const resource = await this.repo.getLearningResourceById(dto.resourceId);
    // Attaching a file shares it, so it has to be yours to share. Another's looks like a missing one.
    if (
      !resource ||
      resource.status === 'DELETED' ||
      (!this.isAdmin(actor) && resource.ownerUserId !== actor.userId)
    ) {
      throw new NotFoundException(`Resource ${dto.resourceId} not found.`);
    }
    if (resource.scanStatus === 'INFECTED' || resource.scanStatus === 'FAILED') {
      throw new BadRequestException(
        `Cannot attach resource with scan status ${resource.scanStatus}.`,
      );
    }

    const link = await this.repo.attachResourceToLesson({
      lessonId,
      resourceId: resource.id,
      displayOrder: dto.displayOrder ?? 1,
      isDownloadable: dto.isDownloadable ?? false,
    });

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'ATTACH_RESOURCE_TO_LESSON',
      entityType: 'LESSON',
      entityId: lessonId,
      details: { resourceId: resource.id },
    });

    return link;
  }

  async detachResourceFromLesson(
    lessonId: string,
    resourceId: string,
    actor: AuthenticatedUser,
  ): Promise<{ detached: true }> {
    const lesson = await this.repo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.repo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }
    await this.assertCanEditCourse(mod.courseId, actor);
    await this.assertVersionEditable(mod.courseVersionId);

    await this.repo.detachResourceFromLesson(lessonId, resourceId);
    return { detached: true };
  }

  async submitForReview(
    contentId: string,
    dto: SubmitContentReviewDto,
    actor: AuthenticatedUser,
  ): Promise<ContentPublicationReviewRecord> {
    this.assertCanManageResources(actor);
    if (dto.contentType === 'VERSION') {
      const version = await this.repo.getCourseVersionById(contentId);
      if (!version) throw new NotFoundException(`Version ${contentId} not found.`);
      await this.assertCanEditCourse(version.courseId, actor);
      if (version.status === 'PUBLISHED' || version.status === 'ARCHIVED') {
        throw new ConflictException('Published or archived versions cannot be submitted for review.');
      }
      if (version.status === 'IN_REVIEW') {
        throw new ConflictException('This version is already waiting for review.');
      }
      await this.repo.updateCourseVersionStatus(version.id, 'IN_REVIEW');
    } else {
      await this.assertOwnContent(dto.contentType, contentId, actor);
    }

    const review = await this.repo.createPublicationReview({
      contentType: dto.contentType,
      contentId,
      courseVersionId: dto.courseVersionId ?? (dto.contentType === 'VERSION' ? contentId : null),
      submittedBy: actor.userId,
      decision: 'PENDING',
      reviewNotes: dto.notes ?? null,
    });

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'SUBMIT_CONTENT_REVIEW',
      entityType: dto.contentType,
      entityId: contentId,
      details: { reviewId: review.id },
    });

    return review;
  }

  async approveContent(
    contentId: string,
    dto: DecideContentReviewDto,
    actor: AuthenticatedUser,
  ): Promise<ContentPublicationReviewRecord> {
    this.assertAdmin(actor);
    const reviews = await this.repo.listPublicationReviews({ contentId, decision: 'PENDING' });
    const latest = reviews[0];
    if (!latest) {
      throw new NotFoundException(`No pending review found for content ${contentId}.`);
    }
    if (latest.submittedBy === actor.userId) {
      throw new ForbiddenException('Submitters cannot approve their own course submission.');
    }

    const updated = await this.repo.updatePublicationReview(latest.id, {
      reviewedBy: actor.userId,
      decision: 'APPROVED',
      reviewNotes: dto.reviewNotes ?? latest.reviewNotes,
      reviewedAt: new Date(),
    });

    if (latest.contentType === 'VERSION') {
      await this.repo.updateCourseVersionStatus(contentId, 'APPROVED');
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'APPROVE_CONTENT',
      entityType: latest.contentType,
      entityId: contentId,
      details: { reviewId: updated.id },
    });

    return updated;
  }

  async rejectContent(
    contentId: string,
    dto: DecideContentReviewDto,
    actor: AuthenticatedUser,
  ): Promise<ContentPublicationReviewRecord> {
    this.assertAdmin(actor);
    const reviews = await this.repo.listPublicationReviews({ contentId, decision: 'PENDING' });
    const latest = reviews[0];
    if (!latest) {
      throw new NotFoundException(`No pending review found for content ${contentId}.`);
    }
    if (latest.submittedBy === actor.userId) {
      throw new ForbiddenException('Submitters cannot review their own course submission.');
    }

    const updated = await this.repo.updatePublicationReview(latest.id, {
      reviewedBy: actor.userId,
      decision: 'REJECTED',
      reviewNotes: dto.reviewNotes ?? 'Rejected during academic review.',
      reviewedAt: new Date(),
    });

    if (latest.contentType === 'VERSION') {
      await this.repo.updateCourseVersionStatus(contentId, 'DRAFT');
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'REJECT_CONTENT',
      entityType: latest.contentType,
      entityId: contentId,
      details: { reviewId: updated.id, reviewNotes: updated.reviewNotes },
    });

    return updated;
  }

  async publishCourseVersion(
    courseId: string,
    versionId: string,
    dto: PublishVersionDto,
    actor: AuthenticatedUser,
  ): Promise<CourseVersionRecord> {
    this.assertAdmin(actor);
    const version = await this.repo.getCourseVersionById(versionId);
    if (!version || version.courseId !== courseId) {
      throw new NotFoundException(`Version ${versionId} not found for course ${courseId}.`);
    }
    if (version.status === 'PUBLISHED') {
      throw new ConflictException('Course version is already published.');
    }
    // Approval and publication are separate steps: only an approved version can be published.
    if (version.status !== 'APPROVED') {
      throw new ConflictException(`Only an approved course version can be published; this one is ${version.status}.`);
    }

    const modules = await this.repo.listModulesByVersion(versionId);
    if (modules.length === 0) {
      throw new BadRequestException('Cannot publish a course version without at least one module.');
    }

    let totalLessons = 0;
    for (const mod of modules) {
      const lessons = await this.repo.listLessonsByModule(mod.id);
      totalLessons += lessons.length;
      for (const lesson of lessons) {
        const links = await this.repo.listLessonResourceLinks(lesson.id);
        for (const link of links) {
          if (link.resource && link.resource.scanStatus !== 'CLEAN') {
            throw new BadRequestException(
              `Cannot publish version: attached resource "${link.resource.title}" has scanStatus ${link.resource.scanStatus}.`,
            );
          }
        }
      }
    }
    if (totalLessons === 0) {
      throw new BadRequestException('Cannot publish a course version without at least one lesson.');
    }

    const published = await this.repo.updateCourseVersionStatus(versionId, 'PUBLISHED', new Date());
    // Exactly one version is live. The one students were reading is retired, not deleted, so its history and progress stay.
    for (const previous of await this.repo.listCourseVersions(courseId)) {
      if (previous.id !== versionId && previous.status === 'PUBLISHED') {
        await this.repo.updateCourseVersionStatus(previous.id, 'ARCHIVED');
        await this.repo.appendAuditLog({
          actorUserId: actor.userId,
          actionType: 'ARCHIVE_COURSE_VERSION',
          entityType: 'VERSION',
          entityId: previous.id,
          details: { courseId, reason: 'superseded', supersededBy: versionId },
        });
      }
    }

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'PUBLISH_COURSE_VERSION',
      entityType: 'VERSION',
      entityId: versionId,
      details: { courseId, releaseNotes: dto.releaseNotes ?? null },
    });

    return published;
  }

  async archiveCourseVersion(
    courseId: string,
    versionId: string,
    actor: AuthenticatedUser,
  ): Promise<CourseVersionRecord> {
    this.assertAdmin(actor);
    const version = await this.repo.getCourseVersionById(versionId);
    if (!version || version.courseId !== courseId) {
      throw new NotFoundException(`Version ${versionId} not found for course ${courseId}.`);
    }

    const archived = await this.repo.updateCourseVersionStatus(versionId, 'ARCHIVED');

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'ARCHIVE_COURSE_VERSION',
      entityType: 'VERSION',
      entityId: versionId,
      details: { courseId },
    });

    return archived;
  }

  async listReviews(
    decision: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<ContentPublicationReviewRecord[]> {
    this.assertAdmin(actor);
    return this.repo.listPublicationReviews({ decision });
  }

  async listAuditLogs(
    entityType: string | undefined,
    entityId: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<ContentAuditLogRecord[]> {
    this.assertAdmin(actor);
    return this.repo.listAuditLogs({ entityType, entityId, limit: 100 });
  }

  /** Block positions are unique within a lesson; a repeat would be a database error, so refuse it up front. */
  private assertBlockPositions(blocks?: { sequenceNumber: number }[]): void {
    if (!blocks) return;
    if (new Set(blocks.map((b) => b.sequenceNumber)).size !== blocks.length) {
      throw new BadRequestException('Each content block needs its own position (sequenceNumber).');
    }
  }

  private isAdmin(actor?: AuthenticatedUser | null): boolean {
    if (!actor) return false;
    return actor.roles.some((r) => ADMIN_ROLES.has(r));
  }

  private assertAdmin(actor: AuthenticatedUser): void {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenException('Administrative or Academic Manager role is required.');
    }
  }

  private assertCanManageResources(actor: AuthenticatedUser): void {
    const allowed = this.isAdmin(actor) || actor.roles.includes('TUTOR') || actor.roles.includes('TEACHER');
    if (!allowed) {
      throw new ForbiddenException('Tutor, Teacher, or Admin role is required to manage resources.');
    }
  }

  private async assertCanViewCourseMetadata(
    course: CourseCatalogueItem,
    actor?: AuthenticatedUser | null,
  ): Promise<void> {
    if (this.isAdmin(actor)) return;
    if (actor && (await this.repo.isTutorAssignedToCourse(actor.userId, course.id))) {
      return;
    }
    if (course.institutionId) {
      const userInstitutions = actor ? await this.repo.getUserInstitutionIds(actor.userId) : [];
      if (!userInstitutions.includes(course.institutionId)) {
        throw new ForbiddenException('You do not have access to this institution course.');
      }
    }
    if (course.status === 'PUBLISHED') return;
    // Unpublishing or archiving hides a course from the public; learners already enrolled keep it.
    if (actor && (await this.repo.isUserEnrolledInCourse(actor.userId, course.id))) return;
    throw new ForbiddenException('Unpublished courses are not visible in the catalogue.');
  }

  /** A module or lesson must belong to a course the actor may edit; a file must be their own. */
  private async assertOwnContent(
    contentType: 'MODULE' | 'LESSON' | 'RESOURCE',
    contentId: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    if (contentType === 'RESOURCE') {
      const resource = await this.repo.getLearningResourceById(contentId);
      if (!resource || (!this.isAdmin(actor) && resource.ownerUserId !== actor.userId)) {
        throw new NotFoundException(`Resource ${contentId} not found.`);
      }
      return;
    }
    const lesson = contentType === 'LESSON' ? await this.repo.getLessonById(contentId) : null;
    const moduleId = contentType === 'LESSON' ? lesson?.moduleId : contentId;
    const mod = moduleId ? await this.repo.getModuleById(moduleId) : null;
    if (!mod?.courseId) throw new NotFoundException(`Content ${contentId} not found.`);
    await this.assertCanEditCourse(mod.courseId, actor);
  }

  private async assertCanEditCourse(courseId: string, actor: AuthenticatedUser): Promise<void> {
    if (this.isAdmin(actor)) return;
    const isTutor = await this.repo.isTutorAssignedToCourse(actor.userId, courseId);
    if (!isTutor) {
      throw new ForbiddenException('Only assigned tutors or academic administrators can edit this course.');
    }
  }

  private async resolveEditableVersion(
    courseId: string,
    requestedVersionId: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<CourseVersionRecord> {
    if (requestedVersionId) {
      const v = await this.repo.getCourseVersionById(requestedVersionId);
      if (!v || v.courseId !== courseId) {
        throw new NotFoundException(`Version ${requestedVersionId} not found for course ${courseId}.`);
      }
      await this.assertVersionEditable(v.id);
      return v;
    }

    const versions = await this.repo.listCourseVersions(courseId);
    const editable = versions.find((v) => v.status === 'DRAFT');
    if (editable) return editable;

    if (versions.some((v) => v.status === 'PUBLISHED' || v.status === 'IN_REVIEW')) {
      throw new ConflictException(
        'Published or in-review course versions are immutable. Create a new draft version first.',
      );
    }

    return this.repo.createCourseVersion({
      courseId,
      versionNumber: 1,
      changeSummary: 'Initial draft version',
      status: 'DRAFT',
      createdBy: actor.userId,
    });
  }

  private async assertVersionEditable(versionId: string): Promise<void> {
    const version = await this.repo.getCourseVersionById(versionId);
    if (!version) {
      throw new NotFoundException(`Course version ${versionId} not found.`);
    }
    if (version.status === 'PUBLISHED' || version.status === 'ARCHIVED') {
      throw new ConflictException(
        `Course version ${version.versionNumber} is ${version.status} and immutable. Create a new draft version to make edits.`,
      );
    }
    // What a reviewer is looking at, or has approved, must not change underneath them.
    if (version.status === 'IN_REVIEW' || version.status === 'APPROVED') {
      throw new ConflictException(
        `Course version ${version.versionNumber} is ${version.status === 'IN_REVIEW' ? 'waiting for review' : 'approved'} and cannot be edited. Ask the reviewer to request changes first.`,
      );
    }
  }

  private async assertCanAccessResource(
    resource: LearningResourceRecord,
    actor: AuthenticatedUser,
  ): Promise<void> {
    if (this.isAdmin(actor) || resource.ownerUserId === actor.userId) return;

    if (resource.institutionId) {
      const userInstitutions = await this.repo.getUserInstitutionIds(actor.userId);
      if (!userInstitutions.includes(resource.institutionId)) {
        throw new ForbiddenException('You do not belong to the owning institution for this resource.');
      }
    }

    if (resource.accessLevel === 'ADMIN_ONLY') {
      throw new ForbiddenException('Resource is restricted to administrators.');
    }
    if (
      resource.accessLevel === 'TUTOR_ONLY' &&
      !actor.roles.includes('TUTOR') &&
      !actor.roles.includes('TEACHER')
    ) {
      throw new ForbiddenException('Resource is restricted to tutors and teachers.');
    }

    if (!(await this.isSharedWith(resource, actor))) {
      throw new ForbiddenException('You do not have access to this file.');
    }
  }

  /**
   * A file that is not yours is readable only through something that shares it with you.
   * Knowing its ID is not enough.
   */
  private async isSharedWith(
    resource: LearningResourceRecord,
    actor: AuthenticatedUser,
  ): Promise<boolean> {
    const grants = await this.repo.getResourceGrants(resource.id, resource.ownerUserId, actor.userId);
    const teaches = async (courseIds: string[]) => {
      for (const courseId of courseIds) {
        if (await this.repo.isTutorAssignedToCourse(actor.userId, courseId)) return true;
      }
      return false;
    };

    // Work a student handed in is for whoever teaches that course, however else it is linked.
    if (grants.submittedForCourseIds.length > 0) return teaches(grants.submittedForCourseIds);

    if (grants.handoutTargetsUser) return true;
    for (const courseId of grants.publishedLessonCourseIds) {
      if (await this.repo.isUserEnrolledInCourse(actor.userId, courseId)) return true;
    }
    return teaches([...grants.lessonCourseIds, ...grants.handoutCourseIds]);
  }
}
