import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { LearningDeliveryRepository } from '../learning-delivery/interfaces/learning-delivery.interfaces';
import { LEARNING_DELIVERY_REPOSITORY } from '../learning-delivery/learning-delivery.service';
import {
  AnalyticsFilterQueryDto,
  ConfigureWeightsDto,
  RecalculateAnalyticsDto,
} from './dto/learning-analytics.dto';
import {
  LearningAnalyticsRepository,
  OverallScoreWeights,
  PerformanceCategory,
  StudentAnalyticsOverview,
  SubjectAnalyticsItem,
  TopicAnalyticsItem,
} from './interfaces/learning-analytics.interfaces';
import { RecommendationService } from './services/recommendation.service';

export const LEARNING_ANALYTICS_REPOSITORY = 'LEARNING_ANALYTICS_REPOSITORY';

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'ACADEMIC_MANAGER',
  'CONTENT_MANAGER',
  'INSTITUTION_ADMIN',
]);

@Injectable()
export class LearningAnalyticsService {
  private weights: OverallScoreWeights = {
    examinationWeight: 40,
    assignmentWeight: 30,
    courseCompletionWeight: 20,
    consistencyWeight: 10,
  };

  constructor(
    @Inject(LEARNING_ANALYTICS_REPOSITORY)
    private readonly repo: LearningAnalyticsRepository,
    @Inject(LEARNING_DELIVERY_REPOSITORY)
    private readonly deliveryRepo: LearningDeliveryRepository,
    private readonly recommendationService: RecommendationService,
  ) {}

  configureWeights(dto: ConfigureWeightsDto, actor: AuthenticatedUser): OverallScoreWeights {
    this.assertAdmin(actor);
    const total =
      dto.examinationWeight +
      dto.assignmentWeight +
      dto.courseCompletionWeight +
      dto.consistencyWeight;
    if (Math.abs(total - 100) > 0.01) {
      throw new BadRequestException('KPI weights must sum to 100%.');
    }
    this.weights = { ...dto };
    return this.weights;
  }

  async getStudentOverview(
    studentId: string,
    query?: AnalyticsFilterQueryDto,
    courseIds?: string[],
  ): Promise<StudentAnalyticsOverview> {
    const source = await this.repo.getStudentSourceData(studentId, courseIds);
    const courseCompletion =
      source.totalRequiredLessons > 0
        ? Number(((source.completedRequiredLessons / source.totalRequiredLessons) * 100).toFixed(2))
        : null;

    // Exclude CANCELLED assignments
    const eligibleAssignments = source.assignments.filter((a) => a.status !== 'CANCELLED');
    const submittedCount = eligibleAssignments.filter((a) => a.isSubmitted).length;
    const assignmentSubmissionRate =
      eligibleAssignments.length > 0
        ? Number(((submittedCount / eligibleAssignments.length) * 100).toFixed(2))
        : null;

    // Only published assignment evaluations count
    const scoredAssignments = eligibleAssignments.filter((a) => a.publishedPercentage !== null);
    const assignmentAverage =
      scoredAssignments.length > 0
        ? Number(
            (
              scoredAssignments.reduce((s, a) => s + (a.publishedPercentage ?? 0), 0) /
              scoredAssignments.length
            ).toFixed(2),
          )
        : null;

    // Keep practice quizzes separate when assessmentType filter is FORMAL_EXAM (default formal or all)
    const eligibleExams = source.examinations.filter((e) => {
      if (query?.assessmentType && query.assessmentType !== 'ALL') {
        return e.assessmentType === query.assessmentType;
      }
      return e.assessmentType === 'FORMAL_EXAM';
    });
    const examAverage =
      eligibleExams.length > 0
        ? Number(
            (eligibleExams.reduce((s, e) => s + e.percentage, 0) / eligibleExams.length).toFixed(2),
          )
        : null;

    const consistencyPct = Math.min(100, Number(((source.activeLearningDays / 7) * 100).toFixed(2)));

    // Only compute overall score when at least course completion and one assessment metric exist
    const hasSufficientData =
      courseCompletion !== null && (examAverage !== null || assignmentAverage !== null);

    let overallPerformanceScore: number | null = null;
    if (hasSufficientData) {
      let weightedSum = 0;
      let activeWeight = 0;

      if (examAverage !== null) {
        weightedSum += examAverage * this.weights.examinationWeight;
        activeWeight += this.weights.examinationWeight;
      }
      if (assignmentAverage !== null) {
        weightedSum += assignmentAverage * this.weights.assignmentWeight;
        activeWeight += this.weights.assignmentWeight;
      }
      if (courseCompletion !== null) {
        weightedSum += courseCompletion * this.weights.courseCompletionWeight;
        activeWeight += this.weights.courseCompletionWeight;
      }
      weightedSum += consistencyPct * this.weights.consistencyWeight;
      activeWeight += this.weights.consistencyWeight;

      overallPerformanceScore =
        activeWeight > 0 ? Number((weightedSum / activeWeight).toFixed(2)) : null;
    }

    return {
      studentId,
      dataFreshnessAt: new Date().toISOString(),
      hasSufficientData,
      overallPerformanceScore,
      overallCategory: this.categorizeScore(overallPerformanceScore),
      courseCompletionPercentage: courseCompletion,
      totalCoursesEnrolled: source.enrolledCoursesCount,
      lessonsCompleted: source.completedRequiredLessons,
      assignmentSubmissionRate,
      assignmentAveragePercentage: assignmentAverage,
      examinationAveragePercentage: examAverage,
      activeLearningDays: source.activeLearningDays,
      totalLearningMinutes: source.validatedLearningMinutes,
      weightsApplied: this.weights,
    };
  }

