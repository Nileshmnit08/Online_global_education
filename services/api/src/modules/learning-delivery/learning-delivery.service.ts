import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  CourseLessonRecord,
  CourseModuleRecord,
  CourseVersionRecord,
  LearningContentRepository,
} from '../learning-content/interfaces/learning-content.interfaces';
import { LEARNING_CONTENT_REPOSITORY } from '../learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../learning-content/storage/private-object-storage.adapter';
import { DefaultVideoProviderAdapter } from './adapters/default-video-provider.adapter';
import {
  CompleteLessonDto,
  HeartbeatLessonDto,
  StartLessonDto,
  SyncProgressBatchDto,
} from './dto/learning-delivery.dto';
import {
  LearningCourseDashboardItem,
  LearningDeliveryRepository,
  ProgressStatus,
  StudentCourseProgressRecord,
  StudentLearningEventRecord,
  StudentLessonProgressRecord,
  StudentModuleProgressRecord,
} from './interfaces/learning-delivery.interfaces';
import { VideoPlaybackDescriptor } from './interfaces/video-provider.interface';
import { learnerResources, publicLink, withoutAuthor } from '../learning-content/learner-view';

export const LEARNING_DELIVERY_REPOSITORY = 'LEARNING_DELIVERY_REPOSITORY';

const MAX_HEARTBEAT_DELTA_SECONDS = 60;
const WATCH_CLOCK_TOLERANCE_SECONDS = 5;
const VIDEO_COMPLETION_THRESHOLD_RATIO = 0.8;

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'ACADEMIC_MANAGER',
  'CONTENT_MANAGER',
  'INSTITUTION_ADMIN',
]);

@Injectable()
export class LearningDeliveryService {
  constructor(
    @Inject(LEARNING_DELIVERY_REPOSITORY)
    private readonly deliveryRepo: LearningDeliveryRepository,
    @Inject(LEARNING_CONTENT_REPOSITORY)
    private readonly contentRepo: LearningContentRepository,
    private readonly storage: PrivateObjectStorageAdapter,
    private readonly videoProvider: DefaultVideoProviderAdapter,
  ) {}

  async listEnrolledCourses(actor: AuthenticatedUser): Promise<LearningCourseDashboardItem[]> {
    const enrolledCourseIds = await this.deliveryRepo.listEnrolledCourseIds(actor.userId);
    const progressRows = await this.deliveryRepo.listCourseProgressByStudent(actor.userId);
    // Progress is kept per version: after a course is republished, older rows no longer apply.
    const progressByVersion = new Map(progressRows.map((p) => [p.courseVersionId, p]));

    // Every course and its mandatory-lesson count in a fixed number of queries. This used to ask for each
    // course in turn (several queries each), which took seconds for a student with a handful of courses.
    const catalogue = await this.contentRepo.getCourseCatalogueItems(enrolledCourseIds);
    const versionIds = catalogue.flatMap((c) => (c.publishedVersionId ? [c.publishedVersionId] : []));
    const requiredByVersion = await this.contentRepo.countRequiredLessonsByVersion(versionIds);

    const items: LearningCourseDashboardItem[] = [];
    for (const course of catalogue) {
      if (!course.publishedVersionId) continue;
      const requiredCount = requiredByVersion.get(course.publishedVersionId) ?? 0;
      const existingProgress = progressByVersion.get(course.publishedVersionId);

      items.push({
        courseId: course.id,
        courseCode: course.courseCode,
        courseName: course.courseName,
        shortDescription: course.shortDescription,
        languageCode: course.languageCode,
        difficultyLevel: course.difficultyLevel,
        // Already loaded with the course; lets the student pages show subject and level without a request per course.
        subjectName: course.subjectName,
        educationLevelName: course.educationLevelName,
        estimatedHours: course.estimatedHours,
        totalModules: course.moduleCount,
        totalRequiredLessons: existingProgress?.totalRequiredLessons ?? requiredCount,
        completedLessons: existingProgress?.completedLessons ?? 0,
        progressPercentage: existingProgress?.progressPercentage ?? 0,
        courseStatus: existingProgress?.courseStatus ?? 'NOT_STARTED',
        lastAccessedLessonId: existingProgress?.lastAccessedLessonId ?? null,
        lastAccessedAt: existingProgress?.lastAccessedAt ?? null,
      });
    }

    return items.sort((a, b) => {
      const ta = a.lastAccessedAt ? a.lastAccessedAt.getTime() : 0;
      const tb = b.lastAccessedAt ? b.lastAccessedAt.getTime() : 0;
      return tb - ta;
    });
  }

