import { describe, expect, it } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import type { CoursePerformance, Summary } from '../src/lib/oversight';
import {
  computePerformanceKpis,
  derivePerformanceInsights,
  filterAndSortCourses,
  formatCount,
  formatDateShort,
  formatPercent,
  formatStatusLabel,
  paginateItems,
} from '../src/lib/performanceDashboard';

const sampleCourses: CoursePerformance[] = [
  {
    courseId: 'c-1',
    title: 'Algebra Foundations',
    status: 'PUBLISHED',
    enrolled: 25,
    completed: 10,
    completionRate: 40,
    averageProgress: 68.5,
    assignments: { submitted: 40, awaitingEvaluation: 6, evaluatedNotReleased: 4, released: 30 },
    examinations: { participants: 20, awaitingEvaluation: 2, evaluatedNotReleased: 0, released: 18, passRate: 83.3 },
  },
  {
    courseId: 'c-2',
    title: 'Biology 101',
    status: 'PUBLISHED',
    enrolled: 12,
    completed: 0,
    completionRate: 0,
    averageProgress: 32,
    assignments: { submitted: 8, awaitingEvaluation: 0, evaluatedNotReleased: 3, released: 5 },
    examinations: { participants: 0, awaitingEvaluation: 0, evaluatedNotReleased: 0, released: 0, passRate: null },
  },
  {
    courseId: 'c-3',
    title: 'Draft Physics',
    status: 'DRAFT',
    enrolled: 0,
    completed: 0,
    completionRate: null,
    averageProgress: null,
    assignments: { submitted: 0, awaitingEvaluation: 0, evaluatedNotReleased: 0, released: 0 },
    examinations: { participants: 0, awaitingEvaluation: 0, evaluatedNotReleased: 0, released: 0, passRate: null },
  },
];

describe('Admin Performance formatting & RBAC', () => {
  it('formats numbers, percentages, dates, and status labels consistently', () => {
    expect(formatCount(12500)).toBe('12,500');
    expect(formatCount(null)).toBe('—');
    expect(formatPercent(85.67, 1)).toBe('85.7%');
    expect(formatPercent(null)).toBe('—');
    expect(formatDateShort('2026-12-17T00:00:00Z')).toMatch(/17.*Dec.*2026|Dec.*17.*2026/);
    expect(formatDateShort(null)).toBe('—');
    expect(formatStatusLabel('IN_PROGRESS')).toBe('In progress');
    expect(formatStatusLabel('PUBLISHED')).toBe('Published');
  });

  it('preserves academic.manage permission on /admin/performance', () => {
    expect(ADMIN_SECTION_PERMISSION.performance).toBe('academic.manage');
    expect(hasAdminPermission(['SUPER_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'academic.manage')).toBe(false);
  });
});

describe('Admin Performance KPIs, insights, filtering, sorting & pagination', () => {
  it('computes real KPIs from course data and handles empty arrays safely', () => {
    const empty = computePerformanceKpis([]);
    expect(empty.averageCourseProgress).toBeNull();
    expect(empty.releasedExamPassRate).toBeNull();
    expect(empty.totalAwaitingEvaluation).toBe(0);

    const kpis = computePerformanceKpis(sampleCourses);
    // Only c-1 (68.5) and c-2 (32) have enrolled > 0 -> mean = 50.25 -> 50.3
    expect(kpis.averageCourseProgress).toBe(50.3);
    expect(kpis.totalAwaitingEvaluation).toBe(8);
    expect(kpis.totalEvaluatedNotReleased).toBe(7);
    expect(kpis.totalReleasedExams).toBe(18);
    expect(kpis.releasedExamPassRate).toBe(83.3);
  });

  it('derives actionable insights strictly from real data', () => {
    const summary = { pendingApprovals: 2 } as Summary;
    const insights = derivePerformanceInsights(sampleCourses, summary);
    expect(insights.map((i) => i.id)).toEqual([
      'pending-evaluations',
      'unreleased-results',
      'zero-completions',
      'pending-approvals',
    ]);
    expect(insights[0].title).toContain('8 submissions awaiting evaluation');
  });

  it('filters by search, status, attention, and sorts accurately', () => {
    expect(
      filterAndSortCourses(sampleCourses, {
        search: 'algebra',
        status: 'PUBLISHED',
        attention: 'PENDING_EVALUATION',
        sort: 'title',
      }).map((c) => c.courseId),
    ).toEqual(['c-1']);

    expect(
      filterAndSortCourses(sampleCourses, {
        search: '',
        status: '',
        attention: 'ZERO_COMPLETIONS',
        sort: 'title',
      }).map((c) => c.courseId),
    ).toEqual(['c-2']);

    expect(
      filterAndSortCourses(sampleCourses, {
        search: '',
        status: '',
        attention: '',
        sort: 'enrolled',
      }).map((c) => c.courseId),
    ).toEqual(['c-1', 'c-2', 'c-3']);
  });

  it('paginates safely and clamps out-of-range page numbers', () => {
    const page1 = paginateItems(sampleCourses, 1, 2);
    expect(page1.items.map((c) => c.courseId)).toEqual(['c-1', 'c-2']);
    expect(page1.totalPages).toBe(2);

    const clamped = paginateItems(sampleCourses, 99, 2);
    expect(clamped.page).toBe(2);
    expect(clamped.items.map((c) => c.courseId)).toEqual(['c-3']);
  });
});