  async getStudentSubjectAnalytics(studentId: string, courseIds?: string[]): Promise<SubjectAnalyticsItem[]> {
    const source = await this.repo.getStudentSourceData(studentId, courseIds);
    return source.subjectBreakdown.map((sub) => {
      const subExams = source.examinations.filter(
        (e) => e.subjectId === sub.subjectId && e.assessmentType === 'FORMAL_EXAM',
      );
      const subAssignments = source.assignments.filter(
        (a) =>
          a.subjectId === sub.subjectId &&
          a.status !== 'CANCELLED' &&
          a.publishedPercentage !== null,
      );
      const scores = [
        ...subExams.map((e) => e.percentage),
        ...subAssignments.map((a) => a.publishedPercentage!),
      ];
      const avg =
        scores.length > 0
          ? Number((scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2))
          : null;
      return {
        subjectId: sub.subjectId,
        subjectName: sub.subjectName,
        assessmentAverage: avg,
        completedLessons: sub.completedLessons,
        totalRequiredLessons: sub.totalRequiredLessons,
        learningMinutes: sub.learningMinutes,
        performanceCategory: this.categorizeScore(avg),
      };
    });
  }

  async getStudentTopicAnalytics(studentId: string): Promise<TopicAnalyticsItem[]> {
    const source = await this.repo.getStudentSourceData(studentId);
    const byTopic = new Map<string, Array<{ score: number; completion: number }>>();
    for (const item of source.topicAssessments) {
      if (!byTopic.has(item.topicId)) byTopic.set(item.topicId, []);
      byTopic.get(item.topicId)!.push({
        score: item.scorePercentage,
        completion: item.completionPercentage,
      });
    }

    const items: TopicAnalyticsItem[] = [];
    for (const [topicId, rows] of byTopic.entries()) {
      const avg = Number((rows.reduce((s, r) => s + r.score, 0) / rows.length).toFixed(2));
      const latest = rows[rows.length - 1].score;
      const comp = rows[rows.length - 1].completion;
      items.push({
        topicId,
        assessmentCount: rows.length,
        averageScore: avg,
        latestScore: latest,
        completionPercentage: comp,
        performanceCategory: this.categorizeScore(avg),
      });
    }
    return items;
  }

  async getStudentAssignmentAnalytics(studentId: string, courseIds?: string[]) {
    const source = await this.repo.getStudentSourceData(studentId, courseIds);
    const eligible = source.assignments.filter((a) => a.status !== 'CANCELLED');
    const submitted = eligible.filter((a) => a.isSubmitted);
    const late = submitted.filter((a) => a.isLate);
    const evaluated = eligible.filter((a) => a.publishedPercentage !== null);
    const avg =
      evaluated.length > 0
        ? Number(
            (
              evaluated.reduce((s, a) => s + (a.publishedPercentage ?? 0), 0) / evaluated.length
            ).toFixed(2),
          )
        : null;

    return {
      assignedCount: eligible.length,
      submittedCount: submitted.length,
      pendingCount: eligible.length - submitted.length,
      lateCount: late.length,
      evaluatedCount: evaluated.length,
      submissionRate:
        eligible.length > 0
          ? Number(((submitted.length / eligible.length) * 100).toFixed(2))
          : null,
      averageMarksPercentage: avg,
    };
  }