  async getCourseLearningOverview(courseId: string, actor: AuthenticatedUser) {
    const { course, version } = await this.assertEnrolledPublishedCourse(courseId, actor);
    const outline = await this.getCourseOutline(courseId, actor);
    const courseProgress = await this.deliveryRepo.getCourseProgress(
      actor.userId,
      course.id,
      version.id,
    );
    return {
      course,
      version,
      progress: courseProgress,
      modules: outline.modules,
    };
  }

  async getCourseOutline(courseId: string, actor: AuthenticatedUser) {
    const { course, version } = await this.assertEnrolledPublishedCourse(courseId, actor);
    const modules = await this.contentRepo.listModulesByVersion(version.id);
    const moduleIds = modules.map((m) => m.id);
    const allLessons = (
      await Promise.all(modules.map((m) => this.contentRepo.listLessonsByModule(m.id)))
    ).flat();
    const lessonIds = allLessons.map((l) => l.id);

    const [moduleProgressList, lessonProgressList] = await Promise.all([
      this.deliveryRepo.listModuleProgressByModules(actor.userId, moduleIds),
      this.deliveryRepo.listLessonProgressByLessons(actor.userId, lessonIds),
    ]);

    const modProgMap = new Map(moduleProgressList.map((mp) => [mp.moduleId, mp]));
    const lesProgMap = new Map(lessonProgressList.map((lp) => [lp.lessonId, lp]));

    const enrichedModules = modules.map((mod) => {
      const modLessons = allLessons
        .filter((l) => l.moduleId === mod.id)
        .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
        .map((lesson) => ({
          ...lesson,
          progress: lesProgMap.get(lesson.id) ?? null,
        }));
      return {
        ...mod,
        progress: modProgMap.get(mod.id) ?? null,
        lessons: modLessons,
      };
    });

    return {
      course,
      version,
      modules: enrichedModules,
    };
  }

  async continueCourse(courseId: string, actor: AuthenticatedUser) {
    const { course, version } = await this.assertEnrolledPublishedCourse(courseId, actor);
    const outline = await this.getCourseOutline(courseId, actor);
    const courseProgress = await this.deliveryRepo.getCourseProgress(
      actor.userId,
      course.id,
      version.id,
    );

    const orderedLessons = outline.modules.flatMap((m) => m.lessons);
    const hasPublishedLessons = orderedLessons.length > 0;
    const allCompleted =
      hasPublishedLessons &&
      orderedLessons.every((l) => l.progress?.lessonStatus === 'COMPLETED');

    const lastLesson = courseProgress?.lastAccessedLessonId
      ? orderedLessons.find((l) => l.id === courseProgress.lastAccessedLessonId) ?? null
      : null;

    const firstIncomplete =
      orderedLessons.find(
        (l) => l.isMandatory && l.progress?.lessonStatus !== 'COMPLETED',
      ) ??
      orderedLessons.find((l) => l.progress?.lessonStatus !== 'COMPLETED') ??
      null;

    // Case B/C: Resume the last accessed lesson only if it is still incomplete; otherwise pick the next incomplete lesson.
    const resumeLesson =
      lastLesson && lastLesson.progress?.lessonStatus !== 'COMPLETED'
        ? lastLesson
        : firstIncomplete;

    return {
      courseId: course.id,
      courseVersionId: version.id,
      courseProgress,
      resumeLesson,
      firstLessonId: orderedLessons[0]?.id ?? null,
      allCompleted,
      hasPublishedLessons,
      resumeVideoPositionSeconds: resumeLesson?.progress?.lastVideoPositionSeconds ?? 0,
      resumeDocumentPage: resumeLesson?.progress?.lastDocumentPage ?? 1,
      nextRecommendedLesson: firstIncomplete,
    };
  }

