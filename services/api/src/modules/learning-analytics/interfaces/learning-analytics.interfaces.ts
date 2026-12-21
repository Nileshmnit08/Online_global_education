export type PerformanceCategory =
  | 'STRONG'
  | 'GOOD'
  | 'NEEDS_ATTENTION'
  | 'CRITICAL'
  | 'INSUFFICIENT_DATA';

export interface OverallScoreWeights {
  examinationWeight: number;
  assignmentWeight: number;
  courseCompletionWeight: number;
  consistencyWeight: number;
}

export interface StudentAnalyticsOverview {
  studentId: string;
  dataFreshnessAt: string;
  hasSufficientData: boolean;
  overallPerformanceScore: number | null;
  overallCategory: PerformanceCategory;
  courseCompletionPercentage: number | null;
  totalCoursesEnrolled: number;
  lessonsCompleted: number;
  assignmentSubmissionRate: number | null;
  assignmentAveragePercentage: number | null;
  examinationAveragePercentage: number | null;
  activeLearningDays: number;
  totalLearningMinutes: number;
  weightsApplied: OverallScoreWeights;
}

export interface SubjectAnalyticsItem {
  subjectId: string;
  subjectName: string;
  assessmentAverage: number | null;
  completedLessons: number;
  totalRequiredLessons: number;
  learningMinutes: number;
  performanceCategory: PerformanceCategory;
}

export interface TopicAnalyticsItem {
  topicId: string;
  assessmentCount: number;
  averageScore: number | null;
  latestScore: number | null;
  completionPercentage: number | null;
  performanceCategory: PerformanceCategory;
}

export interface AnalyticsRecommendationItem {
  id: string;
  studentId: string;
  recommendationType: string;
  sourceModule: string;
  sourceRecordId: string | null;
  title: string;
  description: string;
  reason: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  recommendationStatus: 'ACTIVE' | 'DISMISSED' | 'COMPLETED';
  createdAt: Date;
  expiresAt: Date | null;
}

export interface AnalyticsCalculationRunRecord {
  id: string;
  calculationType: string;
  scopeType: string;
  scopeId: string | null;
  calculationStatus: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  startedAt: Date;
  completedAt: Date | null;
  errorDetails: string | null;
}

export interface StudentAnalyticsSourceData {
  enrolledCoursesCount: number;
  totalRequiredLessons: number;
  completedRequiredLessons: number;
  validatedLearningMinutes: number;
  activeLearningDays: number;
  lastActivityAt: Date | null;
  assignments: Array<{
    assignmentId: string;
    subjectId: string | null;
    status: string;
    dueAt: Date;
    isSubmitted: boolean;
    isLate: boolean;
    publishedPercentage: number | null;
  }>;
  examinations: Array<{
    examinationId: string;
    attemptId: string;
    subjectId: string | null;
    assessmentType: 'FORMAL_EXAM' | 'PRACTICE_QUIZ';
    percentage: number;
    passStatus: 'PASS' | 'FAIL';
    submittedAt: Date | null;
  }>;
  subjectBreakdown: Array<{
    subjectId: string;
    subjectName: string;
    completedLessons: number;
    totalRequiredLessons: number;
    learningMinutes: number;
  }>;
  /** Courses counted in the totals whose course has no subject set, so they appear in no subject row. */
  coursesWithoutSubject?: number;
  topicAssessments: Array<{
    topicId: string;
    scorePercentage: number;
    completionPercentage: number;
  }>;
}

/**
 * Everything the overview of one student is figured from, already totalled. It is what `StudentAnalyticsSourceData`
 * reduces to, so a list of students can be built from one aggregate query instead of every source row.
 */