  async getStudentExaminationAnalytics(
    studentId: string,
    assessmentType: 'FORMAL_EXAM' | 'PRACTICE_QUIZ' | 'ALL' = 'FORMAL_EXAM',
    courseIds?: string[],
  ) {
    const source = await this.repo.getStudentSourceData(studentId, courseIds);
    const formalExams = source.examinations.filter((e) => e.assessmentType === 'FORMAL_EXAM');
    const practiceQuizzes = source.examinations.filter((e) => e.assessmentType === 'PRACTICE_QUIZ');
    const target =
      assessmentType === 'ALL'
        ? source.examinations
        : assessmentType === 'PRACTICE_QUIZ'
          ? practiceQuizzes
          : formalExams;

    const scores = target.map((e) => e.percentage);
    const avg =
      scores.length > 0
        ? Number((scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2))
        : null;
    const passed = target.filter((e) => e.passStatus === 'PASS').length;

    return {
      assessmentTypeFilter: assessmentType,
      attemptedCount: target.length,
      averageScorePercentage: avg,
      highestScorePercentage: scores.length > 0 ? Math.max(...scores) : null,
      lowestScorePercentage: scores.length > 0 ? Math.min(...scores) : null,
      passPercentage:
        target.length > 0 ? Number(((passed / target.length) * 100).toFixed(2)) : null,
      formalExamCount: formalExams.length,
      practiceQuizCount: practiceQuizzes.length,
    };
  }

  async getStudentEngagementAnalytics(studentId: string) {
    const source = await this.repo.getStudentSourceData(studentId);
    return {
      activeLearningDays: source.activeLearningDays,
      validatedLearningMinutes: source.validatedLearningMinutes,
      lessonsCompleted: source.completedRequiredLessons,
      totalRequiredLessons: source.totalRequiredLessons,
      lastActivityAt: source.lastActivityAt,
    };
  }

  async getStudentRecommendations(studentId: string) {
    const source = await this.repo.getStudentSourceData(studentId);
    const generated = this.recommendationService.generateRulesBasedRecommendations(source);
    return this.repo.replaceStudentRecommendations(studentId, generated);
  }

  // Parent endpoints
  async getParentChildOverview(studentId: string, actor: AuthenticatedUser) {
    await this.assertParentAuthorized(actor.userId, studentId);
    return this.getStudentOverview(studentId);
  }

  async getParentChildSubjects(studentId: string, actor: AuthenticatedUser) {
    await this.assertParentAuthorized(actor.userId, studentId);
    return this.getStudentSubjectAnalytics(studentId);
  }

  async getParentChildProgress(studentId: string, actor: AuthenticatedUser) {
    await this.assertParentAuthorized(actor.userId, studentId);
    const [overview, assignments, examinations, engagement] = await Promise.all([
      this.getStudentOverview(studentId),
      this.getStudentAssignmentAnalytics(studentId),
      this.getStudentExaminationAnalytics(studentId, 'FORMAL_EXAM'),
      this.getStudentEngagementAnalytics(studentId),
    ]);
    return { overview, assignments, examinations, engagement };
  }

  // Tutor endpoints. A tutor sees what happened on their own courses, not the student's whole record.
  async getTutorStudentsSummary(actor: AuthenticatedUser) {
    const courseIds = await this.repo.listCourseIdsForTutor(actor.userId);
    const studentIds = await this.repo.listStudentIdsForTutor(actor.userId);
    return Promise.all(studentIds.map((sid) => this.getStudentOverview(sid, undefined, courseIds)));
  }

  async getTutorCourseAnalytics(courseId: string, actor: AuthenticatedUser) {
    if (!this.isAdmin(actor) && !(await this.repo.listCourseIdsForTutor(actor.userId)).includes(courseId)) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
    const students = await this.repo.listStudentIdsForCourse(courseId);
    const overviews = await Promise.all(students.map((sid) => this.getStudentOverview(sid, undefined, [courseId])));
    return {
      courseId,
      learnerCount: overviews.length,
      learners: overviews,
    };
  }

  async getTutorStudentDetail(studentId: string, actor: AuthenticatedUser) {
    let courseIds: string[] | undefined;
    if (!this.isAdmin(actor)) {
      const allowedStudents = await this.repo.listStudentIdsForTutor(actor.userId);
      if (!allowedStudents.includes(studentId)) {
        throw new ForbiddenException('Student is outside your assigned academic scope.');
      }
      courseIds = await this.repo.listCourseIdsForTutor(actor.userId);
    }
    const [overview, subjects, assignments, examinations] = await Promise.all([
      this.getStudentOverview(studentId, undefined, courseIds),
      this.getStudentSubjectAnalytics(studentId, courseIds),
      this.getStudentAssignmentAnalytics(studentId, courseIds),
      this.getStudentExaminationAnalytics(studentId, 'ALL', courseIds),
    ]);
    return { overview, subjects, assignments, examinations };
  }

