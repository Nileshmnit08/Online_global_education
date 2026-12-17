'use client';

import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  LayoutDashboard,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, Table, cx } from '@/components/ui';
import { useDebounced } from '@/lib/useDebounced';

type AssignmentTab = 'overview' | 'assignments' | 'submissions' | 'evaluation' | 'analytics' | 'settings';

interface SummaryResponse {
  totalAssignments: number;
  publishedAssignments: number;
  draftAssignments: number;
  completedAssignments: number;
  totalSubmissions: number;
  pendingEvaluation: number;
  overdueAssignments: number;
  returnedForCorrection: number;
}

interface AssignmentListItem {
  id: string;
  title: string;
  assignmentType: string;
  status: string;
  courseId: string;
  courseTitle: string | null;
  courseCode: string | null;
  tutorId: string;
  tutorName: string;
  maximumMarks: number;
  dueAt: string;
  submittedCount: number;
  pendingEvaluationCount: number;
  evaluatedCount: number;
}

interface AssignmentListResponse {
  items: AssignmentListItem[];
  total: number;
  page: number;
  pageSize: number;
}

interface GlobalSubmissionItem {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  courseTitle: string | null;
  studentId: string;
  studentCode: string | null;
  studentName: string;
  attemptNumber: number;
  submittedAt: string | null;
  submissionStatus: string;
  isSubmitted: boolean;
  isLate: boolean;
  attachmentCount: number;
  evaluationStatus: string;
  releasedMarks: number | null;
  maximumMarks: number;
}

interface GlobalSubmissionResponse {
  items: GlobalSubmissionItem[];
  total: number;
  page: number;
  pageSize: number;
}

interface AnalyticsResponse {
  formulas: {
    submissionRate: string;
    completionRate: string;
    lateSubmissionPercentage: string;
  };
  totals: {
    publishedTargetedAssignments: number;
    expectedSubmissions: number;
    totalHandedIn: number;
    lateSubmissions: number;
    pendingEvaluationCount: number;
    evaluatedCount: number;
    submissionRate: number;
    completionRate: number;
    lateSubmissionPercentage: number;
  };
  courseBreakdown: Array<{
    courseId: string;
    courseTitle: string;
    assignments: number;
    expected: number;
    submitted: number;
    evaluated: number;
    submissionRate: number;
    completionRate: number;
  }>;
  tutorWorkload: Array<{
    tutorId: string;
    tutorName: string;
    assignments: number;
    pendingEvaluation: number;
    evaluated: number;
  }>;
}

interface CourseOption {
  id: string;
  title: string;
}

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  CLOSED: 'bg-violet-50 text-violet-700 border-violet-200',
  ARCHIVED: 'bg-rose-50 text-rose-700 border-rose-200',
  EVALUATED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SUBMITTED: 'bg-sky-50 text-sky-700 border-sky-200',
  RESUBMITTED: 'bg-sky-50 text-sky-700 border-sky-200',
  REVISION_REQUIRED: 'bg-amber-50 text-amber-700 border-amber-200',
  IN_PROGRESS: 'bg-slate-100 text-slate-700 border-slate-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  PUBLISHED_EVAL: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const formatDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—';

const formatDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

function StatusBadge({ value }: { value: string }) {
  const cls = STATUS_BADGE[value] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={cx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', cls)}>
      {value.replace(/_/g, ' ')}
    </span>
  );
}

