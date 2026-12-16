export type ContentStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'ARCHIVED';

export type LessonType =
  | 'VIDEO'
  | 'TEXT'
  | 'DOCUMENT'
  | 'AUDIO'
  | 'INTERACTIVE'
  | 'PRACTICE'
  | 'MIXED';

/** Exactly the block types the database CHECK constraint (migration 0024) accepts. */
export type ContentBlockType =
  | 'TEXT'
  | 'VIDEO'
  | 'AUDIO'
  | 'PDF'
  | 'DOCUMENT'
  | 'PRESENTATION'
  | 'IMAGE'
  | 'EXTERNAL_LINK'
  | 'DOWNLOADABLE'
  | 'INTERACTIVE';

export type ResourceType =
  | 'VIDEO'
  | 'AUDIO'
  | 'PDF'
  | 'SLIDES'
  | 'WORKSHEET'
  | 'IMAGE'
  | 'REFERENCE_LINK'
  | 'CODE_ARCHIVE'
  | 'DATASET';

export type ScanStatus = 'PENDING' | 'CLEAN' | 'INFECTED' | 'FAILED';

export type ResourceAccessLevel =
  | 'PUBLIC_PREVIEW'
  | 'ENROLLED'
  | 'TUTOR_ONLY'
  | 'ADMIN_ONLY'
  | 'INSTITUTION_ONLY';

export type ReviewDecision = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED';

export type ReviewContentType = 'VERSION' | 'MODULE' | 'LESSON' | 'RESOURCE';

export type CourseAccessType = 'PUBLIC' | 'ENROLLED' | 'INSTITUTION' | 'SUBSCRIPTION' | 'PRIVATE';

export interface CourseCatalogueItem {
  id: string;
  courseCode: string;
  courseName: string;
  shortDescription: string | null;
  difficultyLevel: string;
  languageCode: string;
  estimatedHours: number;
  status: string;
  institutionId: string | null;
  subjectId: string;
  subjectName: string | null;
  pathwayId: string | null;
  pathwayName: string | null;
  curriculumId: string | null;
  curriculumName: string | null;
  educationLevelId: string | null;
  educationLevelName: string | null;
  countryId: string | null;
  countryName: string | null;
  publishedVersionId: string | null;
  publishedVersionNumber: number | null;
  moduleCount: number;
  lessonCount: number;
  previewLessonCount: number;
  /** On a course's own record only. The title is null when the required course is not published. */
  prerequisites?: { id: string; title: string | null }[];
  thumbnailUrl?: string | null;
  assignedTutorIds?: string[];
}

export interface CourseCatalogueFilter {
  search?: string;
  countryId?: string;
  curriculumId?: string;
  pathwayId?: string;
  educationLevelId?: string;
  subjectId?: string;
  languageCode?: string;
  difficultyLevel?: string;
  tutorId?: string;
  sort?: 'newest' | 'title' | 'shortest';
  status?: string;
  institutionId?: string;
  includeUnpublished?: boolean;
  page?: number;
  limit?: number;
}

export interface CourseVersionRecord {
  id: string;
  courseId: string;
  versionNumber: number;
  changeSummary: string | null;
  status: string;
  publishedAt: Date | null;
  createdBy: string | null;
  createdAt: Date;
}

export interface CourseModuleRecord {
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
}

