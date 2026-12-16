import { randomUUID } from 'crypto';
import {
  AnalyticsCalculationRunRecord,
  AnalyticsRecommendationItem,
  LearningAnalyticsRepository,
  StudentAnalyticsSourceData,
  StudentOverviewAggregate,
} from '../interfaces/learning-analytics.interfaces';
import { overviewInputsFromSource } from '../student-overview-inputs';

export class InMemoryLearningAnalyticsRepository implements LearningAnalyticsRepository {
  public sourceData = new Map<string, StudentAnalyticsSourceData>();
  public tutorStudents = new Map<string, string[]>();
  public courseStudents = new Map<string, string[]>();
  public institutionStudents = new Map<string, string[]>();
  public userInstitutions = new Map<string, string[]>();
  public snapshots = new Map<string, unknown>();
  public recommendations = new Map<string, AnalyticsRecommendationItem[]>();
  public runs = new Map<string, AnalyticsCalculationRunRecord>();
  public auditLogs: Array<{ actorUserId: string; action: string }> = [];

  seedStudentSource(studentId: string, data: StudentAnalyticsSourceData): void {
    this.sourceData.set(studentId, data);
  }

  seedTutorStudents(tutorId: string, studentIds: string[]): void {
    this.tutorStudents.set(tutorId, studentIds);
  }

  seedCourseStudents(courseId: string, studentIds: string[]): void {
    this.courseStudents.set(courseId, studentIds);
  }

  seedInstitutionStudents(institutionId: string, studentIds: string[]): void {
    this.institutionStudents.set(institutionId, studentIds);
  }

  seedUserInstitutions(userId: string, institutionIds: string[]): void {
    this.userInstitutions.set(userId, institutionIds);
  }

  public tutorCourses = new Map<string, string[]>();
  /** The course filter each read was asked for, so tests can see that tutors are scoped. */
  public sourceReads: Array<{ studentId: string; courseIds?: string[] }> = [];

  async listCourseIdsForTutor(tutorUserId: string): Promise<string[]> {
    return this.tutorCourses.get(tutorUserId) ?? [];
  }

  async getStudentSourceDataMany(studentIds: string[], courseIds?: string[]): Promise<Map<string, StudentAnalyticsSourceData>> {
    const result = new Map<string, StudentAnalyticsSourceData>();
    for (const id of studentIds) result.set(id, await this.getStudentSourceData(id, courseIds));
    return result;
  }

  /** Students of the given courses (as seeded with `seedCourseStudents`), totalled from their source data. */
  async getStudentOverviewAggregates(courseIds: string[]): Promise<StudentOverviewAggregate[]> {
    const students = [...new Set(courseIds.flatMap((id) => this.courseStudents.get(id) ?? []))];
    const rows: StudentOverviewAggregate[] = [];
    for (const studentId of students) {
      rows.push({ studentId, ...overviewInputsFromSource(await this.getStudentSourceData(studentId, courseIds)) });
    }
    return rows;
  }

  async getStudentOverviewAggregatesPage(courseIds: string[], page: { limit: number; offset: number }): Promise<{ total: number; rows: StudentOverviewAggregate[] }> {
    const all = (await this.getStudentOverviewAggregates(courseIds)).sort((a, b) => a.studentId.localeCompare(b.studentId));
    return { total: all.length, rows: all.slice(page.offset, page.offset + page.limit) };
  }

  async getStudentSourceData(studentId: string, courseIds?: string[]): Promise<StudentAnalyticsSourceData> {
    this.sourceReads.push({ studentId, courseIds });
    return (
      this.sourceData.get(studentId) ?? {
        enrolledCoursesCount: 0,
        totalRequiredLessons: 0,
        completedRequiredLessons: 0,
        validatedLearningMinutes: 0,
        activeLearningDays: 0,
        lastActivityAt: null,
        assignments: [],
        examinations: [],
        subjectBreakdown: [],
        topicAssessments: [],
      }
    );
  }

  async listStudentIdsForTutor(tutorUserId: string): Promise<string[]> {
    return this.tutorStudents.get(tutorUserId) ?? [];
  }

  async listStudentIdsForCourse(courseId: string): Promise<string[]> {
    return this.courseStudents.get(courseId) ?? [];
  }

  async listStudentIdsByCourse(courseIds: string[]): Promise<Map<string, string[]>> {
    return new Map(courseIds.map((id) => [id, [...new Set(this.courseStudents.get(id) ?? [])]]));
  }

  async listStudentIdsForInstitution(institutionId: string): Promise<string[]> {
    return this.institutionStudents.get(institutionId) ?? [];
  }

  async getUserInstitutionIds(userId: string): Promise<string[]> {
    return this.userInstitutions.get(userId) ?? [];
  }

  async upsertStudentSnapshot(input: {
    studentId: string;
    snapshotDate: Date;
    courseCompletionPercentage: number | null;
    assignmentSubmissionRate: number | null;
    assignmentAverage: number | null;
    examinationAverage: number | null;
    activeLearningDays: number;
    totalLearningMinutes: number;
  }): Promise<void> {
    this.snapshots.set(`${input.studentId}:${input.snapshotDate.toISOString().slice(0, 10)}`, input);
  }

  async replaceStudentRecommendations(
    studentId: string,
    items: Array<{
      recommendationType: string;
      sourceModule: string;
      sourceRecordId?: string | null;
      title: string;
      description: string;
      reason: string;
      priority: 'HIGH' | 'MEDIUM' | 'LOW';
      expiresAt?: Date | null;
    }>,
  ): Promise<AnalyticsRecommendationItem[]> {
    const saved: AnalyticsRecommendationItem[] = items.map((item) => ({
      id: randomUUID(),
      studentId,
      recommendationType: item.recommendationType,
      sourceModule: item.sourceModule,
      sourceRecordId: item.sourceRecordId ?? null,
      title: item.title,
      description: item.description,
      reason: item.reason,
      priority: item.priority,
      recommendationStatus: 'ACTIVE',
      createdAt: new Date(),
      expiresAt: item.expiresAt ?? null,
    }));
    this.recommendations.set(studentId, saved);
    return saved;
  }

  async listStudentRecommendations(studentId: string): Promise<AnalyticsRecommendationItem[]> {
    return this.recommendations.get(studentId) ?? [];
  }

  async createCalculationRun(input: {
    calculationType: string;
    scopeType: string;
    scopeId?: string | null;
  }): Promise<AnalyticsCalculationRunRecord> {
    const rec: AnalyticsCalculationRunRecord = {
      id: randomUUID(),
      calculationType: input.calculationType,
      scopeType: input.scopeType,
      scopeId: input.scopeId ?? null,
      calculationStatus: 'RUNNING',
      startedAt: new Date(),
      completedAt: null,
      errorDetails: null,
    };
    this.runs.set(rec.id, rec);
    return rec;
  }

  async completeCalculationRun(
    runId: string,
    status: 'COMPLETED' | 'FAILED',
    errorDetails?: string | null,
  ): Promise<AnalyticsCalculationRunRecord> {
    const existing = this.runs.get(runId)!;
    const updated: AnalyticsCalculationRunRecord = {
      ...existing,
      calculationStatus: status,
      completedAt: new Date(),
      errorDetails: errorDetails ?? null,
    };
    this.runs.set(runId, updated);
    return updated;
  }

  async getCalculationRunById(runId: string): Promise<AnalyticsCalculationRunRecord | null> {
    return this.runs.get(runId) ?? null;
  }

  async appendAuditLog(input: { actorUserId: string; action: string }): Promise<void> {
    this.auditLogs.push({ actorUserId: input.actorUserId, action: input.action });
  }
}
