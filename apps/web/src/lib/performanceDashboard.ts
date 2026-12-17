import { words } from '@/lib/discovery';
import type { CoursePerformance, Summary } from '@/lib/oversight';

export type PerformanceCategory = 'all' | 'completion' | 'assignments' | 'examinations';
export type AttentionFilter = '' | 'PENDING_EVALUATION' | 'HAS_ENROLMENTS' | 'ZERO_COMPLETIONS';
export type PerformanceSort = 'title' | 'enrolled' | 'completionDesc' | 'completionAsc' | 'pendingDesc';

export interface PerformanceFilters {
  search: string;
  status: string;
  attention: AttentionFilter;
  sort: PerformanceSort;
}

export interface ComputedPerformanceKpis {
  averageCourseProgress: number | null;
  releasedExamPassRate: number | null;
  totalAwaitingEvaluation: number;
  totalEvaluatedNotReleased: number;
  totalReleasedExams: number;
}

export interface PerformanceInsight {
  id: string;
  tone: 'warning' | 'info';
  title: string;
  detail: string;
  href: string;
  cta: string;
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString();
}

export function formatPercent(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(decimals));
  return `${rounded}%`;
}

export function formatDateShort(iso: string | number | null | undefined): string {
  if (!iso) return '—';
  const date = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTimestamp(ms: number | null | undefined): string {
  if (!ms) return '—';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatStatusLabel(status: string): string {
  return words(status);
}

export function pendingEvaluationsForCourse(c: CoursePerformance): number {
  return c.assignments.awaitingEvaluation + c.examinations.awaitingEvaluation;
}

export function computePerformanceKpis(items: CoursePerformance[]): ComputedPerformanceKpis {
  const enrolledCourses = items.filter((c) => c.enrolled > 0 && c.averageProgress !== null);
  const averageCourseProgress =
    enrolledCourses.length > 0
      ? Math.round(
          (enrolledCourses.reduce((sum, c) => sum + (c.averageProgress ?? 0), 0) / enrolledCourses.length) * 10,
        ) / 10
      : null;

  let totalReleasedExams = 0;
  let weightedPasses = 0;
  let totalAwaitingEvaluation = 0;
  let totalEvaluatedNotReleased = 0;

  for (const c of items) {
    totalAwaitingEvaluation += pendingEvaluationsForCourse(c);
    totalEvaluatedNotReleased += c.assignments.evaluatedNotReleased + c.examinations.evaluatedNotReleased;
    if (c.examinations.released > 0 && c.examinations.passRate !== null) {
      totalReleasedExams += c.examinations.released;
      weightedPasses += (c.examinations.passRate / 100) * c.examinations.released;
    }
  }

  const releasedExamPassRate =
    totalReleasedExams > 0 ? Math.round((weightedPasses / totalReleasedExams) * 1000) / 10 : null;

  return {
    averageCourseProgress,
    releasedExamPassRate,
    totalAwaitingEvaluation,
    totalEvaluatedNotReleased,
    totalReleasedExams,
  };
}

export function derivePerformanceInsights(
  items: CoursePerformance[],
  summary?: Summary,
): PerformanceInsight[] {
  const insights: PerformanceInsight[] = [];

  const awaitingCourses = items.filter((c) => pendingEvaluationsForCourse(c) > 0);
  if (awaitingCourses.length > 0) {
    const totalPending = awaitingCourses.reduce((sum, c) => sum + pendingEvaluationsForCourse(c), 0);
    insights.push({
      id: 'pending-evaluations',
      tone: 'warning',
      title: `${formatCount(totalPending)} submissions awaiting evaluation`,
      detail: `Spread across ${formatCount(awaitingCourses.length)} course(s), led by ${awaitingCourses
        .slice()
        .sort((a, b) => pendingEvaluationsForCourse(b) - pendingEvaluationsForCourse(a))
        .slice(0, 2)
        .map((c) => c.title)
        .join(', ')}.`,
      href: '/admin/assignments',
      cta: 'Review assignments',
    });
  }

  const unreleasedCourses = items.filter(
    (c) => c.assignments.evaluatedNotReleased + c.examinations.evaluatedNotReleased > 0,
  );
  if (unreleasedCourses.length > 0) {
    const totalUnreleased = unreleasedCourses.reduce(
      (sum, c) => sum + c.assignments.evaluatedNotReleased + c.examinations.evaluatedNotReleased,
      0,
    );
    insights.push({
      id: 'unreleased-results',
      tone: 'info',
      title: `${formatCount(totalUnreleased)} evaluated results not yet released`,
      detail: `${formatCount(unreleasedCourses.length)} course(s) have graded work waiting to be published to students.`,
      href: '/admin/examinations',
      cta: 'Manage examinations',
    });
  }

  const zeroCompletion = items.filter((c) => c.enrolled > 0 && c.completed === 0);
  if (zeroCompletion.length > 0) {
    insights.push({
      id: 'zero-completions',
      tone: 'info',
      title: `${formatCount(zeroCompletion.length)} active course(s) with zero completions`,
      detail: 'Students are currently enrolled and progressing, but no student has completed these courses yet.',
      href: '/admin/academic-reports/courses',
      cta: 'Open course reports',
    });
  }

  if (summary && summary.pendingApprovals > 0) {
    insights.push({
      id: 'pending-approvals',
      tone: 'warning',
      title: `${formatCount(summary.pendingApprovals)} course approval(s) pending`,
      detail: 'Submitted course updates or publications are waiting in the content review queue.',
      href: '/admin/content',
      cta: 'Review content',
    });
  }

  return insights;
}

export function filterAndSortCourses(
  items: CoursePerformance[],
  filters: PerformanceFilters,
): CoursePerformance[] {
  const q = filters.search.trim().toLowerCase();
  const filtered = items.filter((c) => {
    if (q && !c.title.toLowerCase().includes(q)) return false;
    if (filters.status && c.status !== filters.status) return false;
    if (filters.attention === 'PENDING_EVALUATION' && pendingEvaluationsForCourse(c) === 0) return false;
    if (filters.attention === 'HAS_ENROLMENTS' && c.enrolled === 0) return false;
    if (filters.attention === 'ZERO_COMPLETIONS' && !(c.enrolled > 0 && c.completed === 0)) return false;
    return true;
  });

  return filtered.slice().sort((a, b) => {
    switch (filters.sort) {
      case 'enrolled':
        return b.enrolled - a.enrolled || a.title.localeCompare(b.title);
      case 'completionDesc':
        return (b.completionRate ?? -1) - (a.completionRate ?? -1) || a.title.localeCompare(b.title);
      case 'completionAsc':
        return (a.completionRate ?? 999) - (b.completionRate ?? 999) || a.title.localeCompare(b.title);
      case 'pendingDesc':
        return pendingEvaluationsForCourse(b) - pendingEvaluationsForCourse(a) || a.title.localeCompare(b.title);
      case 'title':
      default:
        return a.title.localeCompare(b.title);
    }
  });
}

export function paginateItems<T>(items: T[], page: number, pageSize: number): {
  items: T[];
  page: number;
  totalPages: number;
  total: number;
} {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    total,
  };
}