export interface CourseLessonRecord {
  id: string;
  moduleId: string;
  title: string;
  description: string | null;
  lessonType: string;
  sequenceNumber: number;
  durationMinutes: number;
  isPreview: boolean;
  isMandatory: boolean;
  learningObjectives: string[];
  status: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface LessonContentBlockRecord {
  id: string;
  lessonId: string;
  blockType: string;
  title: string | null;
  contentPayload: Record<string, unknown>;
  sequenceNumber: number;
  isRequired: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface LearningResourceRecord {
  id: string;
  resourceType: string;
  title: string;
  description: string | null;
  storageKey: string | null;
  externalUrl: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  checksumSha256: string | null;
  durationSeconds: number | null;
  scanStatus: string;
  accessLevel: string;
  institutionId: string | null;
  ownerUserId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface LessonResourceLinkRecord {
  id: string;
  lessonId: string;
  resourceId: string;
  displayOrder: number;
  isDownloadable: boolean;
  createdAt: Date;
  resource?: LearningResourceRecord;
}

export interface ContentPublicationReviewRecord {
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
}

export interface ContentAccessRuleRecord {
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
}

export interface ContentAuditLogRecord {
  id: string;
  actorUserId: string;
  actionType: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface CourseContentTree {
  course: CourseCatalogueItem;
  version: CourseVersionRecord;
  accessRule: ContentAccessRuleRecord | null;
  modules: Array<
    CourseModuleRecord & {
      lessons: Array<
        CourseLessonRecord & {
          contentBlocks?: LessonContentBlockRecord[];
          resources?: LessonResourceLinkRecord[];
        }
      >;
    }
  >;
}

export interface InitiateUploadInput {
  resourceType: ResourceType;
  title: string;
  description?: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  checksumSha256?: string;
  accessLevel?: ResourceAccessLevel;
  institutionId?: string;
  ownerUserId: string;
}

export interface PresignedUploadResult {
  uploadSessionId: string;
  storageKey: string;
  uploadUrl: string;
  expiresAt: string;
  requiredHeaders: Record<string, string>;
}

export interface SignedDownloadResult {
  resourceId: string;
  downloadUrl: string;
  expiresAt: string;
  mimeType: string | null;
  scanStatus: string;
}

export interface LearningContentRepository {
  // Catalogue & Courses
  listCatalogueCourses(filter: CourseCatalogueFilter): Promise<{ items: CourseCatalogueItem[]; total: number }>;
  /** Language codes that have at least one published course. */
  listPublishedLanguages(): Promise<string[]>;
  getCourseCatalogueItem(courseId: string): Promise<CourseCatalogueItem | null>;
  /** Several courses in a fixed number of queries; courses that do not exist are left out. */
  getCourseCatalogueItems(courseIds: string[]): Promise<CourseCatalogueItem[]>;
  /** Count of mandatory lessons per course version, in two queries however many versions are asked for. */
  countRequiredLessonsByVersion(versionIds: string[]): Promise<Map<string, number>>;
  isUserEnrolledInCourse(userId: string, courseId: string): Promise<boolean>;
  /** Which of these users are enrolled in the course (same statuses as `isUserEnrolledInCourse`), in one query. */
  listEnrolledUserIds(userIds: string[], courseId: string): Promise<string[]>;
  isTutorAssignedToCourse(userId: string, courseId: string): Promise<boolean>;
  /** Every course the tutor teaches, by the same rule as `isTutorAssignedToCourse`, in one query. */
  listTutorCourseIds(userId: string): Promise<string[]>;
  getUserInstitutionIds(userId: string): Promise<string[]>;

  // Versions
  listCourseVersions(courseId: string): Promise<CourseVersionRecord[]>;
  getCourseVersionById(versionId: string): Promise<CourseVersionRecord | null>;
  createCourseVersion(input: {
    courseId: string;
    versionNumber: number;
    changeSummary?: string;
    status: ContentStatus;
    createdBy: string;
  }): Promise<CourseVersionRecord>;
  updateCourseVersionStatus(
    versionId: string,
    status: ContentStatus,
    publishedAt?: Date | null,
  ): Promise<CourseVersionRecord>;

  // Modules
  createModule(input: {
    courseId: string;
    courseVersionId: string;
    title: string;
    description?: string | null;
    academicUnitId?: string | null;
    sequenceNumber: number;
    estimatedDurationMinutes: number;
    status: ContentStatus;
    createdBy: string;
  }): Promise<CourseModuleRecord>;
  listModulesByVersion(versionId: string): Promise<CourseModuleRecord[]>;
  getModuleById(moduleId: string): Promise<CourseModuleRecord | null>;
  updateModule(
    moduleId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      academicUnitId: string | null;
      sequenceNumber: number;
      estimatedDurationMinutes: number;
      status: ContentStatus;
    }>,
  ): Promise<CourseModuleRecord>;
  deleteModule(moduleId: string): Promise<void>;

  // Lessons
  createLesson(input: {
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
  }): Promise<CourseLessonRecord>;
  listLessonsByModule(moduleId: string): Promise<CourseLessonRecord[]>;
  /** The lessons of several modules in one query, each list in lesson order, keyed by module id. */
  listLessonsByModules(moduleIds: string[]): Promise<Map<string, CourseLessonRecord[]>>;
  getLessonById(lessonId: string): Promise<CourseLessonRecord | null>;
  updateLesson(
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
  ): Promise<CourseLessonRecord>;
  deleteLesson(lessonId: string): Promise<void>;

  // Content Blocks
  replaceLessonContentBlocks(
    lessonId: string,
    blocks: Array<{
      blockType: ContentBlockType;
      title?: string | null;
      contentPayload: Record<string, unknown>;
      sequenceNumber: number;
      isRequired: boolean;
    }>,
  ): Promise<LessonContentBlockRecord[]>;
  listContentBlocksByLesson(lessonId: string): Promise<LessonContentBlockRecord[]>;
  /** The content blocks of several lessons in one query, keyed by lesson id. */
  listContentBlocksByLessons(lessonIds: string[]): Promise<Map<string, LessonContentBlockRecord[]>>;

  // Resources
  createLearningResource(input: {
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
  }): Promise<LearningResourceRecord>;
  listLearningResources(filter: {
    ownerUserId?: string;
    resourceType?: string;
    scanStatus?: string;
    institutionId?: string;
    search?: string;
  }): Promise<LearningResourceRecord[]>;
  getLearningResourceById(resourceId: string): Promise<LearningResourceRecord | null>;
  /** Everything that could let someone other than the owner read this file. */
  getResourceGrants(resourceId: string, ownerUserId: string, userId: string): Promise<ResourceGrants>;
  updateLearningResource(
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
  ): Promise<LearningResourceRecord>;
  attachResourceToLesson(input: {
    lessonId: string;
    resourceId: string;
    displayOrder: number;
    isDownloadable: boolean;
  }): Promise<LessonResourceLinkRecord>;
  listLessonResourceLinks(lessonId: string): Promise<LessonResourceLinkRecord[]>;
  /** The resource links of several lessons in one query, keyed by lesson id. */
  listLessonResourceLinksByLessons(lessonIds: string[]): Promise<Map<string, LessonResourceLinkRecord[]>>;
  detachResourceFromLesson(lessonId: string, resourceId: string): Promise<void>;

  // Reviews, Access Rules & Audit Logs
  createPublicationReview(input: {
    contentType: ReviewContentType;
    contentId: string;
    courseVersionId?: string | null;
    submittedBy: string;
    decision: ReviewDecision;
    reviewNotes?: string | null;
  }): Promise<ContentPublicationReviewRecord>;
  listPublicationReviews(filter: {
    contentType?: string;
    contentId?: string;
    decision?: string;
  }): Promise<ContentPublicationReviewRecord[]>;
  updatePublicationReview(
    reviewId: string,
    patch: {
      reviewedBy: string;
      decision: ReviewDecision;
      reviewNotes?: string | null;
      reviewedAt: Date;
    },
  ): Promise<ContentPublicationReviewRecord>;

  getAccessRule(courseId: string, courseVersionId?: string | null): Promise<ContentAccessRuleRecord | null>;
  /** Puts a module's lessons in the given order, all at once. */
  resequenceLessons(lessonIds: string[]): Promise<void>;
  upsertAccessRule(input: {
    courseId: string;
    courseVersionId?: string | null;
    accessType: CourseAccessType;
    institutionId?: string | null;
    requiresEnrolment: boolean;
    allowPreviewLessons: boolean;
    allowDownloads: boolean;
  }): Promise<ContentAccessRuleRecord>;

  appendAuditLog(input: {
    actorUserId: string;
    actionType: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): Promise<ContentAuditLogRecord>;
  listAuditLogs(filter: { entityType?: string; entityId?: string; limit?: number }): Promise<ContentAuditLogRecord[]>;
}

export interface ResourceGrants {
  /** Courses where the owner handed this file in as their own assignment work. */
  submittedForCourseIds: string[];
  lessonCourseIds: string[];
  publishedLessonCourseIds: string[];
  handoutCourseIds: string[];
  /** A published assignment that targets the user hands this file out. */
  handoutTargetsUser: boolean;
}
