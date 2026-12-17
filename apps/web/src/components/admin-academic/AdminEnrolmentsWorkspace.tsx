'use client';

import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Eye,
  GraduationCap,
  Inbox,
  RefreshCw,
  Search,
  ShieldCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Query, useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, Progress, Table, cx } from '@/components/ui';
import { words } from '@/lib/discovery';
import {
  day,
  ENROLMENT_STATUSES,
  moment,
  OVERSIGHT,
  query,
  stateLabel,
  type EnrolmentRequestRow,
  type EnrolmentRow,
  type EnrolmentSummary,
  type EnrolmentTransferRow,
  type History,
  type Page,
} from '@/lib/oversight';
import { useDebounced } from '@/lib/useDebounced';
import { State } from './shared';

type EnrolmentTab = 'all' | 'pending' | 'active' | 'withdrawn' | 'transfers' | 'requests';

interface CourseOption {
  id: string;
  title: string;
}

const initials = (name: string | null | undefined) => {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || 'ST';
};

const AVATAR_TONES = [
  'bg-violet-100 text-violet-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
];

function avatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function EnrolmentDetailPanel({ enrolment, onClose }: { enrolment: EnrolmentRow; onClose: () => void }) {
  const history = useApi<History>(`${OVERSIGHT}/enrolments/${enrolment.id}/history`);

  return (
    <Card
      title={`Enrolment Details · ${enrolment.studentName ?? 'Unnamed student'}`}
      action={
        <Button variant="outline" onClick={onClose} aria-label="Close enrolment details">
          <X className="h-4 w-4" /> Close
        </Button>
      }
    >
      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Student</p>
          <Link href={`/admin/students/${enrolment.studentId}`} className="text-sm font-semibold text-(--accent) hover:underline">
            {enrolment.studentName ?? 'Unnamed student'}
          </Link>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">Course</p>
          <Link href={`/admin/courses/${enrolment.courseId}`} className="text-sm font-semibold text-slate-900 hover:text-(--accent) hover:underline">
            {enrolment.courseTitle || 'Untitled course'}
          </Link>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">Current Status & Source</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <State value={enrolment.status} />
            <span className="text-xs text-slate-600">{words(enrolment.source)}</span>
          </div>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">Enrolled / Ended</p>
          <p className="text-sm font-medium text-slate-800">
            {day(enrolment.enrolledAt)}
            {enrolment.endedAt ? ` · Ended ${day(enrolment.endedAt)}` : ''}
          </p>
        </div>
      </div>

      <Query query={history}>
        {(h) => (
          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Course Enrolment History</h3>
              <Table
                head={['Enrolled', 'Status', 'Source', 'Ended']}
                rows={h.enrolments.map((e) => [
                  day(e.enrolledAt),
                  <State key="s" value={e.status} />,
                  words(e.source),
                  day(e.endedAt),
                ])}
              />
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Audit Events</h3>
              {h.events.length ? (
                <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-sm">
                  {h.events.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0">
                      <span className="font-medium text-slate-800">{words(e.action)}</span>
                      <span className="text-xs text-slate-500">
                        {e.actorName ?? 'System'} · {moment(e.at)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-600">No audit entries recorded for this course enrolment.</p>
              )}
            </div>
          </div>
        )}
      </Query>
    </Card>
  );
}

export function AdminEnrolmentsWorkspace() {
  const [tab, setTab] = useState<EnrolmentTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounced(searchInput.trim(), 300);
  const [courseId, setCourseId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [selected, setSelected] = useState<EnrolmentRow | null>(null);

  const summary = useApi<EnrolmentSummary>(`${OVERSIGHT}/enrolments/summary`, { staleTime: 30_000 });
  const coursesQuery = useApi<{ items: CourseOption[] }>('/admin/courses?limit=100', { staleTime: 60_000 });

  const effectiveStatus = useMemo(() => {
    if (tab === 'active') return 'ACTIVE';
    if (tab === 'withdrawn') return 'DROPPED';
    if (tab === 'pending') return 'PENDING';
    return statusFilter;
  }, [tab, statusFilter]);

  const isDirectoryTab = tab === 'all' || tab === 'active' || tab === 'withdrawn' || tab === 'pending';

  const enrolmentsUrl = useMemo(
    () =>
      isDirectoryTab
        ? query(`${OVERSIGHT}/enrolments`, {
            search: debouncedSearch,
            courseId,
            status: effectiveStatus,
            fromDate,
            toDate,
            page,
            limit,
          })
        : null,
    [isDirectoryTab, debouncedSearch, courseId, effectiveStatus, fromDate, toDate, page, limit],
  );

  const enrolments = useApi<Page<EnrolmentRow>>(enrolmentsUrl, { keepPrevious: true });
  const transfers = useApi<Page<EnrolmentTransferRow>>(
    tab === 'transfers' ? query(`${OVERSIGHT}/enrolments/transfers`, { page, limit }) : null,
    { keepPrevious: true },
  );
  const requests = useApi<Page<EnrolmentRequestRow>>(
    tab === 'requests' ? query(`${OVERSIGHT}/enrolments/requests`, { page, limit }) : null,
    { keepPrevious: true },
  );

  const switchTab = (next: EnrolmentTab) => {
    setTab(next);
    setPage(1);
    setSelected(null);
  };

  const clearFilters = () => {
    setSearchInput('');
    setCourseId('');
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const hasFilters = Boolean(searchInput || courseId || (tab === 'all' && statusFilter) || fromDate || toDate);

  const pendingTotal =
    (summary.data?.pendingCourseEnrolments ?? 0) + (summary.data?.pendingAcademicEnrolments ?? 0);

  const kpis = [
    {
      key: 'total',
      label: 'Total Enrolments',
      value: summary.data?.totalEnrolments ?? 0,
      hint: 'All recorded course enrolments',
      icon: Users,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      targetTab: 'all' as EnrolmentTab,
    },
    {
      key: 'active',
      label: 'Active Enrolments',
      value: summary.data?.activeEnrolments ?? 0,
      hint:
        summary.data && summary.data.totalEnrolments > 0
          ? `${Math.round((summary.data.activeEnrolments / summary.data.totalEnrolments) * 100)}% of total`
          : 'Currently active',
      icon: CheckCircle2,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      targetTab: 'active' as EnrolmentTab,
    },
    {
      key: 'pending',
      label: 'Pending Approvals',
      value: pendingTotal,
      hint: pendingTotal > 0 ? 'Awaiting review or activation' : 'No pending approvals',
      icon: Clock,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      targetTab: 'pending' as EnrolmentTab,
    },
    {
      key: 'transfers',
      label: 'Transfers',
      value: summary.data?.transfersCount ?? 0,
      hint: 'Recorded class transfers',
      icon: ArrowLeftRight,
      tint: 'bg-sky-50 border-sky-200/70',
      iconTone: 'bg-sky-100 text-sky-700',
      targetTab: 'transfers' as EnrolmentTab,
    },
    {
      key: 'withdrawn',
      label: 'Withdrawn',
      value: summary.data?.withdrawnEnrolments ?? 0,
      hint:
        summary.data && summary.data.totalEnrolments > 0
          ? `${Math.round((summary.data.withdrawnEnrolments / summary.data.totalEnrolments) * 100)}% of total`
          : 'Student-initiated withdrawals',
      icon: UserMinus,
      tint: 'bg-rose-50 border-rose-200/70',
      iconTone: 'bg-rose-100 text-rose-700',
      targetTab: 'withdrawn' as EnrolmentTab,
    },
  ];

  const tabs: Array<{ id: EnrolmentTab; label: string; icon: typeof Users; badge?: number }> = [
    { id: 'all', label: 'All Enrolments', icon: Users },
    { id: 'pending', label: 'Pending Approvals', icon: Clock, badge: pendingTotal },
    { id: 'active', label: 'Active Enrolments', icon: GraduationCap },
    { id: 'withdrawn', label: 'Withdrawn', icon: UserMinus },
    { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
    { id: 'requests', label: 'Enrolment Requests', icon: Inbox },
  ];

  const renderPager = (total: number, currentPage: number, currentLimit: number) => {
    const pages = Math.max(1, Math.ceil(total / currentLimit));
    const start = total === 0 ? 0 : (currentPage - 1) * currentLimit + 1;
    const end = Math.min(total, currentPage * currentLimit);
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
        <p aria-live="polite">
          Showing {start} – {end} of {total} records
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Rows per page
            <select
              aria-label="Rows per page"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800"
              value={currentLimit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" disabled={currentPage <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="px-2 text-xs font-medium text-slate-700">
              Page {currentPage} of {pages}
            </span>
            <Button variant="outline" disabled={currentPage >= pages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Enrolment Management</h1>
            <p className="text-sm text-slate-600">
              Manage student enrolments, track status, and monitor admission to courses and classes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Read-only oversight · Self-enrolment policy
          </span>
          <Button
            variant="outline"
            onClick={() => {
              void summary.refetch();
              if (isDirectoryTab) void enrolments.refetch();
              if (tab === 'transfers') void transfers.refetch();
              if (tab === 'requests') void requests.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav aria-label="Enrolment sections" className="flex flex-wrap gap-1 border-b border-slate-200">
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
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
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
                onClick={() => switchTab(kpi.targetTab)}
                className={cx(
                  'group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:shadow-sm',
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

      {/* Selected Enrolment Read-Only Detail Panel */}
      {selected && <EnrolmentDetailPanel enrolment={selected} onClose={() => setSelected(null)} />}

      {/* Directory Tabs (All, Pending, Active, Withdrawn) */}
      {isDirectoryTab && (
        <Card
          title={
            tab === 'all'
              ? 'Enrolment Directory'
              : tab === 'active'
                ? 'Active Enrolments'
                : tab === 'withdrawn'
                  ? 'Withdrawn Enrolments'
                  : 'Pending Enrolments'
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : undefined
          }
        >
          {tab === 'pending' && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              Course self-enrolments with <strong>Pending</strong> status are governed by student eligibility and course capacity rules.
              Direct administrative enrolment creation and withdrawal remain disabled to preserve student self-enrolment policy.
            </div>
          )}

          {/* Filter Bar */}
          <form
            role="search"
            aria-label="Filter enrolments"
            onSubmit={(e) => e.preventDefault()}
            className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <label className="block lg:col-span-2">
              <span className="mb-1 block text-xs font-medium text-slate-600">Search student or course</span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  maxLength={100}
                  placeholder="Search by student name or course..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Course</span>
              <select
                aria-label="Course filter"
                value={courseId}
                onChange={(e) => {
                  setCourseId(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
              >
                <option value="">All Courses</option>
                {(coursesQuery.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>

            {tab === 'all' && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Status</span>
                <select
                  aria-label="Enrolment status filter"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  {ENROLMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {stateLabel(s)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className={cx('grid grid-cols-2 gap-2', tab !== 'all' ? 'lg:col-span-2' : '')}>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">From date</span>
                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">To date</span>
                <input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </label>
            </div>
          </form>

          {/* Table */}
          <div aria-busy={enrolments.isPlaceholderData} className={enrolments.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
            {enrolments.isError ? (
              <ErrorState message={enrolments.error.message} onRetry={() => void enrolments.refetch()} />
            ) : !enrolments.data ? (
              <LoadingState label="Loading enrolments" />
            ) : !enrolments.data.items.length ? (
              <EmptyState title="No enrolments found">
                {hasFilters
                  ? 'Try adjusting your search or date filters to see matching enrolment records.'
                  : 'No student enrolment records match this view yet.'}
              </EmptyState>
            ) : (
              <>
                <Table
                  head={
                    tab === 'withdrawn'
                      ? ['Student', 'Course', 'Source', 'Enrolment Date', 'Withdrawn Date', 'Status', 'Actions']
                      : ['Student', 'Course', 'Source', 'Enrolment Date', 'Progress', 'Status', 'Actions']
                  }
                  rows={enrolments.data.items.map((e) => [
                    <div key="student" className="flex items-center gap-2.5">
                      <span
                        className={cx(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                          avatarTone(e.studentId),
                        )}
                        aria-hidden="true"
                      >
                        {initials(e.studentName)}
                      </span>
                      <Link href={`/admin/students/${e.studentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                        {e.studentName ?? 'Unnamed student'}
                      </Link>
                    </div>,
                    <Link key="course" href={`/admin/courses/${e.courseId}`} className="font-medium text-slate-800 hover:text-(--accent) hover:underline">
                      {e.courseTitle || 'Untitled course'}
                    </Link>,
                    <span key="src" className="text-xs text-slate-600">
                      {words(e.source)}
                    </span>,
                    <span key="date" className="text-sm text-slate-700">
                      {day(e.enrolledAt)}
                    </span>,
                    tab === 'withdrawn' ? (
                      <span key="ended" className="text-sm text-slate-700">
                        {day(e.endedAt)}
                      </span>
                    ) : (
                      <div key="prog" className="min-w-28">
                        <Progress value={e.progressPercentage} label={`${e.studentName ?? 'Student'} progress on ${e.courseTitle}`} />
                      </div>
                    ),
                    <State key="status" value={e.status} />,
                    <Button key="view" variant="outline" onClick={() => setSelected(e)}>
                      <Eye className="h-3.5 w-3.5" /> View
                    </Button>,
                  ])}
                />
                {renderPager(enrolments.data.total, enrolments.data.page, enrolments.data.limit)}
              </>
            )}
          </div>

          <p className="mt-3 text-xs text-slate-500">
            This page is read-only. Students enrol and withdraw themselves under the existing enrolment rules.
          </p>
        </Card>
      )}

      {/* Transfers Tab */}
      {tab === 'transfers' && (
        <Card title="Academic Class Transfers">
          {transfers.isError ? (
            <ErrorState message={transfers.error.message} onRetry={() => void transfers.refetch()} />
          ) : !transfers.data ? (
            <LoadingState label="Loading transfers" />
          ) : !transfers.data.items.length ? (
            <EmptyState title="No class transfers recorded">
              Recorded student class transfers will appear here once an academic transfer is logged.
            </EmptyState>
          ) : (
            <>
              <Table
                head={['Student', 'Enrolment #', 'From Class', 'To Class', 'Transfer Date', 'Reason', 'Approved By']}
                rows={transfers.data.items.map((t) => [
                  <Link key="st" href={`/admin/students/${t.studentId}`} className="font-semibold text-(--accent) hover:underline">
                    {t.studentName ?? 'Unnamed student'}
                  </Link>,
                  <span key="num" className="font-mono text-xs text-slate-700">
                    {t.enrolmentNumber}
                  </span>,
                  t.fromClassName,
                  t.toClassName,
                  day(t.transferDate),
                  t.transferReason ?? '—',
                  t.approvedByName ?? '—',
                ])}
              />
              {renderPager(transfers.data.total, transfers.data.page, transfers.data.limit)}
            </>
          )}
        </Card>
      )}

      {/* Enrolment Requests Tab */}
      {tab === 'requests' && (
        <Card title="Enrolment Requests">
          {requests.isError ? (
            <ErrorState message={requests.error.message} onRetry={() => void requests.refetch()} />
          ) : !requests.data ? (
            <LoadingState label="Loading enrolment requests" />
          ) : !requests.data.items.length ? (
            <EmptyState title="No enrolment requests found">
              Student enrolment requests submitted through the request workflow will appear here.
            </EmptyState>
          ) : (
            <>
              <Table
                head={['Student', 'Requested Course', 'Request Date', 'Status', 'Reviewed By', 'Notes']}
                rows={requests.data.items.map((r) => [
                  <Link key="st" href={`/admin/students/${r.studentId}`} className="font-semibold text-(--accent) hover:underline">
                    {r.studentName ?? 'Unnamed student'}
                  </Link>,
                  r.requestedCourseTitle ?? 'Programme / Pathway Request',
                  day(r.createdAt),
                  <State key="s" value={r.status} />,
                  r.reviewedByName ? `${r.reviewedByName}${r.reviewedAt ? ` (${day(r.reviewedAt)})` : ''}` : '—',
                  r.rejectionReason ?? '—',
                ])}
              />
              {renderPager(requests.data.total, requests.data.page, requests.data.limit)}
            </>
          )}
        </Card>
      )}
    </div>
  );
}
