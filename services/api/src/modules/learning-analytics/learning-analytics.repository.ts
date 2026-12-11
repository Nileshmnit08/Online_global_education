import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  AnalyticsCalculationRunRecord,
  AnalyticsRecommendationItem,
  LearningAnalyticsRepository,
  StudentAnalyticsSourceData,
} from './interfaces/learning-analytics.interfaces';

@Injectable()
export class PrismaLearningAnalyticsRepository implements LearningAnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getStudentSourceData(studentId: string): Promise<StudentAnalyticsSourceData> {
    const [courseProgress, lessonProgress, submissions, examResults, learningEvents] =
      await Promise.all([
        this.prisma.studentCourseProgress.findMany({ where: { studentId } }),
        this.prisma.studentLessonProgress.findMany({ where: { studentId } }),
        this.prisma.assignmentSubmission.findMany({
          where: { studentId },
          include: {
            assignment: true,
            evaluations: { where: { evaluationStatus: 'PUBLISHED' } },
          },
        }),
        this.prisma.examinationResult.findMany({
          where: { studentId, publishedAt: { not: null } },
          include: {
            attempt: { include: { examination: true } },
          },
        }),
        this.prisma.studentLearningEvent.findMany({
          where: { studentId },
          orderBy: { occurredAt: 'desc' },
          take: 500,
        }),
      ]);

    const totalRequiredLessons = courseProgress.reduce((s, c) => s + c.totalRequiredLessons, 0);
    const completedRequiredLessons = courseProgress.reduce((s, c) => s + c.completedLessons, 0);
    const totalWatchedSeconds = lessonProgress.reduce((s, l) => s + l.watchedSeconds, 0);
    const activeDaysSet = new Set(
      learningEvents.map((e) => e.occurredAt.toISOString().slice(0, 10)),
    );

    const assignments = submissions.map((s) => {
      const latestEval = s.evaluations[0];
      return {
        assignmentId: s.assignmentId,
        subjectId: null,
        status: s.assignment.status,
        dueAt: s.assignment.dueAt,
        isSubmitted: s.submittedAt !== null,
        isLate: s.isLate,
        publishedPercentage: latestEval ? Number(latestEval.percentage) : null,
      };
    });

    const examinations = examResults.map((r) => ({
      examinationId: r.attempt.examinationId,
      attemptId: r.attemptId,
      subjectId: r.attempt.examination.subjectId,
      assessmentType: 'FORMAL_EXAM' as const,
      percentage: Number(r.percentage),
      passStatus: r.passStatus as 'PASS' | 'FAIL',
      submittedAt: r.attempt.submittedAt,
    }));