  async getLessonForDelivery(lessonId: string, actor: AuthenticatedUser) {
    const ctx = await this.resolveEnrolledLessonContext(lessonId, actor);
    const [blocks, links, progress] = await Promise.all([
      this.contentRepo.listContentBlocksByLesson(ctx.lesson.id),
      this.contentRepo.listLessonResourceLinks(ctx.lesson.id),
      this.deliveryRepo.getLessonProgress(actor.userId, ctx.lesson.id),
    ]);

    const accessRule = await this.contentRepo.getAccessRule(ctx.courseId, ctx.version.id);
    const resumePos = progress?.lastVideoPositionSeconds ?? 0;

    const institutionIds = await this.contentRepo.getUserInstitutionIds(actor.userId);
    const deliveredResources = learnerResources(links, { enrolled: true, institutionIds })
      .map((l) => {
        const res = l.resource!;
        let signedUrl: string | null = null;
        let expiresAt: string | null = null;
        if (res.storageKey) {
          const signed = this.storage.createSignedDownloadUrl(
            res.id,
            res.storageKey,
            res.mimeType,
            res.scanStatus,
          );
          signedUrl = signed.downloadUrl;
          expiresAt = signed.expiresAt;
        }
        const videoPlayback: VideoPlaybackDescriptor | null =
          res.resourceType === 'VIDEO'
            ? this.videoProvider.buildPlaybackDescriptor({
                resourceId: res.id,
                storageKey: res.storageKey,
                externalUrl: res.externalUrl,
                signedUrl,
                expiresAt,
                resumePositionSeconds: resumePos,
              })
            : null;
        return {
          ...publicLink(l),
          isDownloadable: l.isDownloadable && (accessRule?.allowDownloads ?? true),
          signedUrl,
          expiresAt,
          videoPlayback,
        };
      });

    return {
      lesson: withoutAuthor(ctx.lesson),
      module: withoutAuthor(ctx.module),
      courseId: ctx.courseId,
      courseVersionId: ctx.version.id,
      contentBlocks: blocks,
      resources: deliveredResources,
      progress,
    };
  }

  async startLesson(lessonId: string, dto: StartLessonDto, actor: AuthenticatedUser) {
    const ctx = await this.resolveEnrolledLessonContext(lessonId, actor);
    const now = new Date();
    const eventId = dto.eventId ?? randomUUID();

    const duplicate = await this.deliveryRepo.findLearningEventByEventId(actor.userId, eventId);
    if (duplicate) {
      const lp = await this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
      const cp = await this.deliveryRepo.getCourseProgress(
        actor.userId,
        ctx.courseId,
        ctx.version.id,
      );
      return { duplicate: true, lessonProgress: lp, courseProgress: cp };
    }

    const existing = await this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
    const nextStatus: ProgressStatus =
      existing?.lessonStatus === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS';

    const lessonProgress = await this.deliveryRepo.upsertLessonProgress({
      studentId: actor.userId,
      lessonId,
      courseVersionId: ctx.version.id,
      lessonStatus: nextStatus,
      progressPercentage: existing?.progressPercentage ?? 0,
      lastContentBlockId: existing?.lastContentBlockId ?? null,
      lastVideoPositionSeconds: existing?.lastVideoPositionSeconds ?? 0,
      watchedSeconds: existing?.watchedSeconds ?? 0,
      lastDocumentPage: existing?.lastDocumentPage ?? 1,
      lastClientOccurredAt: existing?.lastClientOccurredAt ?? now,
      firstAccessedAt: existing?.firstAccessedAt ?? now,
      lastAccessedAt: now,
      completedAt: existing?.completedAt ?? null,
    });

    await this.deliveryRepo.createLearningEvent({
      studentId: actor.userId,
      courseId: ctx.courseId,
      moduleId: ctx.module.id,
      lessonId,
      eventType: 'LESSON_STARTED',
      eventId,
      deviceId: dto.deviceId ?? null,
      eventPayload: {},
      occurredAt: now,
    });

    const { courseProgress, moduleProgress } = await this.recalculateAggregates(
      actor.userId,
      ctx.courseId,
      ctx.version.id,
      ctx.module.id,
      lessonId,
      now,
    );

    return { duplicate: false, lessonProgress, moduleProgress, courseProgress };
  }