export interface StudentOverviewInputs {
  /** Course progress records (not enrolments). */
  enrolledCoursesCount: number;
  totalRequiredLessons: number;
  completedRequiredLessons: number;
  validatedLearningMinutes: number;
  activeLearningDays: number;
  /** Assignments that are not CANCELLED: handed in, graded, or set for the student and past due. */
  eligibleAssignments: number;
  submittedAssignments: number;
  /** Assignments with a published mark, and the sum of those marks (percentages), added as floating-point numbers. */
  scoredAssignments: number;
  assignmentPercentageSum: number;
  /** Published formal-exam results, and the sum of their percentages. */
  examCount: number;
  examPercentageSum: number;
}

export interface StudentOverviewAggregate extends StudentOverviewInputs {
  studentId: string;
}

export interface LearningAnalyticsRepository {
  /** With `courseIds`, only records belonging to those courses: what a tutor of them may see. */
  getStudentSourceData(studentId: string, courseIds?: string[]): Promise<StudentAnalyticsSourceData>;
  /**
   * The same figures for many students at once; every requested student has an entry. Loads every source row, so it
   * does not scale: tutor lists use `getStudentOverviewAggregates`. Kept as the reference the aggregates are tested against.
   */
  getStudentSourceDataMany(studentIds: string[], courseIds?: string[]): Promise<Map<string, StudentAnalyticsSourceData>>;
  /**
   * The overview inputs of every student enrolled (ACTIVE, IN_PROGRESS or COMPLETED) on one of `courseIds`, counting
   * only records of those courses. Totalled in the database: one row per student, however many records there are.
   * The caller decides which courses are visible; nothing outside them is read. Rows are ordered by student id, so the order
   * is the same on every call (the per-student path returned database scan order).
   */
  getStudentOverviewAggregates(courseIds: string[]): Promise<StudentOverviewAggregate[]>;
  /**
   * One page of the same rows (ordered by student id) and the number of students in all pages. The totals are worked out
   * for the students on the page only, so the cost follows the page, not the number of students (EDU-PERF-007). Each row
   * is identical to the one `getStudentOverviewAggregates` gives for that student. A page past the end has no rows.
   */
  getStudentOverviewAggregatesPage(courseIds: string[], page: { limit: number; offset: number }): Promise<{ total: number; rows: StudentOverviewAggregate[] }>;
  listCourseIdsForTutor(tutorUserId: string): Promise<string[]>;
  listStudentIdsForTutor(tutorUserId: string): Promise<string[]>;
  listStudentIdsForCourse(courseId: string): Promise<string[]>;
  /** Learners of many courses in one query: course id -> student ids (every requested course has an entry). */
  listStudentIdsByCourse(courseIds: string[]): Promise<Map<string, string[]>>;
  listStudentIdsForInstitution(institutionId: string): Promise<string[]>;
  getUserInstitutionIds(userId: string): Promise<string[]>;

  upsertStudentSnapshot(input: {
    studentId: string;
    snapshotDate: Date;
    courseCompletionPercentage: number | null;
    assignmentSubmissionRate: number | null;
    assignmentAverage: number | null;
    examinationAverage: number | null;
    activeLearningDays: number;
    totalLearningMinutes: number;
  }): Promise<void>;

  replaceStudentRecommendations(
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
  ): Promise<AnalyticsRecommendationItem[]>;
  listStudentRecommendations(studentId: string): Promise<AnalyticsRecommendationItem[]>;

  createCalculationRun(input: {
    calculationType: string;
    scopeType: string;
    scopeId?: string | null;
  }): Promise<AnalyticsCalculationRunRecord>;
  completeCalculationRun(
    runId: string,
    status: 'COMPLETED' | 'FAILED',
    errorDetails?: string | null,
  ): Promise<AnalyticsCalculationRunRecord>;
  getCalculationRunById(runId: string): Promise<AnalyticsCalculationRunRecord | null>;

  appendAuditLog(input: {
    actorUserId: string;
    action: string;
    metricCode?: string | null;
    scopeType?: string | null;
    scopeId?: string | null;
  }): Promise<void>;
}
