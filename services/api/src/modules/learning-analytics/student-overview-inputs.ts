import { StudentAnalyticsSourceData, StudentOverviewInputs } from './interfaces/learning-analytics.interfaces';

/**
 * Totals a student's source records into what the overview is figured from. The rules are the ones the overview has
 * always applied: CANCELLED assignments are left out, only published marks count, and exams are the formal ones
 * unless another type is asked for.
 */
export function overviewInputsFromSource(
  source: StudentAnalyticsSourceData,
  assessmentType?: 'FORMAL_EXAM' | 'PRACTICE_QUIZ' | 'ALL',
): StudentOverviewInputs {
  const eligibleAssignments = source.assignments.filter((a) => a.status !== 'CANCELLED');
  const scored = eligibleAssignments.filter((a) => a.publishedPercentage !== null);
  const exams = source.examinations.filter((e) => {
    if (assessmentType && assessmentType !== 'ALL') return e.assessmentType === assessmentType;
    return e.assessmentType === 'FORMAL_EXAM';
  });
  return {
    enrolledCoursesCount: source.enrolledCoursesCount,
    totalRequiredLessons: source.totalRequiredLessons,
    completedRequiredLessons: source.completedRequiredLessons,
    validatedLearningMinutes: source.validatedLearningMinutes,
    activeLearningDays: source.activeLearningDays,
    eligibleAssignments: eligibleAssignments.length,
    submittedAssignments: eligibleAssignments.filter((a) => a.isSubmitted).length,
    scoredAssignments: scored.length,
    assignmentPercentageSum: scored.reduce((s, a) => s + (a.publishedPercentage ?? 0), 0),
    examCount: exams.length,
    examPercentageSum: exams.reduce((s, e) => s + e.percentage, 0),
  };
}
