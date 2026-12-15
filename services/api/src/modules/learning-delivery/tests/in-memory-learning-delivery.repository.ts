import { randomUUID } from 'crypto';
import {
  LearningDeliveryRepository,
  LearningEventType,
  ProgressStatus,
  StudentCourseProgressRecord,
  StudentLearningEventRecord,
  StudentLessonProgressRecord,
  StudentModuleProgressRecord,
  StudentResourceAccessLogRecord,
} from '../interfaces/learning-delivery.interfaces';

export class InMemoryLearningDeliveryRepository implements LearningDeliveryRepository {
  public courseProgress = new Map<string, StudentCourseProgressRecord>();
  public moduleProgress = new Map<string, StudentModuleProgressRecord>();
  public lessonProgress = new Map<string, StudentLessonProgressRecord>();
  public learningEvents = new Map<string, StudentLearningEventRecord>();
  public resourceAccessLogs: StudentResourceAccessLogRecord[] = [];

  public enrolledCourses = new Map<string, Set<string>>();
  /** parentId -> studentId -> permission codes granted */
  public parentAuthorizations = new Map<string, Map<string, Set<string>>>();

  seedEnrolment(studentId: string, courseId: string): void {
    if (!this.enrolledCourses.has(studentId)) this.enrolledCourses.set(studentId, new Set());
    this.enrolledCourses.get(studentId)!.add(courseId);
  }

  /** Links a parent to a student with the given permissions granted (by default, all the academic ones). */
  seedParentAuthorization(
    parentId: string,
    studentId: string,
    permissions: string[] = ['VIEW_PROGRESS', 'VIEW_ASSIGNMENTS', 'VIEW_RESULTS'],
  ): void {
    if (!this.parentAuthorizations.has(parentId)) {
      this.parentAuthorizations.set(parentId, new Map());
    }
    this.parentAuthorizations.get(parentId)!.set(studentId, new Set(permissions));
  }

  async listEnrolledCourseIds(studentId: string): Promise<string[]> {
    return Array.from(this.enrolledCourses.get(studentId) ?? []);
  }

  async isParentAuthorizedForStudent(
    parentUserId: string,
    studentUserId: string,
  ): Promise<boolean> {
    return (await this.getParentGrantedPermissions(parentUserId, studentUserId))?.has('VIEW_PROGRESS') ?? false;
  }

  async getParentGrantedPermissions(parentUserId: string, studentUserId: string): Promise<Set<string> | null> {
    const granted = this.parentAuthorizations.get(parentUserId)?.get(studentUserId);
    return granted ? new Set(granted) : null;
  }

  async getCourseProgress(
    studentId: string,
    courseId: string,
    courseVersionId: string | null,
  ): Promise<StudentCourseProgressRecord | null> {
    return this.courseProgress.get(`${studentId}:${courseId}:${courseVersionId ?? 'null'}`) ?? null;
  }

  async listCourseProgressByStudent(studentId: string): Promise<StudentCourseProgressRecord[]> {
    return Array.from(this.courseProgress.values())
      .filter((p) => p.studentId === studentId)
      .sort((a, b) => (b.lastAccessedAt?.getTime() ?? 0) - (a.lastAccessedAt?.getTime() ?? 0));
  }

  async listCourseProgressByCourse(courseId: string): Promise<StudentCourseProgressRecord[]> {
    return Array.from(this.courseProgress.values()).filter((p) => p.courseId === courseId);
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
    const key = `${input.studentId}:${input.courseId}:${input.courseVersionId ?? 'null'}`;
    const existing = this.courseProgress.get(key);
    const rec: StudentCourseProgressRecord = {
      id: existing?.id ?? randomUUID(),
      studentId: input.studentId,
      courseId: input.courseId,
      courseVersionId: input.courseVersionId,
      totalRequiredLessons: input.totalRequiredLessons,
      completedLessons: input.completedLessons,
      progressPercentage: input.progressPercentage,
      courseStatus: input.courseStatus,
      lastAccessedLessonId:
        input.lastAccessedLessonId !== undefined
          ? input.lastAccessedLessonId
          : (existing?.lastAccessedLessonId ?? null),
      startedAt: input.startedAt !== undefined ? input.startedAt : (existing?.startedAt ?? null),
      lastAccessedAt:
        input.lastAccessedAt !== undefined
          ? input.lastAccessedAt
          : (existing?.lastAccessedAt ?? null),
      completedAt:
        input.completedAt !== undefined ? input.completedAt : (existing?.completedAt ?? null),
      updatedAt: new Date(),
    };
    this.courseProgress.set(key, rec);
    return rec;
  }

  async getModuleProgress(
    studentId: string,
    moduleId: string,
  ): Promise<StudentModuleProgressRecord | null> {
    return this.moduleProgress.get(`${studentId}:${moduleId}`) ?? null;
  }