  async heartbeatLesson(lessonId: string, dto: HeartbeatLessonDto, actor: AuthenticatedUser) {
    const ctx = await this.resolveEnrolledLessonContext(lessonId, actor);
    const occurredAt = new Date(dto.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      throw new BadRequestException('Invalid occurredAt timestamp.');
    }

    const duplicate = await this.deliveryRepo.findLearningEventByEventId(actor.userId, dto.eventId);
    if (duplicate) {
      const lp = await this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
      const cp = await this.deliveryRepo.getCourseProgress(
        actor.userId,
        ctx.courseId,
        ctx.version.id,
      );
      return { duplicate: true, lessonProgress: lp, courseProgress: cp };
    }

    const existing = await this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
    const isNewerThanLastClient =
      !existing?.lastClientOccurredAt ||
      occurredAt.getTime() >= existing.lastClientOccurredAt.getTime();

    const cappedDelta = Math.min(
      Math.max(dto.deltaWatchedSeconds ?? 0, 0),
      MAX_HEARTBEAT_DELTA_SECONDS,
    );
    // Watch time is credited no faster than real time: the total can never exceed the time since
    // the server first saw this student open the lesson. Without this, claims could be replayed
    // as fast as requests can be sent.
    const receivedAt = new Date();
    const previousSeconds = existing?.watchedSeconds ?? 0;
    const elapsedSeconds =
      Math.floor((receivedAt.getTime() - (existing?.firstAccessedAt ?? receivedAt).getTime()) / 1000) +
      WATCH_CLOCK_TOLERANCE_SECONDS;
    const nextWatchedSeconds = Math.max(
      previousSeconds,
      Math.min(previousSeconds + cappedDelta, elapsedSeconds),
    );

    const nextVideoPos = isNewerThanLastClient
      ? (dto.videoPositionSeconds ?? existing?.lastVideoPositionSeconds ?? 0)
      : (existing?.lastVideoPositionSeconds ?? 0);
    const nextDocPage = isNewerThanLastClient
      ? (dto.documentPage ?? existing?.lastDocumentPage ?? 1)
      : (existing?.lastDocumentPage ?? 1);
    const nextBlockId = isNewerThanLastClient
      ? (dto.contentBlockId ?? existing?.lastContentBlockId ?? null)
      : (existing?.lastContentBlockId ?? null);

    let nextPct = existing?.progressPercentage ?? 0;
    if (existing?.lessonStatus !== 'COMPLETED') {
      if (ctx.lesson.lessonType === 'VIDEO' && ctx.lesson.durationMinutes > 0) {
        const totalSec = ctx.lesson.durationMinutes * 60;
        const computedPct = Math.min(99, Number(((nextWatchedSeconds / totalSec) * 100).toFixed(2)));
        nextPct = Math.max(nextPct, computedPct);
      } else if (dto.progressPercentage !== undefined && isNewerThanLastClient) {
        nextPct = Math.max(nextPct, Math.min(99, dto.progressPercentage));
      }
    }

    const now = new Date();
    const lessonProgress = await this.deliveryRepo.upsertLessonProgress({
      studentId: actor.userId,
      lessonId,
      courseVersionId: ctx.version.id,
      lessonStatus: existing?.lessonStatus === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
      progressPercentage: nextPct,
      lastContentBlockId: nextBlockId,
      lastVideoPositionSeconds: nextVideoPos,
      watchedSeconds: nextWatchedSeconds,
      lastDocumentPage: nextDocPage,
      lastClientOccurredAt: isNewerThanLastClient ? occurredAt : existing?.lastClientOccurredAt,
      firstAccessedAt: existing?.firstAccessedAt ?? now,
      lastAccessedAt: now,
      completedAt: existing?.completedAt ?? null,
    });

    await this.deliveryRepo.createLearningEvent({
      studentId: actor.userId,
      courseId: ctx.courseId,
      moduleId: ctx.module.id,
      lessonId,
      eventType: 'LESSON_HEARTBEAT',
      eventId: dto.eventId,
      deviceId: dto.deviceId ?? null,
      eventPayload: {
        videoPositionSeconds: dto.videoPositionSeconds ?? null,
        deltaWatchedSeconds: nextWatchedSeconds - previousSeconds,
        documentPage: dto.documentPage ?? null,
        staleIgnored: !isNewerThanLastClient,
      },
      occurredAt,
    });

    const { courseProgress, moduleProgress } = await this.recalculateAggregates(
      actor.userId,
      ctx.courseId,
      ctx.version.id,
      ctx.module.id,
      lessonId,
      now,
    );

    return {
      duplicate: false,
      staleIgnored: !isNewerThanLastClient,
      lessonProgress,
      moduleProgress,
      courseProgress,
    };
  }

