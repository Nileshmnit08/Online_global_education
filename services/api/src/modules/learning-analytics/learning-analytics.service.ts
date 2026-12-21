import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../database/prisma.service';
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
  StudentAnalyticsSourceData,
  StudentOverviewInputs,
  SubjectAnalyticsItem,
  TopicAnalyticsItem,
} from './interfaces/learning-analytics.interfaces';
import { RecommendationService } from './services/recommendation.service';
import { overviewInputsFromSource } from './student-overview-inputs';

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
    @Optional() private readonly prisma?: PrismaService,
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
    /** Figures already read for this student (for many students at once); read here when not given. */
    preloaded?: StudentAnalyticsSourceData,
  ): Promise<StudentAnalyticsOverview> {
    const source = preloaded ?? (await this.repo.getStudentSourceData(studentId, courseIds));
    return this.overviewFromInputs(studentId, overviewInputsFromSource(source, query?.assessmentType));
  }

  /**
   * The overview of a student from already-totalled figures. This is the one place the overview is calculated, so a
   * student read record by record and one read from database aggregates get the same numbers.
   */
  private overviewFromInputs(studentId: string, inputs: StudentOverviewInputs): StudentAnalyticsOverview {
    const courseCompletion =
      inputs.totalRequiredLessons > 0
        ? Number(((inputs.completedRequiredLessons / inputs.totalRequiredLessons) * 100).toFixed(2))
        : null;

    // CANCELLED assignments are already left out of the inputs.
    const assignmentSubmissionRate =
      inputs.eligibleAssignments > 0
        ? Number(((inputs.submittedAssignments / inputs.eligibleAssignments) * 100).toFixed(2))
        : null;

    // Only published assignment evaluations count
    const assignmentAverage =
      inputs.scoredAssignments > 0
        ? Number((inputs.assignmentPercentageSum / inputs.scoredAssignments).toFixed(2))
        : null;

    const examAverage =
      inputs.examCount > 0 ? Number((inputs.examPercentageSum / inputs.examCount).toFixed(2)) : null;

    const consistencyPct = Math.min(100, Number(((inputs.activeLearningDays / 7) * 100).toFixed(2)));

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
      totalCoursesEnrolled: inputs.enrolledCoursesCount,
      lessonsCompleted: inputs.completedRequiredLessons,
      assignmentSubmissionRate,
      assignmentAveragePercentage: assignmentAverage,
      examinationAveragePercentage: examAverage,
      activeLearningDays: inputs.activeLearningDays,
      totalLearningMinutes: inputs.validatedLearningMinutes,
      weightsApplied: this.weights,
    };
  }

  async getStudentSubjectAnalytics(studentId: string, courseIds?: string[], preloaded?: StudentAnalyticsSourceData): Promise<SubjectAnalyticsItem[]> {
    const source = preloaded ?? (await this.repo.getStudentSourceData(studentId, courseIds));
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

  async getStudentAssignmentAnalytics(studentId: string, courseIds?: string[], preloaded?: StudentAnalyticsSourceData) {
    const source = preloaded ?? (await this.repo.getStudentSourceData(studentId, courseIds));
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
    preloaded?: StudentAnalyticsSourceData,
  ) {
    const source = preloaded ?? (await this.repo.getStudentSourceData(studentId, courseIds));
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
  // A parent sees progress with VIEW_PROGRESS. Marks are shown only with the matching permission:
  // exam figures with VIEW_RESULTS, assignment figures with VIEW_ASSIGNMENTS. What is held back is
  // named in `withheld`, so a hidden figure is not read as a missing one.
  async getParentChildOverview(studentId: string, actor: AuthenticatedUser) {
    const granted = await this.assertParentAuthorized(actor.userId, studentId);
    return this.redactOverviewForParent(await this.getStudentOverview(studentId), granted);
  }

  async getParentChildSubjects(studentId: string, actor: AuthenticatedUser) {
    const granted = await this.assertParentAuthorized(actor.userId, studentId);
    const subjects = await this.getStudentSubjectAnalytics(studentId);
    // A subject average mixes exam and assignment marks, so it needs both.
    if (granted.has('VIEW_RESULTS') && granted.has('VIEW_ASSIGNMENTS')) return subjects;
    return subjects.map((s) => ({
      ...s,
      assessmentAverage: null,
      performanceCategory: 'INSUFFICIENT_DATA' as PerformanceCategory,
      withheld: ['assessmentAverage'],
    }));
  }

  async getParentChildProgress(studentId: string, actor: AuthenticatedUser) {
    const granted = await this.assertParentAuthorized(actor.userId, studentId);
    const [overview, assignments, examinations, engagement] = await Promise.all([
      this.getStudentOverview(studentId),
      granted.has('VIEW_ASSIGNMENTS') ? this.getStudentAssignmentAnalytics(studentId) : null,
      granted.has('VIEW_RESULTS') ? this.getStudentExaminationAnalytics(studentId, 'FORMAL_EXAM') : null,
      this.getStudentEngagementAnalytics(studentId),
    ]);
    return { overview: this.redactOverviewForParent(overview, granted), assignments, examinations, engagement };
  }

  private redactOverviewForParent(overview: StudentAnalyticsOverview, granted: Set<string>) {
    const withheld: string[] = [];
    const view = { ...overview };
    if (!granted.has('VIEW_RESULTS')) {
      view.examinationAveragePercentage = null;
      withheld.push('examinationAveragePercentage');
    }
    if (!granted.has('VIEW_ASSIGNMENTS')) {
      view.assignmentAveragePercentage = null;
      view.assignmentSubmissionRate = null;
      withheld.push('assignmentAveragePercentage', 'assignmentSubmissionRate');
    }
    if (withheld.length > 0) {
      // The overall score is built from the marks held back, so it is held back too.
      view.overallPerformanceScore = null;
      view.overallCategory = 'INSUFFICIENT_DATA';
      withheld.push('overallPerformanceScore');
    }
    return { ...view, withheld };
  }

  // Tutor endpoints. A tutor sees what happened on their own courses, not the student's whole record.
  async getTutorStudentsSummary(actor: AuthenticatedUser) {
    // The tutor's own courses are the only scope: students are those enrolled on them, and only records of those
    // courses are counted. The figures are totalled in the database, one row per student.
    const courseIds = await this.repo.listCourseIdsForTutor(actor.userId);
    if (courseIds.length === 0) return [];
    const rows = await this.repo.getStudentOverviewAggregates(courseIds);
    return rows.map((row) => this.overviewFromInputs(row.studentId, row));
  }

  /**
   * One page of the tutor's students with the three figures the progress page shows (EDU-PERF-007). The figures are the
   * overview's own (`overviewFromInputs`), worked out in the database for the page's students only; a student's row is the
   * same here as in `getTutorStudentsSummary`. Same scope rule: only the tutor's own courses, nothing from the request.
   */
  async getTutorProgressPage(actor: AuthenticatedUser, query: { page?: number; pageSize?: number }) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const courseIds = await this.repo.listCourseIdsForTutor(actor.userId);
    const { total, rows } = await this.repo.getStudentOverviewAggregatesPage(courseIds, { limit: pageSize, offset: (page - 1) * pageSize });
    return {
      items: rows.map((row) => {
        const o = this.overviewFromInputs(row.studentId, row);
        return { studentId: o.studentId, overallCategory: o.overallCategory, overallPerformanceScore: o.overallPerformanceScore, courseCompletionPercentage: o.courseCompletionPercentage };
      }),
      page, pageSize, total,
    };
  }

  /**
   * Learner count and student ids for every course the tutor is assigned to, in two queries. The tutor pages
   * need only these, and asking course by course made one request (and several queries) per course.
   */
  async getTutorCourseLearners(actor: AuthenticatedUser) {
    const courseIds = await this.repo.listCourseIdsForTutor(actor.userId);
    const byCourse = await this.repo.listStudentIdsByCourse(courseIds);
    return {
      courses: courseIds.map((courseId) => {
        const studentIds = byCourse.get(courseId) ?? [];
        return { courseId, learnerCount: studentIds.length, studentIds };
      }),
    };
  }

  async getTutorCourseAnalytics(courseId: string, actor: AuthenticatedUser) {
    if (!this.isAdmin(actor) && !(await this.repo.listCourseIdsForTutor(actor.userId)).includes(courseId)) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
    const rows = await this.repo.getStudentOverviewAggregates([courseId]);
    const overviews = rows.map((row) => this.overviewFromInputs(row.studentId, row));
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
    // The four sections are figured from the same source data, which used to be read four times over.
    const source = await this.repo.getStudentSourceData(studentId, courseIds);
    const [overview, subjects, assignments, examinations, student] = await Promise.all([
      this.getStudentOverview(studentId, undefined, courseIds, source),
      this.getStudentSubjectAnalytics(studentId, courseIds, source),
      this.getStudentAssignmentAnalytics(studentId, courseIds, source),
      this.getStudentExaminationAnalytics(studentId, 'ALL', courseIds, source),
      this.studentIdentity(studentId),
    ]);
    return { overview, subjects, assignments, examinations, student };
  }

  /**
   * EDU-TUTOR-E2E-004 (management decision): inside an authorised academic view a tutor may see the student's name
   * and academic id. Only those two are read, so email, phone and guardian details cannot leak through here.
   * Callers check access first.
   */
  private async studentIdentity(studentId: string): Promise<{ name: string | null; academicId: string | null }> {
    if (!this.prisma) return { name: null, academicId: null };
    const u = await this.prisma.user.findUnique({
      where: { id: studentId },
      select: {
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true } },
      },
    });
    const name = u?.profile?.displayName?.trim()
      || [u?.profile?.firstName, u?.profile?.lastName].filter(Boolean).join(' ').trim()
      || null;
    return { name, academicId: u?.studentProfile?.studentCode ?? null };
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

  private async assertParentAuthorized(parentId: string, studentId: string): Promise<Set<string>> {
    const granted = await this.deliveryRepo.getParentGrantedPermissions(parentId, studentId);
    if (!granted?.has('VIEW_PROGRESS')) {
      throw new ForbiddenException('An active guardian link with progress sharing is required for child analytics.');
    }
    return granted;
  }

  private isAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.has(r));
  }

  private assertAdmin(actor: AuthenticatedUser): void {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenException('Administrative role is required.');
    }
  }

  private letterGrade(score: number | null): string {
    if (score === null) return 'N/A';
    if (score >= 90) return 'A+';
    if (score >= 80) return 'A';
    if (score >= 70) return 'B';
    if (score >= 60) return 'C';
    if (score >= 50) return 'D';
    return 'F';
  }

  private async buildReportCard(studentId: string, courseIds?: string[]) {
    // One read of the student's figures feeds both the overview and the subject rows, so they cannot disagree.
    const source = await this.repo.getStudentSourceData(studentId, courseIds);
    const [overview, subjects, profile, attendanceRows] = await Promise.all([
      this.getStudentOverview(studentId, undefined, courseIds, source),
      this.getStudentSubjectAnalytics(studentId, courseIds, source),
      this.prisma
        ? this.prisma.user.findUnique({
            where: { id: studentId },
            select: {
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
            },
          })
        : Promise.resolve(null),
      this.prisma
        ? this.prisma.attendanceRecord.groupBy({
            by: ['status'],
            // A tutor's card counts only classes on the tutor's own courses.
            where: { studentId, ...(courseIds ? { liveClass: { courseId: { in: courseIds } } } : {}) },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const counts = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0 };
    for (const row of attendanceRows) {
      if (row.status in counts) {
        counts[row.status as keyof typeof counts] = row._count._all;
      }
    }
    const totalSessions = counts.PRESENT + counts.LATE + counts.EXCUSED + counts.ABSENT;
    // The same rate the admin attendance console reports: present or late over all marked sessions.
    const attendedSessions = counts.PRESENT + counts.LATE;
    const attendanceRate = totalSessions > 0 ? Number(((attendedSessions / totalSessions) * 100).toFixed(2)) : null;

    const studentName =
      profile?.profile?.displayName?.trim() ||
      [profile?.profile?.firstName, profile?.profile?.lastName].filter(Boolean).join(' ').trim() ||
      'Student';

    // No blended overall score or grade: by decision, a report card grades subjects, not the student as a whole.
    return {
      studentId,
      studentName,
      studentEmail: profile?.email ?? null,
      generatedAt: new Date().toISOString(),
      courseCompletionPercentage: overview.courseCompletionPercentage,
      assignmentAverage: overview.assignmentAveragePercentage,
      examinationAverage: overview.examinationAveragePercentage,
      attendance: {
        totalSessions,
        present: counts.PRESENT,
        late: counts.LATE,
        excused: counts.EXCUSED,
        absent: counts.ABSENT,
        attendanceRate,
      },
      subjects: subjects.map((s) => ({
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        completionPercentage:
          s.totalRequiredLessons > 0 ? Number(((s.completedLessons / s.totalRequiredLessons) * 100).toFixed(2)) : null,
        assessmentAverage: s.assessmentAverage,
        grade: this.letterGrade(s.assessmentAverage),
        performanceCategory: s.performanceCategory,
      })),
      coursesWithoutSubject: source.coursesWithoutSubject ?? 0,
    };
  }

  async getMyReportCard(actor: AuthenticatedUser) {
    return this.buildReportCard(actor.userId);
  }

  async getParentChildReportCard(studentId: string, actor: AuthenticatedUser) {
    const granted = await this.assertParentAuthorized(actor.userId, studentId);
    const card = await this.buildReportCard(studentId);
    const canSeeMarks = granted.has('VIEW_RESULTS') && granted.has('VIEW_ASSIGNMENTS');
    // Attendance follows its own sharing permission, as on the parent attendance page.
    const shared = granted.has('VIEW_ATTENDANCE') ? card : { ...card, attendance: null };
    if (canSeeMarks) return shared;
    return {
      ...shared,
      assignmentAverage: null,
      examinationAverage: null,
      subjects: card.subjects.map((s) => ({
        ...s,
        assessmentAverage: null,
        grade: 'N/A',
        performanceCategory: 'INSUFFICIENT_DATA' as PerformanceCategory,
      })),
    };
  }

  async getTutorStudentReportCard(studentId: string, actor: AuthenticatedUser) {
    let courseIds: string[] | undefined;
    if (!this.isAdmin(actor)) {
      const allowedStudents = await this.repo.listStudentIdsForTutor(actor.userId);
      if (!allowedStudents.includes(studentId)) {
        throw new ForbiddenException('You do not have access to this student report card.');
      }
      courseIds = await this.repo.listCourseIdsForTutor(actor.userId);
      // Tutors are not shown a student's contact details anywhere else in the portal.
      return { ...(await this.buildReportCard(studentId, courseIds)), studentEmail: null };
    }
    return this.buildReportCard(studentId, courseIds);
  }

  async getAdminStudentReportCard(studentId: string, actor: AuthenticatedUser) {
    this.assertAdmin(actor);
    return this.buildReportCard(studentId);
  }

  async renderReportCardPdf(card: ReportCard): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(20).text('Global Online Education — Student Report Card', { align: 'left' });
      doc.moveDown(0.5);
      doc.fontSize(11).text(`Student: ${card.studentName}${card.studentEmail ? ` (${card.studentEmail})` : ''}`);
      doc.text(`Generated: ${card.generatedAt.slice(0, 10)}`);
      doc.moveDown(0.75);
      doc.fontSize(13).text('Summary');
      doc.fontSize(10).text(
        `Completion: ${card.courseCompletionPercentage ?? 'N/A'}% | Assignments Avg: ${card.assignmentAverage ?? 'N/A'}% | Exams Avg: ${card.examinationAverage ?? 'N/A'}%`,
      );
      doc.text(
        card.attendance
          ? `Attendance: ${card.attendance.attendanceRate ?? 'N/A'}% (${card.attendance.present} present, ${card.attendance.late} late, ${card.attendance.excused} excused, ${card.attendance.absent} absent out of ${card.attendance.totalSessions})`
          : 'Attendance: not shared',
      );
      doc.moveDown(0.75);
      doc.fontSize(13).text('Subject Performance');
      doc.moveDown(0.25);
      if (card.subjects.length === 0) {
        doc.fontSize(10).text('No subject has lessons, set work or published results on this card yet.');
      } else {
        for (const subj of card.subjects) {
          doc
            .fontSize(10)
            .text(
              `• ${subj.subjectName}: Score ${subj.assessmentAverage ?? 'N/A'}% (${subj.grade}) | Completion ${subj.completionPercentage ?? 'N/A'}% | ${subj.performanceCategory}`,
            );
        }
      }
      if (card.coursesWithoutSubject > 0) {
        doc.moveDown(0.25).fontSize(9).text(
          `${card.coursesWithoutSubject} course${card.coursesWithoutSubject === 1 ? ' has' : 's have'} no subject set, so ${card.coursesWithoutSubject === 1 ? 'it is' : 'they are'} counted in the summary only.`,
        );
      }
      doc.end();
    });
  }
}

/** A report card as served: attendance is null when a parent's link does not share attendance. */
export type ReportCard = Omit<Awaited<ReturnType<LearningAnalyticsService['buildReportCard']>>, 'attendance'> & {
  attendance: Awaited<ReturnType<LearningAnalyticsService['buildReportCard']>>['attendance'] | null;
};
