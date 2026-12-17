'use client';

import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Clock,
  Download,
  Eye,
  GraduationCap,
  HeartHandshake,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, Progress, Table, cx } from '@/components/ui';
import { words } from '@/lib/discovery';
import {
  ACCOUNT_STATUSES,
  day,
  ENROLMENT_STATUSES,
  OVERSIGHT,
  percent,
  query,
  stateLabel,
  type EnrolmentRequestRow,
  type EnrolmentRow,
  type Page,
} from '@/lib/oversight';
import { useDebounced } from '@/lib/useDebounced';
import { State } from './shared';

type StudentTab = 'all' | 'active' | 'enrolments' | 'progress' | 'pending';

interface StudentSummary {
  totalStudents: number;
  activeStudents: number;
  enrolledStudents: number;
  pendingEnrollments: number;
}

interface AdminStudentRow {
  id: string;
  email: string | null;
  name: string | null;
  accountStatus: string;
  studentCode: string | null;
  academicStatus: string | null;
  enrolledCoursesCount: number;
  completedCoursesCount: number;
  registeredAt: string;
}

interface AdminStudentListResponse {
  items: AdminStudentRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface StudentProgressResponse {
  items: Array<{
    studentId: string;
    studentCode: string | null;
    name: string;
    email: string | null;
    accountStatus: string;
    attendancePercentage: number | null;
    assignmentsSubmitted: number;
    examAverage: number | null;
    courseProgress: number;
    trend: string;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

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

function initials(name: string | null | undefined, email: string | null | undefined) {
  const source = name?.trim() || email?.split('@')[0] || 'ST';
  const parts = source.split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase().slice(0, 2) || 'ST';
}

function csvCell(value: string | number | null | undefined) {
  const raw = value === null || value === undefined ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

export function AdminStudentsWorkspace() {
  const [tab, setTab] = useState<StudentTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounced(searchInput.trim(), 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [enrolmentStatus, setEnrolmentStatus] = useState('');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const [subSearchInput, setSubSearchInput] = useState('');
  const debouncedSubSearch = useDebounced(subSearchInput.trim(), 300);
  const [subPage, setSubPage] = useState(1);

  const summary = useApi<StudentSummary>('/admin/students/summary', { staleTime: 30_000 });

  const isDirectoryTab = tab === 'all' || tab === 'active';

  const studentsUrl = useMemo(() => {
    if (!isDirectoryTab) return null;
    const p = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (debouncedSearch) p.set('search', debouncedSearch);
    const effectiveStatus = tab === 'active' ? 'ACTIVE' : statusFilter;
    if (effectiveStatus) p.set('status', effectiveStatus);
    if (enrolmentStatus) p.set('enrolmentStatus', enrolmentStatus);
    if (registeredFrom) p.set('registeredFrom', registeredFrom);
    if (registeredTo) p.set('registeredTo', registeredTo);
    return `/admin/students?${p.toString()}`;
  }, [isDirectoryTab, tab, page, limit, debouncedSearch, statusFilter, enrolmentStatus, registeredFrom, registeredTo]);

  const enrolmentsUrl = useMemo(
    () =>
      tab === 'enrolments'
        ? query(`${OVERSIGHT}/enrolments`, {
            search: debouncedSubSearch,
            status: enrolmentStatus,
            page: subPage,
            limit,
          })
        : null,
    [tab, debouncedSubSearch, enrolmentStatus, subPage, limit],
  );

  const progressUrl = useMemo(() => {
    if (tab !== 'progress') return null;
    const p = new URLSearchParams({ page: String(subPage), pageSize: String(limit) });
    if (debouncedSubSearch) p.set('q', debouncedSubSearch);
    return `/admin/academic-reports/students?${p.toString()}`;
  }, [tab, subPage, limit, debouncedSubSearch]);

  const students = useApi<AdminStudentListResponse>(studentsUrl, { keepPrevious: true });
  const enrolments = useApi<Page<EnrolmentRow>>(enrolmentsUrl, { keepPrevious: true });
  const progress = useApi<StudentProgressResponse>(progressUrl, { keepPrevious: true });
  const pendingAccounts = useApi<AdminStudentListResponse>(
    tab === 'pending' ? '/admin/students?status=PENDING&page=1&limit=20' : null,
  );
  const pendingRequests = useApi<Page<EnrolmentRequestRow>>(
    tab === 'pending' ? `${OVERSIGHT}/enrolments/requests?status=PENDING&page=1&limit=20` : null,
  );

  const switchTab = (next: StudentTab) => {
    setTab(next);
    setPage(1);
    setSubPage(1);
  };

  const clearDirectoryFilters = () => {
    setSearchInput('');
    setStatusFilter('');
    setEnrolmentStatus('');
    setRegisteredFrom('');
    setRegisteredTo('');
    setPage(1);
  };

  const hasDirectoryFilters = Boolean(
    searchInput || (tab === 'all' && statusFilter) || enrolmentStatus || registeredFrom || registeredTo,
  );

  const handleExportCsv = () => {
    const rows = students.data?.items ?? [];
    if (!rows.length) return;
    const header = ['Student Name', 'Student ID', 'Email', 'Account Status', 'Enrolled Courses', 'Completed Courses', 'Registered Date'];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((s) =>
        [
          s.name ?? 'Name not provided',
          s.studentCode ?? '—',
          s.email ?? '—',
          s.accountStatus,
          s.enrolledCoursesCount,
          s.completedCoursesCount,
          day(s.registeredAt),
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `students-export-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const kpis = [
    {
      key: 'total',
      label: 'Total Students',
      value: summary.data?.totalStudents ?? 0,
      hint: 'All registered student accounts',
      icon: Users,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      targetTab: 'all' as StudentTab,
    },
    {
      key: 'active',
      label: 'Active Students',
      value: summary.data?.activeStudents ?? 0,
      hint:
        summary.data && summary.data.totalStudents > 0
          ? `${Math.round((summary.data.activeStudents / summary.data.totalStudents) * 100)}% of total`
          : 'Active accounts',
      icon: UserCheck,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      targetTab: 'active' as StudentTab,
    },
    {
      key: 'enrolled',
      label: 'Enrolled Students',
      value: summary.data?.enrolledStudents ?? 0,
      hint: 'Currently in courses',
      icon: BookOpen,
      tint: 'bg-sky-50 border-sky-200/70',
      iconTone: 'bg-sky-100 text-sky-700',
      targetTab: 'enrolments' as StudentTab,
    },
    {
      key: 'pending',
      label: 'Pending Enrolments',
      value: summary.data?.pendingEnrollments ?? 0,
      hint: (summary.data?.pendingEnrollments ?? 0) > 0 ? 'Awaiting processing' : 'No pending requests',
      icon: Clock,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      targetTab: 'pending' as StudentTab,
    },
  ];

  const tabs: Array<{ id: StudentTab; label: string; icon: typeof Users; badge?: number }> = [
    { id: 'all', label: 'All Students', icon: Users },
    { id: 'active', label: 'Active Students', icon: UserCheck },
    { id: 'enrolments', label: 'Enrolments', icon: BookOpen },
    { id: 'progress', label: 'Academic Progress', icon: BarChart3 },
    { id: 'pending', label: 'Pending Actions', icon: Clock, badge: summary.data?.pendingEnrollments ?? 0 },
  ];

  const renderPager = (
    total: number,
    currentPage: number,
    totalPages: number,
    onPageChange: (next: number) => void,
  ) => {
    const start = total === 0 ? 0 : (currentPage - 1) * limit + 1;
    const end = Math.min(total, currentPage * limit);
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
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
                setSubPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800"
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>
              Previous
            </Button>
            <span className="px-2 text-xs font-medium text-slate-700">
              Page {currentPage} of {totalPages}
            </span>
            <Button variant="outline" disabled={currentPage >= totalPages} onClick={() => onPageChange(currentPage + 1)}>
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Student Management</h1>
            <p className="text-sm text-slate-600">
              Manage student accounts, enrolments, academic progress and account status.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Self-registration &amp; OTP verification preserved
          </span>
          <Button
            variant="outline"
            onClick={() => {
              void summary.refetch();
              if (isDirectoryTab) void students.refetch();
              if (tab === 'enrolments') void enrolments.refetch();
              if (tab === 'progress') void progress.refetch();
              if (tab === 'pending') {
                void pendingAccounts.refetch();
                void pendingRequests.refetch();
              }
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* 5 Navigation Tabs */}
      <nav aria-label="Student management sections" className="flex flex-wrap gap-1 border-b border-slate-200">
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
              {typeof item.badge === 'number' && (
                <span
                  className={cx(
                    'rounded-full px-2 py-0.5 text-xs font-semibold',
                    item.badge > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 4 Real-Data KPI Cards */}
      {summary.isError ? (
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => switchTab(kpi.targetTab)}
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

      {/* Tabs 1 & 2: All Students / Active Students Directory */}
      {isDirectoryTab && (
        <Card
          title={tab === 'active' ? 'Active Students' : 'Student Directory'}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {hasDirectoryFilters && (
                <Button variant="outline" onClick={clearDirectoryFilters}>
                  Clear Filters
                </Button>
              )}
              <Button variant="outline" disabled={!students.data?.items.length} onClick={handleExportCsv}>
                <Download className="h-4 w-4" /> Export
              </Button>
            </div>
          }
        >
          <form
            role="search"
            aria-label="Filter student directory"
            onSubmit={(e) => e.preventDefault()}
            className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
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
                maxLength={100}
                placeholder="Search by name, email or student ID..."
                aria-label="Search students"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>

            {tab === 'all' && (
              <select
                aria-label="Account status filter"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
              >
                <option value="">All Statuses</option>
                {ACCOUNT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {words(s)}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Enrolment status filter"
              value={enrolmentStatus}
              onChange={(e) => {
                setEnrolmentStatus(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
            >
              <option value="">All Enrolment Status</option>
              {ENROLMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {stateLabel(s)}
                </option>
              ))}
            </select>

            <div className={cx('grid grid-cols-2 gap-2', tab === 'active' ? 'lg:col-span-2' : '')}>
              <input
                type="date"
                aria-label="Registered from date"
                value={registeredFrom}
                onChange={(e) => {
                  setRegisteredFrom(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
              />
              <input
                type="date"
                aria-label="Registered to date"
                value={registeredTo}
                onChange={(e) => {
                  setRegisteredTo(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </form>

          <div aria-busy={students.isPlaceholderData} className={students.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
            {students.isError ? (
              <ErrorState message={students.error.message} onRetry={() => void students.refetch()} />
            ) : !students.data ? (
              <LoadingState label="Loading students" />
            ) : students.data.items.length === 0 ? (
              <EmptyState title="No students found">
                {hasDirectoryFilters
                  ? 'Try adjusting your search or filter criteria.'
                  : 'No student accounts have registered yet.'}
              </EmptyState>
            ) : (
              <>
                <Table
                  head={['Student', 'Student ID', 'Email', 'Account Status', 'Enrolments', 'Completed', 'Registered', 'Actions']}
                  rows={students.data.items.map((s) => [
                    <div key="name" className="flex items-center gap-2.5">
                      <span
                        className={cx(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                          avatarTone(s.id),
                        )}
                        aria-hidden="true"
                      >
                        {initials(s.name, s.email)}
                      </span>
                      <Link href={`/admin/students/${s.id}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                        {s.name ?? 'Name not provided'}
                      </Link>
                    </div>,
                    <span key="code" className="font-mono text-xs text-slate-700">
                      {s.studentCode ?? '—'}
                    </span>,
                    <span key="email" className="break-all text-sm text-slate-700">
                      {s.email ?? '—'}
                    </span>,
                    <State key="acct" value={s.accountStatus} />,
                    <span key="enr" className="text-sm font-medium text-slate-800">
                      {s.enrolledCoursesCount} {s.enrolledCoursesCount === 1 ? 'course' : 'courses'}
                    </span>,
                    <span key="comp" className="text-sm text-slate-700">
                      {s.completedCoursesCount}
                    </span>,
                    <span key="reg" className="text-sm text-slate-700">
                      {day(s.registeredAt)}
                    </span>,
                    <Link
                      key="view"
                      href={`/admin/students/${s.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" /> View
                    </Link>,
                  ])}
                />
                {renderPager(students.data.total, students.data.page, students.data.totalPages, setPage)}
              </>
            )}
          </div>
        </Card>
      )}

      {/* Tab 3: Student Enrolments */}
      {tab === 'enrolments' && (
        <Card
          title="Student Course Enrolments"
          action={
            <Link href="/admin/enrolments" className="text-xs font-semibold text-violet-700 hover:underline">
              Open Full Enrolment Management →
            </Link>
          }
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={subSearchInput}
                onChange={(e) => {
                  setSubSearchInput(e.target.value);
                  setSubPage(1);
                }}
                placeholder="Search by student or course..."
                aria-label="Search student enrolments"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter enrolments by status"
              value={enrolmentStatus}
              onChange={(e) => {
                setEnrolmentStatus(e.target.value);
                setSubPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
            >
              <option value="">All Enrolment Statuses</option>
              {ENROLMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {stateLabel(s)}
                </option>
              ))}
            </select>
          </div>

          {enrolments.isError ? (
            <ErrorState message={enrolments.error.message} onRetry={() => void enrolments.refetch()} />
          ) : !enrolments.data ? (
            <LoadingState label="Loading student enrolments" />
          ) : enrolments.data.items.length === 0 ? (
            <EmptyState title="No student enrolments found">
              Students enrol and withdraw themselves under the existing self-enrolment rules.
            </EmptyState>
          ) : (
            <>
              <Table
                head={['Student', 'Course', 'Enrolment Date', 'Progress', 'Status', 'Actions']}
                rows={enrolments.data.items.map((e) => [
                  <Link key="st" href={`/admin/students/${e.studentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                    {e.studentName ?? 'Name not provided'}
                  </Link>,
                  <Link key="c" href={`/admin/courses/${e.courseId}`} className="text-sm text-slate-700 hover:text-(--accent) hover:underline">
                    {e.courseTitle}
                  </Link>,
                  day(e.enrolledAt),
                  <div key="p" className="min-w-28">
                    <Progress value={e.progressPercentage} label={`${e.studentName ?? 'Student'} progress`} />
                  </div>,
                  <State key="s" value={e.status} />,
                  <Link
                    key="v"
                    href={`/admin/students/${e.studentId}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> View Student
                  </Link>,
                ])}
              />
              {renderPager(
                enrolments.data.total,
                enrolments.data.page,
                Math.max(1, Math.ceil(enrolments.data.total / enrolments.data.limit)),
                setSubPage,
              )}
            </>
          )}
        </Card>
      )}

      {/* Tab 4: Academic Progress */}
      {tab === 'progress' && (
        <Card
          title="Student Academic Progress"
          action={
            <Link href="/admin/academic-reports/students" className="text-xs font-semibold text-violet-700 hover:underline">
              Open Full Academic Reports →
            </Link>
          }
        >
          <div className="mb-4 max-w-md">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={subSearchInput}
                onChange={(e) => {
                  setSubSearchInput(e.target.value);
                  setSubPage(1);
                }}
                placeholder="Search student progress..."
                aria-label="Search student progress"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          {progress.isError ? (
            <ErrorState message={progress.error.message} onRetry={() => void progress.refetch()} />
          ) : !progress.data ? (
            <LoadingState label="Loading academic progress" />
          ) : progress.data.items.length === 0 ? (
            <EmptyState title="No academic progress records found">
              Progress metrics appear once students enrol in published courses.
            </EmptyState>
          ) : (
            <>
              <Table
                head={['Student', 'Student ID', 'Course Progress', 'Assignments', 'Exam Average', 'Attendance', 'Report']}
                rows={progress.data.items.map((p) => [
                  <Link key="st" href={`/admin/students/${p.studentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                    {p.name}
                  </Link>,
                  <span key="code" className="font-mono text-xs text-slate-700">
                    {p.studentCode ?? '—'}
                  </span>,
                  <div key="prog" className="min-w-28">
                    <Progress value={p.courseProgress} label={`${p.name} progress`} />
                  </div>,
                  p.assignmentsSubmitted,
                  percent(p.examAverage),
                  p.attendancePercentage === null ? 'Unavailable' : `${p.attendancePercentage}%`,
                  <Link
                    key="rep"
                    href={`/admin/academic-reports/students/${p.studentId}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> Report
                  </Link>,
                ])}
              />
              {renderPager(
                progress.data.total,
                progress.data.page,
                Math.max(1, Math.ceil(progress.data.total / progress.data.pageSize)),
                setSubPage,
              )}
            </>
          )}
        </Card>
      )}

      {/* Tab 5: Pending Actions */}
      {tab === 'pending' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Pending Student Account Verifications">
            {pendingAccounts.isError ? (
              <ErrorState message={pendingAccounts.error.message} onRetry={() => void pendingAccounts.refetch()} />
            ) : !pendingAccounts.data ? (
              <LoadingState label="Checking pending student accounts" />
            ) : pendingAccounts.data.items.length === 0 ? (
              <EmptyState title="No pending student account verifications">
                All registered student accounts have completed verification.
              </EmptyState>
            ) : (
              <Table
                head={['Student', 'Email', 'Registered', 'Status', 'Action']}
                rows={pendingAccounts.data.items.map((s) => [
                  s.name ?? 'Name not provided',
                  s.email ?? '—',
                  day(s.registeredAt),
                  <State key="st" value={s.accountStatus} />,
                  <Link key="v" href={`/admin/students/${s.id}`} className="text-xs font-semibold text-violet-700 hover:underline">
                    View
                  </Link>,
                ])}
              />
            )}
          </Card>

          <Card title="Pending Enrolment Requests">
            {pendingRequests.isError ? (
              <ErrorState message={pendingRequests.error.message} onRetry={() => void pendingRequests.refetch()} />
            ) : !pendingRequests.data ? (
              <LoadingState label="Checking pending enrolment requests" />
            ) : pendingRequests.data.items.length === 0 ? (
              <EmptyState title="No pending enrolment requests">
                Student enrolment requests awaiting processing will appear here.
              </EmptyState>
            ) : (
              <Table
                head={['Student', 'Requested Course', 'Requested Date', 'Status']}
                rows={pendingRequests.data.items.map((r) => [
                  <Link key="st" href={`/admin/students/${r.studentId}`} className="font-semibold text-violet-700 hover:underline">
                    {r.studentName ?? 'Name not provided'}
                  </Link>,
                  r.requestedCourseTitle ?? 'Programme / Pathway Request',
                  day(r.createdAt),
                  <State key="s" value={r.status} />,
                ])}
              />
            )}
          </Card>
        </div>
      )}

      {/* Quick Action Cards (matching approved mockup) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/admin/enrolments"
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-violet-300 hover:shadow-sm"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Manage Enrolments</p>
              <p className="text-xs text-slate-500">View student course enrolments</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <button
          type="button"
          onClick={() => switchTab('progress')}
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-violet-300 hover:shadow-sm"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">View Academic Progress</p>
              <p className="text-xs text-slate-500">Track performance &amp; completion</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </button>

        <Link
          href="/admin/parents"
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-violet-300 hover:shadow-sm"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <HeartHandshake className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Link to Parents</p>
              <p className="text-xs text-slate-500">Manage parent-student links</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        <button
          type="button"
          onClick={() => switchTab('pending')}
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-violet-300 hover:shadow-sm"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Clock className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Pending Actions</p>
              <p className="text-xs text-slate-500">Review pending student tasks</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </button>
      </div>
    </div>
  );
}