  async completeLesson(lessonId: string, dto: CompleteLessonDto, actor: AuthenticatedUser) {
    const ctx = await this.resolveEnrolledLessonContext(lessonId, actor);
    const occurredAt = new Date(dto.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      throw new BadRequestException('Invalid occurredAt timestamp.');
    }

    const duplicate = await this.deliveryRepo.findLearningEventByEventId(actor.userId, dto.eventId);
    if (duplicate) {
      const lp = await this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
      const cp = await this.deliveryRepo.getCourseProgress(
        actor.userId,
        ctx.courseId,
        ctx.version.id,
      );
      return { duplicate: true, lessonProgress: lp, courseProgress: cp };
    }

    const existing = await this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
    if (!existing) {
      throw new BadRequestException('Lesson must be started before it can be completed.');
    }
    // Completing again changes nothing: no second history event, and the first completion time stands.
    if (existing.lessonStatus === 'COMPLETED') {
      const cp = await this.deliveryRepo.getCourseProgress(actor.userId, ctx.courseId, ctx.version.id);
      return { duplicate: true, lessonProgress: existing, courseProgress: cp };
    }

    if (ctx.lesson.lessonType === 'VIDEO' && ctx.lesson.durationMinutes > 0) {
      const requiredWatchSec = Math.floor(
        ctx.lesson.durationMinutes * 60 * VIDEO_COMPLETION_THRESHOLD_RATIO,
      );
      if (existing.watchedSeconds < requiredWatchSec) {
        throw new BadRequestException(
          `Video completion requires at least ${requiredWatchSec} watched seconds (currently ${existing.watchedSeconds}s).`,
        );
      }
    } else if (!dto.confirmedCompletion && existing.progressPercentage < 80) {
      throw new BadRequestException(
        'Lesson completion requires confirmedCompletion or sufficient content progress.',
      );
    }

    const now = new Date();
    const lessonProgress = await this.deliveryRepo.upsertLessonProgress({
      studentId: actor.userId,
      lessonId,
      courseVersionId: ctx.version.id,
      lessonStatus: 'COMPLETED',
      progressPercentage: 100,
      lastContentBlockId: existing.lastContentBlockId,
      lastVideoPositionSeconds: dto.videoPositionSeconds ?? existing.lastVideoPositionSeconds,
      watchedSeconds: existing.watchedSeconds,
      lastDocumentPage: dto.documentPage ?? existing.lastDocumentPage,
      lastClientOccurredAt: occurredAt,
      firstAccessedAt: existing.firstAccessedAt ?? now,
      lastAccessedAt: now,
      completedAt: existing.completedAt ?? now,
    });

    await this.deliveryRepo.createLearningEvent({
      studentId: actor.userId,
      courseId: ctx.courseId,
      moduleId: ctx.module.id,
      lessonId,
      eventType: 'LESSON_COMPLETED',
      eventId: dto.eventId,
      deviceId: dto.deviceId ?? null,
      eventPayload: { confirmedCompletion: Boolean(dto.confirmedCompletion) },
      occurredAt,
    });

    const { courseProgress, moduleProgress } = await this.recalculateAggregates(
      actor.userId,
      ctx.courseId,
      ctx.version.id,
      ctx.module.id,
      lessonId,
      now,
    );

    return { duplicate: false, lessonProgress, moduleProgress, courseProgress };
  }