export function AdminAssignmentsDashboard() {
  const [tab, setTab] = useState<AssignmentTab>('overview');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounced(searchInput.trim(), 300);
  const [courseId, setCourseId] = useState('');
  const [status, setStatus] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [subSearchInput, setSubSearchInput] = useState('');
  const debouncedSubSearch = useDebounced(subSearchInput.trim(), 300);
  const [subStatusFilter, setSubStatusFilter] = useState('');
  const [subPage, setSubPage] = useState(1);

  const summaryPath = useMemo(() => {
    const p = new URLSearchParams();
    if (dueFrom) p.set('from', dueFrom);
    if (dueTo) p.set('to', dueTo);
    const qs = p.toString();
    return qs ? `/admin/assignments/summary?${qs}` : '/admin/assignments/summary';
  }, [dueFrom, dueTo]);

  const listPath = useMemo(() => {
    if (tab !== 'overview' && tab !== 'assignments') return null;
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('pageSize', String(pageSize));
    if (debouncedSearch) p.set('q', debouncedSearch);
    if (courseId) p.set('courseId', courseId);
    if (status) p.set('status', status);
    if (submissionStatus) p.set('submissionStatus', submissionStatus);
    if (dueFrom) p.set('dueFrom', dueFrom);
    if (dueTo) p.set('dueTo', dueTo);
    return `/admin/assignments?${p.toString()}`;
  }, [tab, page, pageSize, debouncedSearch, courseId, status, submissionStatus, dueFrom, dueTo]);

  const submissionsPath = useMemo(() => {
    if (tab !== 'submissions' && tab !== 'evaluation') return null;
    const p = new URLSearchParams();
    p.set('page', String(subPage));
    p.set('pageSize', String(pageSize));
    if (debouncedSubSearch) p.set('q', debouncedSubSearch);
    const effectiveSubStatus = tab === 'evaluation' ? 'PENDING_EVALUATION' : subStatusFilter;
    if (effectiveSubStatus) p.set('status', effectiveSubStatus);
    return `/admin/assignments/submissions?${p.toString()}`;
  }, [tab, subPage, pageSize, debouncedSubSearch, subStatusFilter]);

  const analyticsPath = useMemo(() => {
    if (tab !== 'analytics' && tab !== 'overview') return null;
    const p = new URLSearchParams();
    if (dueFrom) p.set('from', dueFrom);
    if (dueTo) p.set('to', dueTo);
    const qs = p.toString();
    return qs ? `/admin/assignments/analytics?${qs}` : '/admin/assignments/analytics';
  }, [tab, dueFrom, dueTo]);

  const summary = useApi<SummaryResponse>(summaryPath, { staleTime: 30_000 });
  const courses = useApi<{ items: CourseOption[] }>('/admin/courses?limit=100', { staleTime: 60_000 });
  const list = useApi<AssignmentListResponse>(listPath, { keepPrevious: true });
  const submissions = useApi<GlobalSubmissionResponse>(submissionsPath, { keepPrevious: true });
  const analytics = useApi<AnalyticsResponse>(analyticsPath, { staleTime: 30_000 });

  const switchTab = (next: AssignmentTab) => {
    setTab(next);
    setPage(1);
    setSubPage(1);
  };

  const clearDirectoryFilters = () => {
    setSearchInput('');
    setCourseId('');
    setStatus('');
    setSubmissionStatus('');
    setDueFrom('');
    setDueTo('');
    setPage(1);
  };

  const hasDirectoryFilters = Boolean(searchInput || courseId || status || submissionStatus || dueFrom || dueTo);

  const kpis = [
    {
      key: 'total',
      label: 'Total Assignments',
      value: summary.data?.totalAssignments ?? 0,
      hint: `${summary.data?.draftAssignments ?? 0} drafts`,
      icon: ClipboardList,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      onClick: () => {
        setStatus('');
        setSubmissionStatus('');
        switchTab('assignments');
      },
    },
    {
      key: 'published',
      label: 'Published',
      value: summary.data?.publishedAssignments ?? 0,
      hint:
        summary.data && summary.data.totalAssignments > 0
          ? `${Math.round((summary.data.publishedAssignments / summary.data.totalAssignments) * 100)}% of total`
          : 'Active assignments',
      icon: CheckCircle2,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      onClick: () => {
        setStatus('PUBLISHED');
        switchTab('assignments');
      },
    },
    {
      key: 'pending',
      label: 'Pending Evaluation',
      value: summary.data?.pendingEvaluation ?? 0,
      hint: (summary.data?.pendingEvaluation ?? 0) > 0 ? 'Requires grading' : 'All caught up',
      icon: Clock,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      onClick: () => switchTab('evaluation'),
    },
    {
      key: 'submissions',
      label: 'Total Submissions',
      value: summary.data?.totalSubmissions ?? 0,
      hint: `${summary.data?.returnedForCorrection ?? 0} returned for correction`,
      icon: FileCheck2,
      tint: 'bg-sky-50 border-sky-200/70',
      iconTone: 'bg-sky-100 text-sky-700',
      onClick: () => switchTab('submissions'),
    },
    {
      key: 'completed',
      label: 'Completed',
      value: summary.data?.completedAssignments ?? 0,
      hint:
        summary.data && summary.data.totalAssignments > 0
          ? `${Math.round((summary.data.completedAssignments / summary.data.totalAssignments) * 100)}% closed`
          : 'Closed assignments',
      icon: Users,
      tint: 'bg-rose-50 border-rose-200/70',
      iconTone: 'bg-rose-100 text-rose-700',
      onClick: () => {
        setStatus('CLOSED');
        switchTab('assignments');
      },
    },
  ];

  const tabs: Array<{ id: AssignmentTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'assignments', label: 'Assignments', icon: ClipboardList },
    { id: 'submissions', label: 'Submissions', icon: FileCheck2 },
    { id: 'evaluation', label: 'Evaluation & Grading', icon: ClipboardCheck, badge: summary.data?.pendingEvaluation },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderAssignmentDirectory = (compact = false) => {
    const items = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const displayItems = compact ? items.slice(0, 5) : items;

    return (
      <Card
        title="Assignment Directory"
        action={
          hasDirectoryFilters ? (
            <Button variant="outline" onClick={clearDirectoryFilters}>
              Clear Filters
            </Button>
          ) : compact ? (
            <Button variant="outline" onClick={() => switchTab('assignments')}>
              View All
            </Button>
          ) : undefined
        }
      >
        <form
          role="search"
          aria-label="Filter assignments"
          onSubmit={(e) => e.preventDefault()}
          className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search by title or description..."
              aria-label="Search assignments"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by course"
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
          >
            <option value="">All Courses</option>
            {(courses.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by assignment status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="CLOSED">Closed</option>
            <option value="ARCHIVED">Archived</option>
          </select>

          <select
            aria-label="Filter by submission status"
            value={submissionStatus}
            onChange={(e) => {
              setSubmissionStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
          >
            <option value="">All Submission States</option>
            <option value="SUBMITTED">Has Submissions</option>
            <option value="PENDING_EVALUATION">Pending Evaluation</option>
            <option value="EVALUATED">Evaluated</option>
            <option value="RETURNED">Returned for Correction</option>
            <option value="LATE">Late Submissions</option>
            <option value="NOT_SUBMITTED">No Submissions</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={dueFrom}
              onChange={(e) => {
                setDueFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Due date from"
              className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
            />
            <input
              type="date"
              value={dueTo}
              onChange={(e) => {
                setDueTo(e.target.value);
                setPage(1);
              }}
              aria-label="Due date to"
              className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
            />
          </div>
        </form>

        <div aria-busy={list.isPlaceholderData} className={list.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          {list.isError ? (
            <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
          ) : !list.data ? (
            <LoadingState label="Loading assignments" />
          ) : displayItems.length === 0 ? (
            <EmptyState title="No assignments found">
              {hasDirectoryFilters
                ? 'Try adjusting your search or filter criteria.'
                : 'No assignments have been created yet.'}
            </EmptyState>
          ) : (
            <>
              <Table
                head={['Assignment', 'Course', 'Tutor', 'Due Date', 'Submissions', 'Evaluation', 'Status', 'Actions']}
                rows={displayItems.map((a) => [
                  <div key="title" className="min-w-44">
                    <Link href={`/admin/assignments/${a.id}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                      {a.title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {a.assignmentType.replace(/_/g, ' ')} · {a.maximumMarks} marks
                    </p>
                  </div>,
                  <span key="course" className="text-sm text-slate-700">
                    {a.courseTitle ?? '—'}
                  </span>,
                  <span key="tutor" className="text-sm text-slate-700">
                    {a.tutorName}
                  </span>,
                  <span key="due" className="text-sm text-slate-700">
                    {formatDateTime(a.dueAt)}
                  </span>,
                  <span key="subs" className="font-medium text-slate-800">
                    {a.submittedCount}
                  </span>,
                  <div key="eval" className="text-xs text-slate-700">
                    <span className="font-semibold text-emerald-700">{a.evaluatedCount} graded</span>
                    {a.pendingEvaluationCount > 0 && (
                      <span className="ml-1.5 text-amber-700">· {a.pendingEvaluationCount} pending</span>
                    )}
                  </div>,
                  <StatusBadge key="st" value={a.status} />,
                  <div key="act" className="flex items-center gap-2">
                    <Link
                      href={`/admin/assignments/${a.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" /> View
                    </Link>
                  </div>,
                ])}
              />

              {!compact && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
                  <p aria-live="polite">
                    Showing {(page - 1) * pageSize + 1} – {Math.min(total, page * pageSize)} of {total} assignments
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      Rows per page
                      <select
                        aria-label="Rows per page"
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setPage(1);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800"
                      >
                        {[10, 15, 25].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                        Previous
                      </Button>
                      <span className="px-2 text-xs font-medium text-slate-700">
                        Page {page} of {totalPages}
                      </span>
                      <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                        Next
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </Card>
    );
  };

  const renderSubmissionsWorkspace = (isEvaluationQueue: boolean) => {
    const items = submissions.data?.items ?? [];
    const total = submissions.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    return (
      <Card
        title={isEvaluationQueue ? 'Evaluation & Grading Queue' : 'Student Submissions'}
        action={
          !isEvaluationQueue && (subSearchInput || subStatusFilter) ? (
            <Button
              variant="outline"
              onClick={() => {
                setSubSearchInput('');
                setSubStatusFilter('');
                setSubPage(1);
              }}
            >
              Clear Filters
            </Button>
          ) : undefined
        }
      >
        {isEvaluationQueue && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            Showing actual handed-in student submissions awaiting evaluation. Unsubmitted in-progress attempts are excluded.
            Grading and release actions remain governed by course-assigned tutor permissions and evaluation release rules.
          </div>
        )}

        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={subSearchInput}
              onChange={(e) => {
                setSubSearchInput(e.target.value);
                setSubPage(1);
              }}
              placeholder="Search by student name or email..."
              aria-label="Search submissions by student"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {!isEvaluationQueue && (
            <select
              aria-label="Filter submissions by status"
              value={subStatusFilter}
              onChange={(e) => {
                setSubStatusFilter(e.target.value);
                setSubPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
            >
              <option value="">All Submission Statuses</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="PENDING_EVALUATION">Pending Evaluation</option>
              <option value="EVALUATED">Evaluated</option>
              <option value="RETURNED">Returned for Correction</option>
              <option value="LATE">Late</option>
              <option value="NOT_SUBMITTED">Not Submitted</option>
            </select>
          )}
        </div>

        <div aria-busy={submissions.isPlaceholderData} className={submissions.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          {submissions.isError ? (
            <ErrorState message={submissions.error.message} onRetry={() => void submissions.refetch()} />
          ) : !submissions.data ? (
            <LoadingState label="Loading submissions" />
          ) : items.length === 0 ? (
            <EmptyState title={isEvaluationQueue ? 'No submissions awaiting evaluation' : 'No submissions found'}>
              {isEvaluationQueue
                ? 'All handed-in submissions have been evaluated.'
                : 'Try adjusting your search or submission status filter.'}
            </EmptyState>
          ) : (
            <>
              <Table
                head={['Student', 'Assignment', 'Submitted At', 'Attempt', 'Attachments', 'Submission Status', 'Evaluation', 'Actions']}
                rows={items.map((s) => [
                  <div key="student">
                    <Link href={`/admin/students/${s.studentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                      {s.studentName}
                    </Link>
                    {s.studentCode && <p className="text-xs text-slate-500">{s.studentCode}</p>}
                  </div>,
                  <div key="assign">
                    <Link href={`/admin/assignments/${s.assignmentId}`} className="font-medium text-slate-800 hover:text-(--accent) hover:underline">
                      {s.assignmentTitle}
                    </Link>
                    {s.courseTitle && <p className="text-xs text-slate-500">{s.courseTitle}</p>}
                  </div>,
                  <span key="date" className="text-sm text-slate-700">
                    {formatDateTime(s.submittedAt)}
                    {s.isLate && <span className="ml-1.5 text-xs font-medium text-rose-600">(Late)</span>}
                  </span>,
                  <span key="att" className="text-sm text-slate-700">
                    #{s.attemptNumber}
                  </span>,
                  <span key="files" className="text-sm text-slate-700">
                    {s.attachmentCount}
                  </span>,
                  <StatusBadge key="sst" value={s.submissionStatus} />,
                  <div key="eval" className="text-xs">
                    <StatusBadge value={s.evaluationStatus} />
                    {s.releasedMarks !== null && (
                      <p className="mt-1 font-medium text-slate-700">
                        {s.releasedMarks} / {s.maximumMarks}
                      </p>
                    )}
                  </div>,
                  <Link
                    key="view"
                    href={`/admin/assignments/${s.assignmentId}/submissions/${s.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> Inspect
                  </Link>,
                ])}
              />

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
                <p aria-live="polite">
                  Showing {(subPage - 1) * pageSize + 1} – {Math.min(total, subPage * pageSize)} of {total} submissions
                </p>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" disabled={subPage <= 1} onClick={() => setSubPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <span className="px-2 text-xs font-medium text-slate-700">
                    Page {subPage} of {totalPages}
                  </span>
                  <Button variant="outline" disabled={subPage >= totalPages} onClick={() => setSubPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <ClipboardList className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Assignment Management</h1>
            <p className="text-sm text-slate-600">
              Create, monitor, grade and analyze assignments across courses and classes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Read-only admin oversight · Tutor-owned creation
          </span>
          <Button
            variant="outline"
            onClick={() => {
              void summary.refetch();
              if (tab === 'overview' || tab === 'assignments') void list.refetch();
              if (tab === 'submissions' || tab === 'evaluation') void submissions.refetch();
              if (tab === 'analytics' || tab === 'overview') void analytics.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* 6 Navigation Tabs */}
      <nav aria-label="Assignment sections" className="flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900',
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 5 Real-Data KPI Cards */}
      {summary.isError ? (
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={kpi.onClick}
                className={cx(
                  'flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:shadow-sm',
                  kpi.tint,
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">{kpi.label}</span>
                  <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', kpi.iconTone)}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-bold tracking-tight text-slate-900">
                    {summary.data ? kpi.value.toLocaleString() : '—'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{kpi.hint}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Card
                title="Recent Assignments"
                action={
                  <Button variant="outline" onClick={() => switchTab('assignments')}>
                    View All
                  </Button>
                }
              >
                {list.isError ? (
                  <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
                ) : !list.data ? (
                  <LoadingState label="Loading recent assignments" />
                ) : list.data.items.length === 0 ? (
                  <EmptyState title="No assignments yet">Assignments created by tutors will appear here.</EmptyState>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {list.data.items.slice(0, 4).map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div>
                          <Link href={`/admin/assignments/${a.id}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                            {a.title}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {a.courseTitle ?? 'Unlinked course'} · Tutor: {a.tutorName}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-slate-600">Due {formatDate(a.dueAt)}</span>
                          <StatusBadge value={a.status} />
                          <Link
                            href={`/admin/assignments/${a.id}/submissions`}
                            className="text-xs font-semibold text-violet-700 hover:underline"
                          >
                            {a.submittedCount} submissions
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 p-5 text-white shadow-sm">
              <h2 className="text-base font-semibold">Quick Actions</h2>
              <p className="mt-1 text-xs text-violet-100">Common assignment administration workflows.</p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => switchTab('assignments')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-white p-3 text-center text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-violet-50"
                >
                  <ClipboardList className="h-4 w-4 text-violet-600" />
                  All Assignments
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('submissions')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-white p-3 text-center text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-violet-50"
                >
                  <FileCheck2 className="h-4 w-4 text-violet-600" />
                  Submissions
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('evaluation')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-white p-3 text-center text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-violet-50"
                >
                  <ClipboardCheck className="h-4 w-4 text-violet-600" />
                  Evaluation Queue
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('analytics')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-white p-3 text-center text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-violet-50"
                >
                  <BarChart3 className="h-4 w-4 text-violet-600" />
                  View Analytics
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('settings')}
                  className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-white/25"
                >
                  <Settings className="h-4 w-4" />
                  Assignment Governance Settings
                </button>
              </div>
            </div>
          </div>

          {renderAssignmentDirectory(true)}
        </div>
      )}

      {/* Assignments Tab */}
      {tab === 'assignments' && renderAssignmentDirectory(false)}

      {/* Submissions Tab */}
      {tab === 'submissions' && renderSubmissionsWorkspace(false)}

      {/* Evaluation & Grading Tab */}
      {tab === 'evaluation' && renderSubmissionsWorkspace(true)}

      {/* Analytics Tab */}
      {tab === 'analytics' && (
        <Card title="Academic Analytics (Published & Targeted Assignments Only)">
          {analytics.isError ? (
            <ErrorState message={analytics.error.message} onRetry={() => void analytics.refetch()} />
          ) : !analytics.data ? (
            <LoadingState label="Computing assignment analytics" />
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">Published & Targeted</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {analytics.data.totals.publishedTargetedAssignments}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {analytics.data.totals.expectedSubmissions} expected submissions
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">Submission Rate</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {analytics.data.totals.submissionRate}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{analytics.data.formulas.submissionRate}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">Evaluation Completion</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {analytics.data.totals.completionRate}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{analytics.data.formulas.completionRate}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">Late Submissions</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {analytics.data.totals.lateSubmissionPercentage}%
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{analytics.data.formulas.lateSubmissionPercentage}</p>
                </div>
              </div>

              {analytics.data.courseBreakdown.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-900">Course Breakdown</h3>
                  <Table
                    head={['Course', 'Assignments', 'Expected', 'Submitted', 'Evaluated', 'Submission Rate', 'Completion Rate']}
                    rows={analytics.data.courseBreakdown.map((c) => [
                      c.courseTitle,
                      c.assignments,
                      c.expected,
                      c.submitted,
                      c.evaluated,
                      `${c.submissionRate}%`,
                      `${c.completionRate}%`,
                    ])}
                  />
                </div>
              )}

              {analytics.data.tutorWorkload.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-slate-900">Tutor Workload</h3>
                  <Table
                    head={['Tutor', 'Assignments', 'Pending Evaluation', 'Evaluated']}
                    rows={analytics.data.tutorWorkload.map((t) => [
                      t.tutorName,
                      t.assignments,
                      t.pendingEvaluation,
                      t.evaluated,
                    ])}
                  />
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Settings Tab */}
      {tab === 'settings' && (
        <Card title="Assignment Governance & Lifecycle Policies">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Creation & Ownership</h3>
              <p className="mt-1 text-xs text-slate-600">
                Assignments are authored and published by course-assigned tutors under strict course ownership and student targeting rules (D4/D5). Removed tutors lose access automatically.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Submission & Resubmission</h3>
              <p className="mt-1 text-xs text-slate-600">
                Only active enrolled students can start and submit attempts (D6). Duplicate resubmissions from double-clicks are prevented, and unsubmitted attempts cannot be returned for correction (D9/D10).
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Evaluation & Grade Release</h3>
              <p className="mt-1 text-xs text-slate-600">
                Draft evaluations remain hidden from students until explicitly published/released (D1). Internal tutor marking notes are excluded from student and read-only admin views.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Analytics Scope</h3>
              <p className="mt-1 text-xs text-slate-600">
                Analytics include published & targeted assignments only, counting due-but-unopened targets in expected denominators (D8) and excluding draft assignments.
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