  // Admin endpoints
  async getAdminInstitutionOverview(institutionId: string, actor: AuthenticatedUser) {
    this.assertAdmin(actor);
    if (!actor.roles.includes('SUPER_ADMIN') && !actor.roles.includes('PLATFORM_ADMIN')) {
      const userInstitutions = await this.repo.getUserInstitutionIds(actor.userId);
      if (userInstitutions.length > 0 && !userInstitutions.includes(institutionId)) {
        throw new ForbiddenException('Cross-institution analytics access is denied.');
      }
    }

    const studentIds = await this.repo.listStudentIdsForInstitution(institutionId);
    const overviews = await Promise.all(studentIds.map((sid) => this.getStudentOverview(sid)));
    const scored = overviews.filter((o) => o.overallPerformanceScore !== null);
    const avgScore =
      scored.length > 0
        ? Number(
            (
              scored.reduce((s, o) => s + (o.overallPerformanceScore ?? 0), 0) / scored.length
            ).toFixed(2),
          )
        : null;

    await this.repo.appendAuditLog({
      actorUserId: actor.userId,
      action: 'VIEW_INSTITUTION_ANALYTICS',
      scopeType: 'INSTITUTION',
      scopeId: institutionId,
    });

    return {
      institutionId,
      totalStudents: studentIds.length,
      averageOverallPerformanceScore: avgScore,
      students: overviews,
    };
  }

  async recalculateAnalytics(dto: RecalculateAnalyticsDto, actor: AuthenticatedUser) {
    this.assertAdmin(actor);
    const run = await this.repo.createCalculationRun({
      calculationType: dto.calculationType ?? 'FULL_SNAPSHOT',
      scopeType: dto.scopeType,
      scopeId: dto.scopeId ?? null,
    });

    try {
      const studentIds =
        dto.scopeType === 'STUDENT' && dto.scopeId
          ? [dto.scopeId]
          : dto.scopeType === 'COURSE' && dto.scopeId
            ? await this.repo.listStudentIdsForCourse(dto.scopeId)
            : dto.scopeType === 'INSTITUTION' && dto.scopeId
              ? await this.repo.listStudentIdsForInstitution(dto.scopeId)
              : [];

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      for (const sid of studentIds) {
        const overview = await this.getStudentOverview(sid);
        await this.repo.upsertStudentSnapshot({
          studentId: sid,
          snapshotDate: today,
          courseCompletionPercentage: overview.courseCompletionPercentage,
          assignmentSubmissionRate: overview.assignmentSubmissionRate,
          assignmentAverage: overview.assignmentAveragePercentage,
          examinationAverage: overview.examinationAveragePercentage,
          activeLearningDays: overview.activeLearningDays,
          totalLearningMinutes: overview.totalLearningMinutes,
        });
      }

      await this.repo.appendAuditLog({
        actorUserId: actor.userId,
        action: 'RECALCULATE_ANALYTICS',
        scopeType: dto.scopeType,
        scopeId: dto.scopeId ?? null,
      });

      return this.repo.completeCalculationRun(run.id, 'COMPLETED');
    } catch (err) {
      await this.repo.completeCalculationRun(
        run.id,
        'FAILED',
        err instanceof Error ? err.message : 'Recalculation failed',
      );
      throw err;
    }
  }

  async getCalculationRun(runId: string, actor: AuthenticatedUser) {
    this.assertAdmin(actor);
    const run = await this.repo.getCalculationRunById(runId);
    if (!run) throw new NotFoundException(`Calculation run ${runId} not found.`);
    return run;
  }

  private categorizeScore(score: number | null): PerformanceCategory {
    if (score === null) return 'INSUFFICIENT_DATA';
    if (score >= 80) return 'STRONG';
    if (score >= 65) return 'GOOD';
    if (score >= 45) return 'NEEDS_ATTENTION';
    return 'CRITICAL';
  }

  private async assertParentAuthorized(parentId: string, studentId: string): Promise<void> {
    const ok = await this.deliveryRepo.isParentAuthorizedForStudent(parentId, studentId);
    if (!ok) {
      throw new ForbiddenException('Active guardian relationship is required for child analytics.');
    }
  }

  private isAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.has(r));
  }

  private assertAdmin(actor: AuthenticatedUser): void {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenException('Administrative role is required.');
    }
  }
}