  async getLessonResourcesForDelivery(
    lessonId: string,
    actor: AuthenticatedUser,
    deviceId?: string,
  ) {
    const ctx = await this.resolveEnrolledLessonContext(lessonId, actor);
    const links = await this.contentRepo.listLessonResourceLinks(lessonId);
    const accessRule = await this.contentRepo.getAccessRule(ctx.courseId, ctx.version.id);

    const institutionIds = await this.contentRepo.getUserInstitutionIds(actor.userId);
    const results = [];
    for (const link of learnerResources(links, { enrolled: true, institutionIds })) {
      const res = link.resource!;
      let signedUrl: string | null = null;
      let expiresAt: string | null = null;

      if (res.storageKey) {
        const signed = this.storage.createSignedDownloadUrl(
          res.id,
          res.storageKey,
          res.mimeType,
          res.scanStatus,
        );
        signedUrl = signed.downloadUrl;
        expiresAt = signed.expiresAt;
      }

      await this.deliveryRepo.createResourceAccessLog({
        studentId: actor.userId,
        resourceId: res.id,
        lessonId,
        accessType: link.isDownloadable ? 'DOWNLOAD' : 'PREVIEW',
        deviceId: deviceId ?? null,
      });

      results.push({
        ...publicLink(link),
        isDownloadable: link.isDownloadable && (accessRule?.allowDownloads ?? true),
        signedUrl,
        expiresAt,
      });
    }

    return results;
  }

  async getCourseProgress(courseId: string, actor: AuthenticatedUser) {
    const { version } = await this.assertEnrolledPublishedCourse(courseId, actor);
    return this.deliveryRepo.getCourseProgress(actor.userId, courseId, version.id);
  }

  async getLessonProgress(lessonId: string, actor: AuthenticatedUser) {
    await this.resolveEnrolledLessonContext(lessonId, actor);
    return this.deliveryRepo.getLessonProgress(actor.userId, lessonId);
  }

  async getProgressSummary(actor: AuthenticatedUser) {
    const courses = await this.listEnrolledCourses(actor);
    const totalCourses = courses.length;
    const completedCourses = courses.filter((c) => c.courseStatus === 'COMPLETED').length;
    const inProgressCourses = courses.filter((c) => c.courseStatus === 'IN_PROGRESS').length;
    const avgProgress =
      totalCourses > 0
        ? Number(
            (courses.reduce((sum, c) => sum + c.progressPercentage, 0) / totalCourses).toFixed(2),
          )
        : 0;

    return {
      totalEnrolledCourses: totalCourses,
      inProgressCourses,
      completedCourses,
      averageProgressPercentage: avgProgress,
      courses,
    };
  }