  async listModuleProgressByModules(
    studentId: string,
    moduleIds: string[],
  ): Promise<StudentModuleProgressRecord[]> {
    return moduleIds
      .map((mid) => this.moduleProgress.get(`${studentId}:${mid}`))
      .filter((r): r is StudentModuleProgressRecord => Boolean(r));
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
    const key = `${input.studentId}:${input.moduleId}`;
    const existing = this.moduleProgress.get(key);
    const rec: StudentModuleProgressRecord = {
      id: existing?.id ?? randomUUID(),
      studentId: input.studentId,
      moduleId: input.moduleId,
      totalRequiredLessons: input.totalRequiredLessons,
      completedLessons: input.completedLessons,
      progressPercentage: input.progressPercentage,
      moduleStatus: input.moduleStatus,
      startedAt: input.startedAt !== undefined ? input.startedAt : (existing?.startedAt ?? null),
      completedAt:
        input.completedAt !== undefined ? input.completedAt : (existing?.completedAt ?? null),
      updatedAt: new Date(),
    };
    this.moduleProgress.set(key, rec);
    return rec;
  }

  async getLessonProgress(
    studentId: string,
    lessonId: string,
  ): Promise<StudentLessonProgressRecord | null> {
    return this.lessonProgress.get(`${studentId}:${lessonId}`) ?? null;
  }

  async listLessonProgressByLessons(
    studentId: string,
    lessonIds: string[],
  ): Promise<StudentLessonProgressRecord[]> {
    return lessonIds
      .map((lid) => this.lessonProgress.get(`${studentId}:${lid}`))
      .filter((r): r is StudentLessonProgressRecord => Boolean(r));
  }

  async listRecentLessonProgress(
    studentId: string,
    limit: number,
  ): Promise<StudentLessonProgressRecord[]> {
    return Array.from(this.lessonProgress.values())
      .filter((p) => p.studentId === studentId)
      .sort((a, b) => (b.lastAccessedAt?.getTime() ?? 0) - (a.lastAccessedAt?.getTime() ?? 0))
      .slice(0, limit);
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
    const key = `${input.studentId}:${input.lessonId}`;
    const existing = this.lessonProgress.get(key);
    const rec: StudentLessonProgressRecord = {
      id: existing?.id ?? randomUUID(),
      studentId: input.studentId,
      lessonId: input.lessonId,
      courseVersionId: input.courseVersionId,
      lessonStatus: input.lessonStatus,
      progressPercentage: input.progressPercentage,
      lastContentBlockId:
        input.lastContentBlockId !== undefined
          ? input.lastContentBlockId
          : (existing?.lastContentBlockId ?? null),
      lastVideoPositionSeconds:
        input.lastVideoPositionSeconds ?? existing?.lastVideoPositionSeconds ?? 0,
      watchedSeconds: input.watchedSeconds ?? existing?.watchedSeconds ?? 0,
      lastDocumentPage: input.lastDocumentPage ?? existing?.lastDocumentPage ?? 1,
      lastClientOccurredAt:
        input.lastClientOccurredAt !== undefined
          ? input.lastClientOccurredAt
          : (existing?.lastClientOccurredAt ?? null),
      firstAccessedAt:
        input.firstAccessedAt !== undefined
          ? input.firstAccessedAt
          : (existing?.firstAccessedAt ?? null),
      lastAccessedAt:
        input.lastAccessedAt !== undefined
          ? input.lastAccessedAt
          : (existing?.lastAccessedAt ?? null),
      completedAt:
        input.completedAt !== undefined ? input.completedAt : (existing?.completedAt ?? null),
      updatedAt: new Date(),
    };
    this.lessonProgress.set(key, rec);
    return rec;
  }

  async findLearningEventByEventId(
    studentId: string,
    eventId: string,
  ): Promise<StudentLearningEventRecord | null> {
    return this.learningEvents.get(`${studentId}:${eventId}`) ?? null;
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
    const rec: StudentLearningEventRecord = {
      id: randomUUID(),
      studentId: input.studentId,
      courseId: input.courseId,
      moduleId: input.moduleId ?? null,
      lessonId: input.lessonId ?? null,
      eventType: input.eventType,
      eventId: input.eventId,
      deviceId: input.deviceId ?? null,
      eventPayload: input.eventPayload,
      occurredAt: input.occurredAt,
      receivedAt: new Date(),
    };
    this.learningEvents.set(`${input.studentId}:${input.eventId}`, rec);
    return rec;
  }

  async listLearningEvents(
    studentId: string,
    limit: number,
  ): Promise<StudentLearningEventRecord[]> {
    return Array.from(this.learningEvents.values())
      .filter((e) => e.studentId === studentId)
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, limit);
  }

  async createResourceAccessLog(input: {
    studentId: string;
    resourceId: string;
    lessonId?: string | null;
    accessType: 'PREVIEW' | 'DOWNLOAD' | 'STREAM';
    deviceId?: string | null;
  }): Promise<StudentResourceAccessLogRecord> {
    const rec: StudentResourceAccessLogRecord = {
      id: randomUUID(),
      studentId: input.studentId,
      resourceId: input.resourceId,
      lessonId: input.lessonId ?? null,
      accessType: input.accessType,
      deviceId: input.deviceId ?? null,
      accessedAt: new Date(),
    };
    this.resourceAccessLogs.push(rec);
    return rec;
  }
}
