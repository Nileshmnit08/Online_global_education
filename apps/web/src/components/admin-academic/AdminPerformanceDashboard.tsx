'use client';

import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  RefreshCw,
  Search,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import {
  Button,
  Card,
  CardLink,
  EmptyState,
  ErrorState,
  LoadingState,
  Progress,
  StatCard,
  Table,
  cx,
} from '@/components/ui';
import { OVERSIGHT, type CoursePerformance, type Summary } from '@/lib/oversight';
import {
  computePerformanceKpis,
  derivePerformanceInsights,
  filterAndSortCourses,
  formatCount,
  formatPercent,
  formatStatusLabel,
  formatTimestamp,
  paginateItems,
  type AttentionFilter,
  type PerformanceCategory,
  type PerformanceSort,
} from '@/lib/performanceDashboard';
import { useDebounced } from '@/lib/useDebounced';
import { State } from './shared';

const CATEGORY_TABS: Array<{ id: PerformanceCategory; label: string }> = [
  { id: 'all', label: 'Overview & Charts' },
  { id: 'completion', label: 'Course Completion' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'examinations', label: 'Examinations' },
];

const PAGE_SIZE = 10;

function CourseComparisonChart({ items }: { items: CoursePerformance[] }) {
  const top = items
    .filter((c) => c.enrolled > 0)
    .slice()
    .sort((a, b) => b.enrolled - a.enrolled)
    .slice(0, 6);

  if (top.length === 0) {
    return <EmptyState title="No enrolled courses to chart" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600" aria-label="Chart legend">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-blue-600" aria-hidden />
          Completion Rate (%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-emerald-500" aria-hidden />
          Average Progress (%)
        </span>
      </div>
      <div className="space-y-3" role="list" aria-label="Course completion and average progress comparison">
        {top.map((c) => {
          const completion = c.completionRate ?? 0;
          const progress = c.averageProgress ?? 0;
          return (
            <div key={c.courseId} role="listitem" className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <Link
                  href={`/admin/courses/${c.courseId}`}
                  className="font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                >
                  {c.title}
                </Link>
                <span className="text-slate-600">
                  {formatCount(c.enrolled)} enrolled · Completion {formatPercent(c.completionRate)} · Avg Progress{' '}
                  {formatPercent(c.averageProgress)}
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100" title={`Completion: ${formatPercent(c.completionRate)}`}>
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, completion))}%` }}
                  />
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100" title={`Avg Progress: ${formatPercent(c.averageProgress)}`}>
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AssessmentPipelineChart({ items }: { items: CoursePerformance[] }) {
  const totals = items.reduce(
    (acc, c) => {
      acc.assignSubmitted += c.assignments.submitted;
      acc.assignAwaiting += c.assignments.awaitingEvaluation;
      acc.assignUnreleased += c.assignments.evaluatedNotReleased;
      acc.assignReleased += c.assignments.released;
      acc.examParticipants += c.examinations.participants;
      acc.examAwaiting += c.examinations.awaitingEvaluation;
      acc.examUnreleased += c.examinations.evaluatedNotReleased;
      acc.examReleased += c.examinations.released;
      return acc;
    },
    {
      assignSubmitted: 0,
      assignAwaiting: 0,
      assignUnreleased: 0,
      assignReleased: 0,
      examParticipants: 0,
      examAwaiting: 0,
      examUnreleased: 0,
      examReleased: 0,
    },
  );

  const rows = [
    {
      label: 'Assignments',
      total: totals.assignSubmitted,
      stages: [
        { name: 'Released', value: totals.assignReleased, color: 'bg-emerald-600' },
        { name: 'Evaluated, Not Released', value: totals.assignUnreleased, color: 'bg-blue-500' },
        { name: 'Awaiting Evaluation', value: totals.assignAwaiting, color: 'bg-amber-500' },
      ],
    },
    {
      label: 'Examinations',
      total: totals.examAwaiting + totals.examUnreleased + totals.examReleased,
      stages: [
        { name: 'Released', value: totals.examReleased, color: 'bg-emerald-600' },
        { name: 'Evaluated, Not Released', value: totals.examUnreleased, color: 'bg-blue-500' },
        { name: 'Awaiting Evaluation', value: totals.examAwaiting, color: 'bg-amber-500' },
      ],
    },
  ];

  const hasData = rows.some((r) => r.total > 0);
  if (!hasData) {
    return <EmptyState title="No assessment pipeline activity yet" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-emerald-600" aria-hidden />
          Released
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-blue-500" aria-hidden />
          Evaluated, Not Released
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-amber-500" aria-hidden />
          Awaiting Evaluation
        </span>
      </div>
      {rows.map((r) => {
        const denom = Math.max(1, r.stages.reduce((s, st) => s + st.value, 0));
        return (
          <div key={r.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>{r.label}</span>
              <span className="text-slate-600">{formatCount(r.total)} total</span>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
              {r.stages.map((st) =>
                st.value > 0 ? (
                  <div
                    key={st.name}
                    className={st.color}
                    style={{ width: `${(st.value / denom) * 100}%` }}
                    title={`${st.name}: ${formatCount(st.value)}`}
                  />
                ) : null,
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
              {r.stages.map((st) => (
                <span key={st.name}>
                  {st.name}: <strong className="text-slate-900">{formatCount(st.value)}</strong>
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AdminPerformanceDashboard() {
  const perfQuery = useApi<{ items: CoursePerformance[] }>(`${OVERSIGHT}/performance`, { staleTime: 30_000 });
  const summaryQuery = useApi<Summary>(`${OVERSIGHT}/summary`, { staleTime: 30_000 });

  const [category, setCategory] = useState<PerformanceCategory>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 250);
  const [status, setStatus] = useState('');
  const [attention, setAttention] = useState<AttentionFilter>('');
  const [sort, setSort] = useState<PerformanceSort>('enrolled');
  const [page, setPage] = useState(1);

  const items = perfQuery.data?.items ?? [];
  const summary = summaryQuery.data;

  const statusOptions = useMemo(
    () => Array.from(new Set(items.map((c) => c.status))).sort(),
    [items],
  );

  const kpis = useMemo(() => computePerformanceKpis(items), [items]);
  const insights = useMemo(() => derivePerformanceInsights(items, summary), [items, summary]);

  const filtered = useMemo(
    () =>
      filterAndSortCourses(items, {
        search: debouncedSearch,
        status,
        attention,
        sort,
      }),
    [items, debouncedSearch, status, attention, sort],
  );

  const paged = useMemo(() => paginateItems(filtered, page, PAGE_SIZE), [filtered, page]);

  const hasActiveFilters = Boolean(search.trim() || status || attention || sort !== 'enrolled');
  const lastUpdated = Math.max(perfQuery.dataUpdatedAt || 0, summaryQuery.dataUpdatedAt || 0);
  const refreshing = perfQuery.isFetching || summaryQuery.isFetching;

  function clearFilters() {
    setSearch('');
    setStatus('');
    setAttention('');
    setSort('enrolled');
    setPage(1);
  }

  function handleRefresh() {
    void Promise.all([perfQuery.refetch(), summaryQuery.refetch()]);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Performance Dashboard</h1>
          <p className="text-sm text-slate-600">
            Monitor academic, course, assignment, and examination performance across the platform.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lastUpdated > 0 && (
            <span className="text-xs text-slate-500">Last updated: {formatTimestamp(lastUpdated)}</span>
          )}
          <Button variant="outline" busy={refreshing} onClick={handleRefresh}>
            <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
          <Link
            href="/admin/academic-reports"
            className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Detailed Reports
          </Link>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <section aria-label="Platform performance summary">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={GraduationCap}
            label="Total Students"
            href="/admin/students"
            value={summary ? formatCount(summary.students) : summaryQuery.isError ? '—' : '…'}
            note="Registered student accounts"
          />
          <StatCard
            icon={UserCheck}
            label="Total Tutors"
            href="/admin/tutors"
            value={summary ? formatCount(summary.tutors) : summaryQuery.isError ? '—' : '…'}
            note="Active & onboarding tutors"
          />
          <StatCard
            icon={BookOpen}
            label="Published Courses"
            href="/admin/courses"
            value={summary ? formatCount(summary.courses.published) : summaryQuery.isError ? '—' : '…'}
            note={summary ? `${formatCount(summary.courses.total)} total (${formatCount(summary.courses.draft)} draft)` : undefined}
          />
          <StatCard
            icon={TrendingUp}
            label="Avg Course Progress"
            value={perfQuery.data ? formatPercent(kpis.averageCourseProgress) : perfQuery.isError ? '—' : '…'}
            note="Mean across enrolled courses"
          />
          <StatCard
            icon={CheckCircle2}
            label="Completed Enrolments"
            href="/admin/enrolments"
            value={summary ? formatCount(summary.completedCourses) : summaryQuery.isError ? '—' : '…'}
            note={summary ? `${formatCount(summary.activeEnrolments)} currently active` : undefined}
          />
          <StatCard
            icon={ClipboardCheck}
            label="Pending Evaluations"
            href="/admin/assignments"
            value={perfQuery.data ? formatCount(kpis.totalAwaitingEvaluation) : perfQuery.isError ? '—' : '…'}
            note="Assignments & exams awaiting grading"
          />
          <StatCard
            icon={Award}
            label="Exam Pass Rate (Released)"
            href="/admin/examinations"
            value={perfQuery.data ? formatPercent(kpis.releasedExamPassRate) : perfQuery.isError ? '—' : '…'}
            note={
              perfQuery.data
                ? `${formatCount(kpis.totalReleasedExams)} released exam attempt(s)`
                : undefined
            }
          />
          <StatCard
            icon={AlertTriangle}
            label="Pending Course Approvals"
            href="/admin/content"
            value={summary ? formatCount(summary.pendingApprovals) : summaryQuery.isError ? '—' : '…'}
            note="Course versions awaiting review"
          />
        </div>
      </section>

      {/* Error / Loading gate for main course performance dataset */}
      {perfQuery.isError ? (
        <ErrorState message={perfQuery.error.message} onRetry={() => void perfQuery.refetch()} />
      ) : perfQuery.isLoading ? (
        <LoadingState label="Loading performance metrics..." />
      ) : (
        <>
          {/* Actionable Insights */}
          {insights.length > 0 && (
            <Card
              title="Areas Requiring Attention"
              action={<CardLink href="/admin/academic-reports/at-risk-students">At-risk students</CardLink>}
            >
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {insights.map((ins) => (
                  <li
                    key={ins.id}
                    className={cx(
                      'flex flex-col justify-between gap-2 rounded-xl border p-3.5 text-sm',
                      ins.tone === 'warning'
                        ? 'border-amber-200 bg-amber-50/70'
                        : 'border-slate-200 bg-slate-50',
                    )}
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{ins.title}</div>
                      <p className="mt-0.5 text-xs text-slate-600">{ins.detail}</p>
                    </div>
                    <Link href={ins.href} className="text-xs font-semibold text-blue-700 hover:underline">
                      {ins.cta} →
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Category Tabs */}
          <div role="tablist" aria-label="Performance categories" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
            {CATEGORY_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={category === t.id}
                onClick={() => setCategory(t.id)}
                className={cx(
                  'min-h-10 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
                  category === t.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Charts (Overview & Charts tab) */}
          {category === 'all' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Top Enrolled Courses — Completion vs. Avg Progress">
                <CourseComparisonChart items={filtered} />
              </Card>
              <Card title="Assessment Evaluation Pipeline">
                <AssessmentPipelineChart items={filtered} />
              </Card>
            </div>
          )}

          {/* Filter Bar */}
          <Card title="Course Performance Breakdown">
            <form
              role="search"
              aria-label="Filter course performance"
              onSubmit={(e) => e.preventDefault()}
              className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <Labelled label="Search course" className="lg:col-span-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Filter by course title..."
                    className={cx(control, 'pl-9')}
                  />
                </div>
              </Labelled>

              <Labelled label="Publication status">
                <select
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                  className={control}
                >
                  <option value="">All statuses</option>
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {formatStatusLabel(s)}
                    </option>
                  ))}
                </select>
              </Labelled>

              <Labelled label="Attention filter">
                <select
                  value={attention}
                  onChange={(e) => {
                    setAttention(e.target.value as AttentionFilter);
                    setPage(1);
                  }}
                  className={control}
                >
                  <option value="">All courses</option>
                  <option value="PENDING_EVALUATION">Has pending evaluations</option>
                  <option value="HAS_ENROLMENTS">Has active enrolments</option>
                  <option value="ZERO_COMPLETIONS">Enrolled, zero completions</option>
                </select>
              </Labelled>

              <Labelled label="Sort by">
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as PerformanceSort);
                    setPage(1);
                  }}
                  className={control}
                >
                  <option value="enrolled">Most enrolled</option>
                  <option value="title">Course name (A–Z)</option>
                  <option value="completionDesc">Highest completion rate</option>
                  <option value="completionAsc">Lowest completion rate</option>
                  <option value="pendingDesc">Most pending evaluations</option>
                </select>
              </Labelled>
            </form>

            {/* Active Filter Indicators */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Showing <strong>{formatCount(filtered.length)}</strong> of <strong>{formatCount(items.length)}</strong>{' '}
                course(s)
              </span>
              {hasActiveFilters && (
                <Button variant="outline" onClick={clearFilters}>
                  Clear All Filters
                </Button>
              )}
            </div>

            {/* Tables */}
            {paged.items.length === 0 ? (
              <EmptyState title="No courses match the selected filters" />
            ) : (
              <div className="space-y-6">
                {(category === 'all' || category === 'completion') && (
                  <Table
                    head={[
                      'Course',
                      'Status',
                      'Enrolled',
                      'Completed',
                      'Completion Rate',
                      'Average Progress',
                    ]}
                    rows={paged.items.map((c) => [
                      <Link
                        key="t"
                        href={`/admin/courses/${c.courseId}`}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {c.title}
                      </Link>,
                      <State key="s" value={c.status} />,
                      formatCount(c.enrolled),
                      formatCount(c.completed),
                      formatPercent(c.completionRate),
                      <div key="p" className="min-w-28">
                        <Progress
                          value={c.averageProgress ?? 0}
                          label={`${c.title} average progress`}
                        />
                      </div>,
                    ])}
                  />
                )}

                {(category === 'all' || category === 'assignments') && (
                  <div>
                    {category === 'all' && (
                      <h3 className="mb-2 text-sm font-bold text-slate-900">Assignment Submissions</h3>
                    )}
                    <Table
                      head={[
                        'Course',
                        'Submitted',
                        'Awaiting Evaluation',
                        'Evaluated, Not Released',
                        'Released',
                      ]}
                      rows={paged.items.map((c) => [
                        c.title,
                        formatCount(c.assignments.submitted),
                        c.assignments.awaitingEvaluation > 0 ? (
                          <span key="a" className="font-semibold text-amber-700">
                            {formatCount(c.assignments.awaitingEvaluation)}
                          </span>
                        ) : (
                          '0'
                        ),
                        formatCount(c.assignments.evaluatedNotReleased),
                        formatCount(c.assignments.released),
                      ])}
                    />
                  </div>
                )}

                {(category === 'all' || category === 'examinations') && (
                  <div>
                    {category === 'all' && (
                      <h3 className="mb-2 text-sm font-bold text-slate-900">Examinations</h3>
                    )}
                    <Table
                      head={[
                        'Course',
                        'Participants',
                        'Awaiting Evaluation',
                        'Evaluated, Not Released',
                        'Released',
                        'Pass Rate (Released)',
                      ]}
                      rows={paged.items.map((c) => [
                        c.title,
                        formatCount(c.examinations.participants),
                        c.examinations.awaitingEvaluation > 0 ? (
                          <span key="ea" className="font-semibold text-amber-700">
                            {formatCount(c.examinations.awaitingEvaluation)}
                          </span>
                        ) : (
                          '0'
                        ),
                        formatCount(c.examinations.evaluatedNotReleased),
                        formatCount(c.examinations.released),
                        formatPercent(c.examinations.passRate),
                      ])}
                    />
                  </div>
                )}

                {/* Pagination */}
                {paged.totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <span>
                      Page {paged.page} of {paged.totalPages} ({formatCount(paged.total)} courses)
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        disabled={paged.page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        disabled={paged.page >= paged.totalPages}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}

                <p className="text-xs text-slate-500">
                  All figures reflect real database totals. A dash (—) indicates there is no released or enrolled data to measure yet.
                </p>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