  async syncProgressBatch(dto: SyncProgressBatchDto, actor: AuthenticatedUser) {
    const sorted = [...dto.events].sort(
      (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime(),
    );

    let processedCount = 0;
    let duplicateCount = 0;
    let rejectedCount = 0;
    const results: Array<{ eventId: string; status: 'PROCESSED' | 'DUPLICATE' | 'REJECTED'; reason?: string }> = [];

    for (const item of sorted) {
      try {
        if (item.eventType === 'LESSON_STARTED') {
          const r = await this.startLesson(
            item.lessonId,
            { deviceId: dto.deviceId, eventId: item.eventId },
            actor,
          );
          if (r.duplicate) {
            duplicateCount++;
            results.push({ eventId: item.eventId, status: 'DUPLICATE' });
          } else {
            processedCount++;
            results.push({ eventId: item.eventId, status: 'PROCESSED' });
          }
        } else if (item.eventType === 'LESSON_COMPLETED') {
          const r = await this.completeLesson(
            item.lessonId,
            {
              eventId: item.eventId,
              deviceId: dto.deviceId,
              occurredAt: item.occurredAt,
              videoPositionSeconds: item.videoPositionSeconds,
              documentPage: item.documentPage,
              confirmedCompletion: item.confirmedCompletion,
            },
            actor,
          );
          if (r.duplicate) {
            duplicateCount++;
            results.push({ eventId: item.eventId, status: 'DUPLICATE' });
          } else {
            processedCount++;
            results.push({ eventId: item.eventId, status: 'PROCESSED' });
          }
        } else {
          const r = await this.heartbeatLesson(
            item.lessonId,
            {
              eventId: item.eventId,
              deviceId: dto.deviceId,
              occurredAt: item.occurredAt,
              videoPositionSeconds: item.videoPositionSeconds,
              deltaWatchedSeconds: item.deltaWatchedSeconds,
              documentPage: item.documentPage,
              contentBlockId: item.contentBlockId,
              progressPercentage: item.progressPercentage,
            },
            actor,
          );
          if (r.duplicate) {
            duplicateCount++;
            results.push({ eventId: item.eventId, status: 'DUPLICATE' });
          } else {
            processedCount++;
            results.push({ eventId: item.eventId, status: 'PROCESSED' });
          }
        }
      } catch (err) {
        rejectedCount++;
        results.push({
          eventId: item.eventId,
          status: 'REJECTED',
          reason: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    return { processedCount, duplicateCount, rejectedCount, results };
  }

  async getLearningHistory(actor: AuthenticatedUser): Promise<StudentLearningEventRecord[]> {
    return this.deliveryRepo.listLearningEvents(actor.userId, 50);
  }

  async getRecentlyAccessed(actor: AuthenticatedUser): Promise<StudentLessonProgressRecord[]> {
    return this.deliveryRepo.listRecentLessonProgress(actor.userId, 20);
  }

  // Tutor aggregate view for assigned course
  async getTutorCourseProgressAggregate(courseId: string, actor: AuthenticatedUser) {
    const isAdmin = actor.roles.some((r) => ADMIN_ROLES.has(r));
    const isAssigned = await this.contentRepo.isTutorAssignedToCourse(actor.userId, courseId);
    if (!isAdmin && !isAssigned) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
    const rows = await this.deliveryRepo.listCourseProgressByCourse(courseId);
    const totalLearners = rows.length;
    const completedLearners = rows.filter((r) => r.courseStatus === 'COMPLETED').length;
    const averageProgressPercentage =
      totalLearners > 0
        ? Number((rows.reduce((s, r) => s + r.progressPercentage, 0) / totalLearners).toFixed(2))
        : 0;

    return {
      courseId,
      totalLearners,
      completedLearners,
      averageProgressPercentage,
    };
  }

  // Parent read-only progress view for linked child
  async getParentChildProgressSummary(studentUserId: string, actor: AuthenticatedUser) {
    const authorized = await this.deliveryRepo.isParentAuthorizedForStudent(
      actor.userId,
      studentUserId,
    );
    if (!authorized) {
      throw new ForbiddenException(
        'Active guardian relationship with learning-progress permission is required.',
      );
    }
    const progressRows = await this.deliveryRepo.listCourseProgressByStudent(studentUserId);
    return {
      studentId: studentUserId,
      courses: progressRows,
    };
  }

  private async assertEnrolledPublishedCourse(courseId: string, actor: AuthenticatedUser) {
    const course = await this.contentRepo.getCourseCatalogueItem(courseId);
    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found.`);
    }
    const versions = await this.contentRepo.listCourseVersions(courseId);
    const published = versions.find((v) => v.status === 'PUBLISHED');
    if (!published) {
      throw new ForbiddenException('Course does not have a published version.');
    }

    if (course.institutionId) {
      const userInstitutions = await this.contentRepo.getUserInstitutionIds(actor.userId);
      if (!userInstitutions.includes(course.institutionId)) {
        throw new ForbiddenException('Cross-institution course access is denied.');
      }
    }

    const accessRule = await this.contentRepo.getAccessRule(courseId, published.id);
    const isEnrolled = await this.contentRepo.isUserEnrolledInCourse(actor.userId, courseId);
    const isPublic = accessRule?.accessType === 'PUBLIC' || accessRule?.requiresEnrolment === false;

    if (!isEnrolled && !isPublic) {
      throw new ForbiddenException('Active course enrolment is required.');
    }

    return { course, version: published };
  }

  private async resolveEnrolledLessonContext(
    lessonId: string,
    actor: AuthenticatedUser,
  ): Promise<{
    lesson: CourseLessonRecord;
    module: CourseModuleRecord;
    courseId: string;
    version: CourseVersionRecord;
  }> {
    const lesson = await this.contentRepo.getLessonById(lessonId);
    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found.`);
    }
    const mod = await this.contentRepo.getModuleById(lesson.moduleId);
    if (!mod || !mod.courseId || !mod.courseVersionId) {
      throw new NotFoundException(`Module ${lesson.moduleId} not found.`);
    }
    const { version } = await this.assertEnrolledPublishedCourse(mod.courseId, actor);
    if (mod.courseVersionId !== version.id) {
      throw new ForbiddenException('Lesson does not belong to the active published course version.');
    }
    return {
      lesson,
      module: mod,
      courseId: mod.courseId,
      version,
    };
  }

  private async recalculateAggregates(
    studentId: string,
    courseId: string,
    courseVersionId: string,
    moduleId: string,
    lastAccessedLessonId: string,
    now: Date,
  ): Promise<{
    moduleProgress: StudentModuleProgressRecord;
    courseProgress: StudentCourseProgressRecord;
  }> {
    const modules = await this.contentRepo.listModulesByVersion(courseVersionId);
    const lessonsByModule = new Map<string, CourseLessonRecord[]>();
    for (const m of modules) {
      lessonsByModule.set(m.id, await this.contentRepo.listLessonsByModule(m.id));
    }

    const allLessons = Array.from(lessonsByModule.values()).flat();
    const allLessonProgress = await this.deliveryRepo.listLessonProgressByLessons(
      studentId,
      allLessons.map((l) => l.id),
    );
    const lpMap = new Map(allLessonProgress.map((lp) => [lp.lessonId, lp]));

    // Module aggregate (only mandatory lessons count toward denominator)
    const modLessons = lessonsByModule.get(moduleId) ?? [];
    const modRequired = modLessons.filter((l) => l.isMandatory);
    const modCompleted = modRequired.filter(
      (l) => lpMap.get(l.id)?.lessonStatus === 'COMPLETED',
    ).length;
    const modPct =
      modRequired.length > 0
        ? Number(((modCompleted / modRequired.length) * 100).toFixed(2))
        : 100;
    const modStatus: ProgressStatus =
      modRequired.length > 0 && modCompleted === modRequired.length
        ? 'COMPLETED'
        : modCompleted > 0 || modLessons.some((l) => lpMap.has(l.id))
          ? 'IN_PROGRESS'
          : 'NOT_STARTED';

    const existingMod = await this.deliveryRepo.getModuleProgress(studentId, moduleId);
    const moduleProgress = await this.deliveryRepo.upsertModuleProgress({
      studentId,
      moduleId,
      totalRequiredLessons: modRequired.length,
      completedLessons: modCompleted,
      progressPercentage: modPct,
      moduleStatus: modStatus,
      startedAt: existingMod?.startedAt ?? now,
      completedAt: modStatus === 'COMPLETED' ? (existingMod?.completedAt ?? now) : null,
    });

    // Course aggregate (only mandatory lessons count toward denominator)
    const courseRequired = allLessons.filter((l) => l.isMandatory);
    const courseCompleted = courseRequired.filter(
      (l) => lpMap.get(l.id)?.lessonStatus === 'COMPLETED',
    ).length;
    const coursePct =
      courseRequired.length > 0
        ? Number(((courseCompleted / courseRequired.length) * 100).toFixed(2))
        : 100;
    const courseStatus: ProgressStatus =
      courseRequired.length > 0 && courseCompleted === courseRequired.length
        ? 'COMPLETED'
        : courseCompleted > 0 || allLessonProgress.length > 0
          ? 'IN_PROGRESS'
          : 'NOT_STARTED';

    const existingCourse = await this.deliveryRepo.getCourseProgress(
      studentId,
      courseId,
      courseVersionId,
    );
    const courseProgress = await this.deliveryRepo.upsertCourseProgress({
      studentId,
      courseId,
      courseVersionId,
      totalRequiredLessons: courseRequired.length,
      completedLessons: courseCompleted,
      progressPercentage: coursePct,
      courseStatus,
      lastAccessedLessonId,
      startedAt: existingCourse?.startedAt ?? now,
      lastAccessedAt: now,
      completedAt: courseStatus === 'COMPLETED' ? (existingCourse?.completedAt ?? now) : null,
    });

    return { moduleProgress, courseProgress };
  }
}
