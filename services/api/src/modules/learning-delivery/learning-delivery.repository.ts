import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  LearningDeliveryRepository,
  LearningEventType,
  ProgressStatus,
  StudentCourseProgressRecord,
  StudentLearningEventRecord,
  StudentLessonProgressRecord,
  StudentModuleProgressRecord,
  StudentResourceAccessLogRecord,
} from './interfaces/learning-delivery.interfaces';

@Injectable()
export class PrismaLearningDeliveryRepository implements LearningDeliveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listEnrolledCourseIds(studentId: string): Promise<string[]> {
    const rows = await this.prisma.studentCourseEnrolment.findMany({
      where: {
        studentId,
        status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] },
      },
      select: { courseId: true },
    });
    return Array.from(new Set(rows.map((r) => r.courseId)));
  }

  // A link with no permission on record grants nothing, and a revoked permission stops at the next request.
  async isParentAuthorizedForStudent(
    parentUserId: string,
    studentUserId: string,
  ): Promise<boolean> {
    const granted = await this.getParentGrantedPermissions(parentUserId, studentUserId);
    return granted?.has('VIEW_PROGRESS') ?? false;
  }

  async getParentGrantedPermissions(
    parentUserId: string,
    studentUserId: string,
  ): Promise<Set<string> | null> {
    const rel = await this.prisma.studentGuardianRelationship.findFirst({
      where: {
        guardianUserId: parentUserId,
        studentId: studentUserId,
        accessStatus: 'ACTIVE',
      },
      include: { permissions: { where: { permissionStatus: 'GRANTED' } } },
    });
    return rel ? new Set(rel.permissions.map((p) => p.permissionCode)) : null;
  }

  async getCourseProgress(
    studentId: string,
    courseId: string,
    courseVersionId: string | null,
  ): Promise<StudentCourseProgressRecord | null> {
    const row = await this.prisma.studentCourseProgress.findFirst({
      where: { studentId, courseId, courseVersionId },
    });
    return row ? this.mapCourseProgress(row) : null;
  }

  async listCourseProgressByStudent(studentId: string): Promise<StudentCourseProgressRecord[]> {
    const rows = await this.prisma.studentCourseProgress.findMany({
      where: { studentId },
      orderBy: { lastAccessedAt: 'desc' },
    });
    return rows.map((r) => this.mapCourseProgress(r));
  }

  async listCourseProgressByCourse(courseId: string): Promise<StudentCourseProgressRecord[]> {
    const rows = await this.prisma.studentCourseProgress.findMany({
      where: { courseId },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.mapCourseProgress(r));
  }

  async upsertCourseProgress(input: {
    studentId: string;
    courseId: string;
    courseVersionId: string | null;
    totalRequiredLessons: number;
    completedLessons: number;
    progressPercentage: number;
    courseStatus: ProgressStatus;
    lastAccessedLessonId?: string | null;
    startedAt?: Date | null;
    lastAccessedAt?: Date | null;
    completedAt?: Date | null;
  }): Promise<StudentCourseProgressRecord> {
    const existing = await this.getCourseProgress(
      input.studentId,
      input.courseId,
      input.courseVersionId,
    );
    if (existing) {
      const updated = await this.prisma.studentCourseProgress.update({
        where: { id: existing.id },
        data: {
          totalRequiredLessons: input.totalRequiredLessons,
          completedLessons: input.completedLessons,
          progressPercentage: input.progressPercentage,
          courseStatus: input.courseStatus,
          lastAccessedLessonId:
            input.lastAccessedLessonId !== undefined
              ? input.lastAccessedLessonId
              : existing.lastAccessedLessonId,
          startedAt: input.startedAt !== undefined ? input.startedAt : existing.startedAt,
          lastAccessedAt:
            input.lastAccessedAt !== undefined ? input.lastAccessedAt : existing.lastAccessedAt,
          completedAt: input.completedAt !== undefined ? input.completedAt : existing.completedAt,
        },
      });
      return this.mapCourseProgress(updated);
    }

    const created = await this.prisma.studentCourseProgress.create({
      data: {
        studentId: input.studentId,
        courseId: input.courseId,
        courseVersionId: input.courseVersionId,
        totalRequiredLessons: input.totalRequiredLessons,
        completedLessons: input.completedLessons,
        progressPercentage: input.progressPercentage,
        courseStatus: input.courseStatus,
        lastAccessedLessonId: input.lastAccessedLessonId ?? null,
        startedAt: input.startedAt ?? null,
        lastAccessedAt: input.lastAccessedAt ?? null,
        completedAt: input.completedAt ?? null,
      },
    });
    return this.mapCourseProgress(created);
  }

  async getModuleProgress(
    studentId: string,
    moduleId: string,
  ): Promise<StudentModuleProgressRecord | null> {
    const row = await this.prisma.studentModuleProgress.findUnique({
      where: { studentId_moduleId: { studentId, moduleId } },
    });
    return row ? this.mapModuleProgress(row) : null;
  }

  async listModuleProgressByModules(
    studentId: string,
    moduleIds: string[],
  ): Promise<StudentModuleProgressRecord[]> {
    if (moduleIds.length === 0) return [];
    const rows = await this.prisma.studentModuleProgress.findMany({
      where: { studentId, moduleId: { in: moduleIds } },
    });
    return rows.map((r) => this.mapModuleProgress(r));
  }

  async upsertModuleProgress(input: {
    studentId: string;
    moduleId: string;
    totalRequiredLessons: number;
    completedLessons: number;
    progressPercentage: number;
    moduleStatus: ProgressStatus;
    startedAt?: Date | null;
    completedAt?: Date | null;
  }): Promise<StudentModuleProgressRecord> {
    const row = await this.prisma.studentModuleProgress.upsert({
      where: { studentId_moduleId: { studentId: input.studentId, moduleId: input.moduleId } },
      create: {
        studentId: input.studentId,
        moduleId: input.moduleId,
        totalRequiredLessons: input.totalRequiredLessons,
        completedLessons: input.completedLessons,
        progressPercentage: input.progressPercentage,
        moduleStatus: input.moduleStatus,
        startedAt: input.startedAt ?? null,
        completedAt: input.completedAt ?? null,
      },
      update: {
        totalRequiredLessons: input.totalRequiredLessons,
        completedLessons: input.completedLessons,
        progressPercentage: input.progressPercentage,
        moduleStatus: input.moduleStatus,
        startedAt: input.startedAt,
        completedAt: input.completedAt,
      },
    });
    return this.mapModuleProgress(row);
  }

  async getLessonProgress(
    studentId: string,
    lessonId: string,
  ): Promise<StudentLessonProgressRecord | null> {
    const row = await this.prisma.studentLessonProgress.findUnique({
      where: { studentId_lessonId: { studentId, lessonId } },
    });
    return row ? this.mapLessonProgress(row) : null;
  }

  async listLessonProgressByLessons(
    studentId: string,
    lessonIds: string[],
  ): Promise<StudentLessonProgressRecord[]> {
    if (lessonIds.length === 0) return [];
    const rows = await this.prisma.studentLessonProgress.findMany({
      where: { studentId, lessonId: { in: lessonIds } },
    });
    return rows.map((r) => this.mapLessonProgress(r));
  }

  async listRecentLessonProgress(
    studentId: string,
    limit: number,
  ): Promise<StudentLessonProgressRecord[]> {
    const rows = await this.prisma.studentLessonProgress.findMany({
      where: { studentId },
      take: limit,
      orderBy: { lastAccessedAt: 'desc' },
    });
    return rows.map((r) => this.mapLessonProgress(r));
  }

  async upsertLessonProgress(input: {
    studentId: string;
    lessonId: string;
    courseVersionId: string | null;
    lessonStatus: ProgressStatus;
    progressPercentage: number;
    lastContentBlockId?: string | null;
    lastVideoPositionSeconds?: number;
    watchedSeconds?: number;
    lastDocumentPage?: number;
    lastClientOccurredAt?: Date | null;
    firstAccessedAt?: Date | null;
    lastAccessedAt?: Date | null;
    completedAt?: Date | null;
  }): Promise<StudentLessonProgressRecord> {
    const row = await this.prisma.studentLessonProgress.upsert({
      where: { studentId_lessonId: { studentId: input.studentId, lessonId: input.lessonId } },
      create: {
        studentId: input.studentId,
        lessonId: input.lessonId,
        courseVersionId: input.courseVersionId,
        lessonStatus: input.lessonStatus,
        progressPercentage: input.progressPercentage,
        lastContentBlockId: input.lastContentBlockId ?? null,
        lastVideoPositionSeconds: input.lastVideoPositionSeconds ?? 0,
        watchedSeconds: input.watchedSeconds ?? 0,
        lastDocumentPage: input.lastDocumentPage ?? 1,
        lastClientOccurredAt: input.lastClientOccurredAt ?? null,
        firstAccessedAt: input.firstAccessedAt ?? null,
        lastAccessedAt: input.lastAccessedAt ?? null,
        completedAt: input.completedAt ?? null,
      },
      update: {
        courseVersionId: input.courseVersionId,
        lessonStatus: input.lessonStatus,
        progressPercentage: input.progressPercentage,
        lastContentBlockId: input.lastContentBlockId,
        lastVideoPositionSeconds: input.lastVideoPositionSeconds,
        watchedSeconds: input.watchedSeconds,
        lastDocumentPage: input.lastDocumentPage,
        lastClientOccurredAt: input.lastClientOccurredAt,
        firstAccessedAt: input.firstAccessedAt,
        lastAccessedAt: input.lastAccessedAt,
        completedAt: input.completedAt,
      },
    });
    return this.mapLessonProgress(row);
  }

  async findLearningEventByEventId(
    studentId: string,
    eventId: string,
  ): Promise<StudentLearningEventRecord | null> {
    const row = await this.prisma.studentLearningEvent.findUnique({
      where: { studentId_eventId: { studentId, eventId } },
    });
    return row ? this.mapEvent(row) : null;
  }

  async createLearningEvent(input: {
    studentId: string;
    courseId: string;
    moduleId?: string | null;
    lessonId?: string | null;
    eventType: LearningEventType;
    eventId: string;
    deviceId?: string | null;
    eventPayload: Record<string, unknown>;
    occurredAt: Date;
  }): Promise<StudentLearningEventRecord> {
    const row = await this.prisma.studentLearningEvent.create({
      data: {
        studentId: input.studentId,
        courseId: input.courseId,
        moduleId: input.moduleId ?? null,
        lessonId: input.lessonId ?? null,
        eventType: input.eventType,
        eventId: input.eventId,
        deviceId: input.deviceId ?? null,
        eventPayload: input.eventPayload as object,
        occurredAt: input.occurredAt,
      },
    });
    return this.mapEvent(row);
  }

  async listLearningEvents(studentId: string, limit: number): Promise<StudentLearningEventRecord[]> {
    const rows = await this.prisma.studentLearningEvent.findMany({
      where: { studentId },
      take: limit,
      orderBy: { occurredAt: 'desc' },
    });
    return rows.map((r) => this.mapEvent(r));
  }

  async createResourceAccessLog(input: {
    studentId: string;
    resourceId: string;
    lessonId?: string | null;
    accessType: 'PREVIEW' | 'DOWNLOAD' | 'STREAM';
    deviceId?: string | null;
  }): Promise<StudentResourceAccessLogRecord> {
    const row = await this.prisma.studentResourceAccessLog.create({
      data: {
        studentId: input.studentId,
        resourceId: input.resourceId,
        lessonId: input.lessonId ?? null,
        accessType: input.accessType,
        deviceId: input.deviceId ?? null,
      },
    });
    return {
      id: row.id,
      studentId: row.studentId,
      resourceId: row.resourceId,
      lessonId: row.lessonId,
      accessType: row.accessType as 'PREVIEW' | 'DOWNLOAD' | 'STREAM',
      deviceId: row.deviceId,
      accessedAt: row.accessedAt,
    };
  }

  private mapCourseProgress(row: {
    id: string;
    studentId: string;
    courseId: string;
    courseVersionId: string | null;
    totalRequiredLessons: number;
    completedLessons: number;
    progressPercentage: unknown;
    courseStatus: string;
    lastAccessedLessonId: string | null;
    startedAt: Date | null;
    lastAccessedAt: Date | null;
    completedAt: Date | null;
    updatedAt: Date;
  }): StudentCourseProgressRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      courseId: row.courseId,
      courseVersionId: row.courseVersionId,
      totalRequiredLessons: row.totalRequiredLessons,
      completedLessons: row.completedLessons,
      progressPercentage: Number(row.progressPercentage),
      courseStatus: row.courseStatus as ProgressStatus,
      lastAccessedLessonId: row.lastAccessedLessonId,
      startedAt: row.startedAt,
      lastAccessedAt: row.lastAccessedAt,
      completedAt: row.completedAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapModuleProgress(row: {
    id: string;
    studentId: string;
    moduleId: string;
    totalRequiredLessons: number;
    completedLessons: number;
    progressPercentage: unknown;
    moduleStatus: string;
    startedAt: Date | null;
    completedAt: Date | null;
    updatedAt: Date;
  }): StudentModuleProgressRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      moduleId: row.moduleId,
      totalRequiredLessons: row.totalRequiredLessons,
      completedLessons: row.completedLessons,
      progressPercentage: Number(row.progressPercentage),
      moduleStatus: row.moduleStatus as ProgressStatus,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapLessonProgress(row: {
    id: string;
    studentId: string;
    lessonId: string;
    courseVersionId: string | null;
    lessonStatus: string;
    progressPercentage: unknown;
    lastContentBlockId: string | null;
    lastVideoPositionSeconds: number;
    watchedSeconds: number;
    lastDocumentPage: number;
    lastClientOccurredAt: Date | null;
    firstAccessedAt: Date | null;
    lastAccessedAt: Date | null;
    completedAt: Date | null;
    updatedAt: Date;
  }): StudentLessonProgressRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      lessonId: row.lessonId,
      courseVersionId: row.courseVersionId,
      lessonStatus: row.lessonStatus as ProgressStatus,
      progressPercentage: Number(row.progressPercentage),
      lastContentBlockId: row.lastContentBlockId,
      lastVideoPositionSeconds: row.lastVideoPositionSeconds,
      watchedSeconds: row.watchedSeconds,
      lastDocumentPage: row.lastDocumentPage,
      lastClientOccurredAt: row.lastClientOccurredAt,
      firstAccessedAt: row.firstAccessedAt,
      lastAccessedAt: row.lastAccessedAt,
      completedAt: row.completedAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapEvent(row: {
    id: string;
    studentId: string;
    courseId: string;
    moduleId: string | null;
    lessonId: string | null;
    eventType: string;
    eventId: string;
    deviceId: string | null;
    eventPayload: unknown;
    occurredAt: Date;
    receivedAt: Date;
  }): StudentLearningEventRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      courseId: row.courseId,
      moduleId: row.moduleId,
      lessonId: row.lessonId,
      eventType: row.eventType,
      eventId: row.eventId,
      deviceId: row.deviceId,
      eventPayload: (row.eventPayload as Record<string, unknown>) ?? {},
      occurredAt: row.occurredAt,
      receivedAt: row.receivedAt,
    };
  }
}