    return {
      enrolledCoursesCount: courseProgress.length,
      totalRequiredLessons,
      completedRequiredLessons,
      validatedLearningMinutes: Math.round(totalWatchedSeconds / 60),
      activeLearningDays: activeDaysSet.size,
      lastActivityAt: learningEvents[0]?.occurredAt ?? null,
      assignments,
      examinations,
      subjectBreakdown: [],
      topicAssessments: [],
    };
  }

  async listStudentIdsForTutor(tutorUserId: string): Promise<string[]> {
    const tutorProfile = await this.prisma.tutorProfile.findUnique({
      where: { userId: tutorUserId },
      select: { id: true },
    });
    if (!tutorProfile) return [];
    const expertise = await this.prisma.tutorSubjectExpertise.findMany({
      where: { tutorId: tutorProfile.id, courseId: { not: null } },
      select: { courseId: true },
    });
    const courseIds = expertise.map((e) => e.courseId!).filter(Boolean);
    if (courseIds.length === 0) return [];
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId: { in: courseIds }, status: { in: ['ACTIVE', 'IN_PROGRESS', 'COMPLETED'] } },
      select: { studentId: true },
    });
    return Array.from(new Set(enrolments.map((e) => e.studentId)));
  }

  async listStudentIdsForCourse(courseId: string): Promise<string[]> {
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId, status: { in: ['ACTIVE', 'IN_PROGRESS', 'COMPLETED'] } },
      select: { studentId: true },
    });
    return Array.from(new Set(enrolments.map((e) => e.studentId)));
  }

  async listStudentIdsForInstitution(institutionId: string): Promise<string[]> {
    const profiles = await this.prisma.studentProfile.findMany({
      where: { institutionId },
      select: { userId: true },
    });
    return profiles.map((p) => p.userId);
  }

  async getUserInstitutionIds(userId: string): Promise<string[]> {
    const profile = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { institutionId: true },
    });
    return profile?.institutionId ? [profile.institutionId] : [];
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
    await this.prisma.analyticsStudentSnapshot.upsert({
      where: {
        studentId_snapshotDate: {
          studentId: input.studentId,
          snapshotDate: input.snapshotDate,
        },
      },
      create: {
        studentId: input.studentId,
        snapshotDate: input.snapshotDate,
        courseCompletionPercentage: input.courseCompletionPercentage,
        assignmentSubmissionRate: input.assignmentSubmissionRate,
        assignmentAverage: input.assignmentAverage,
        examinationAverage: input.examinationAverage,
        activeLearningDays: input.activeLearningDays,
        totalLearningMinutes: input.totalLearningMinutes,
      },
      update: {
        courseCompletionPercentage: input.courseCompletionPercentage,
        assignmentSubmissionRate: input.assignmentSubmissionRate,
        assignmentAverage: input.assignmentAverage,
        examinationAverage: input.examinationAverage,
        activeLearningDays: input.activeLearningDays,
        totalLearningMinutes: input.totalLearningMinutes,
        calculatedAt: new Date(),
      },
    });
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
    await this.prisma.analyticsRecommendation.deleteMany({
      where: { studentId, recommendationStatus: 'ACTIVE' },
    });
    if (items.length === 0) return [];
    const created = await Promise.all(
      items.map((item) =>
        this.prisma.analyticsRecommendation.create({
          data: {
            studentId,
            recommendationType: item.recommendationType,
            sourceModule: item.sourceModule,
            sourceRecordId: item.sourceRecordId ?? null,
            title: item.title,
            description: item.description,
            reason: item.reason,
            priority: item.priority,
            recommendationStatus: 'ACTIVE',
            expiresAt: item.expiresAt ?? null,
          },
        }),
      ),
    );
    return created.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      recommendationType: r.recommendationType,
      sourceModule: r.sourceModule,
      sourceRecordId: r.sourceRecordId,
      title: r.title,
      description: r.description,
      reason: r.reason,
      priority: r.priority as 'HIGH' | 'MEDIUM' | 'LOW',
      recommendationStatus: r.recommendationStatus as 'ACTIVE' | 'DISMISSED' | 'COMPLETED',
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    }));
  }

  async listStudentRecommendations(studentId: string): Promise<AnalyticsRecommendationItem[]> {
    const rows = await this.prisma.analyticsRecommendation.findMany({
      where: { studentId, recommendationStatus: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      recommendationType: r.recommendationType,
      sourceModule: r.sourceModule,
      sourceRecordId: r.sourceRecordId,
      title: r.title,
      description: r.description,
      reason: r.reason,
      priority: r.priority as 'HIGH' | 'MEDIUM' | 'LOW',
      recommendationStatus: r.recommendationStatus as 'ACTIVE' | 'DISMISSED' | 'COMPLETED',
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    }));
  }

  async createCalculationRun(input: {
    calculationType: string;
    scopeType: string;
    scopeId?: string | null;
  }): Promise<AnalyticsCalculationRunRecord> {
    const row = await this.prisma.analyticsCalculationRun.create({
      data: {
        calculationType: input.calculationType,
        scopeType: input.scopeType,
        scopeId: input.scopeId ?? null,
        calculationStatus: 'RUNNING',
      },
    });
    return {
      ...row,
      calculationStatus: row.calculationStatus as 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
    };
  }

  async completeCalculationRun(
    runId: string,
    status: 'COMPLETED' | 'FAILED',
    errorDetails?: string | null,
  ): Promise<AnalyticsCalculationRunRecord> {
    const row = await this.prisma.analyticsCalculationRun.update({
      where: { id: runId },
      data: {
        calculationStatus: status,
        completedAt: new Date(),
        errorDetails: errorDetails ?? null,
      },
    });
    return {
      ...row,
      calculationStatus: row.calculationStatus as 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
    };
  }

  async getCalculationRunById(runId: string): Promise<AnalyticsCalculationRunRecord | null> {
    const row = await this.prisma.analyticsCalculationRun.findUnique({ where: { id: runId } });
    return row
      ? {
          ...row,
          calculationStatus: row.calculationStatus as 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
        }
      : null;
  }

  async appendAuditLog(input: {
    actorUserId: string;
    action: string;
    metricCode?: string | null;
    scopeType?: string | null;
    scopeId?: string | null;
  }): Promise<void> {
    await this.prisma.analyticsAuditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        metricCode: input.metricCode ?? null,
        scopeType: input.scopeType ?? null,
        scopeId: input.scopeId ?? null,
      },
    });
  }
}
