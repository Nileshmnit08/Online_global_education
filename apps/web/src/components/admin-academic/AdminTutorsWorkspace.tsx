'use client';

import {
  BarChart3,
  BookOpen,
  ChevronRight,
  Clock,
  Download,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, Table, cx } from '@/components/ui';
import { words } from '@/lib/discovery';
import { ACCOUNT_STATUSES, day, OVERSIGHT, query, type Page, type TutorRow } from '@/lib/oversight';
import { useDebounced } from '@/lib/useDebounced';
import { State } from './shared';

type TutorTab = 'all' | 'pending' | 'approved' | 'rejected' | 'suspended';

interface TutorSummary {
  totalTutors: number;
  pendingVerification: number;
  approvedTutors: number;
  rejectedApplications: number;
  suspendedTutors: number;
}

const VERIFICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
];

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
  const source = name?.trim() || email?.split('@')[0] || 'TU';
  const parts = source.split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase().slice(0, 2) || 'TU';
}

function csvCell(value: string | number | null | undefined) {
  const raw = value === null || value === undefined ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

export function AdminTutorsWorkspace() {
  const [tab, setTab] = useState<TutorTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounced(searchInput.trim(), 300);
  const [accountStatus, setAccountStatus] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const summary = useApi<TutorSummary>('/admin/tutors/summary', { staleTime: 30_000 });

  const effectiveAccountStatus = useMemo(() => {
    if (tab === 'suspended') return 'SUSPENDED';
    return accountStatus;
  }, [tab, accountStatus]);

  const effectiveVerificationStatus = useMemo(() => {
    if (tab === 'pending') return 'SUBMITTED';
    if (tab === 'approved') return 'APPROVED';
    if (tab === 'rejected') return 'REJECTED';
    return verificationStatus;
  }, [tab, verificationStatus]);

  const tutorsUrl = useMemo(
    () =>
      query(`${OVERSIGHT}/tutors`, {
        search: debouncedSearch,
        accountStatus: effectiveAccountStatus,
        verificationStatus: effectiveVerificationStatus,
        fromDate,
        toDate,
        page,
        limit,
      }),
    [debouncedSearch, effectiveAccountStatus, effectiveVerificationStatus, fromDate, toDate, page, limit],
  );

  const tutors = useApi<Page<TutorRow>>(tutorsUrl, { keepPrevious: true });

  const switchTab = (next: TutorTab) => {
    setTab(next);
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput('');
    setAccountStatus('');
    setVerificationStatus('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const hasFilters = Boolean(
    searchInput ||
      (tab === 'all' && (accountStatus || verificationStatus)) ||
      fromDate ||
      toDate,
  );

  const handleExportCsv = () => {
    const rows = tutors.data?.items ?? [];
    if (!rows.length) return;
    const header = ['Tutor Name', 'Email', 'Account Status', 'Verification Status', 'Assigned Courses', 'Assigned Students', 'Registered Date'];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((t) =>
        [
          t.name ?? 'Name not provided',
          t.email ?? '—',
          t.accountStatus,
          t.verificationStatus ?? 'No profile',
          t.courses,
          t.students,
          day(t.registeredAt),
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tutors-export-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const kpis = [
    {
      key: 'total',
      label: 'Total Tutors',
      value: summary.data?.totalTutors ?? 0,
      hint: 'All tutor accounts',
      icon: Users,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      targetTab: 'all' as TutorTab,
    },
    {
      key: 'pending',
      label: 'Pending Verification',
      value: summary.data?.pendingVerification ?? 0,
      hint: (summary.data?.pendingVerification ?? 0) > 0 ? 'Awaiting review' : 'No applications',
      icon: Clock,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      targetTab: 'pending' as TutorTab,
    },
    {
      key: 'approved',
      label: 'Approved Tutors',
      value: summary.data?.approvedTutors ?? 0,
      hint:
        summary.data && summary.data.totalTutors > 0
          ? `${Math.round((summary.data.approvedTutors / summary.data.totalTutors) * 100)}% of total`
          : 'Verified profiles',
      icon: ShieldCheck,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      targetTab: 'approved' as TutorTab,
    },
    {
      key: 'rejected',
      label: 'Rejected Applications',
      value: summary.data?.rejectedApplications ?? 0,
      hint:
        summary.data && summary.data.totalTutors > 0
          ? `${Math.round((summary.data.rejectedApplications / summary.data.totalTutors) * 100)}% of total`
          : 'Rejected applications',
      icon: XCircle,
      tint: 'bg-rose-50 border-rose-200/70',
      iconTone: 'bg-rose-100 text-rose-700',
      targetTab: 'rejected' as TutorTab,
    },
    {
      key: 'suspended',
      label: 'Suspended Tutors',
      value: summary.data?.suspendedTutors ?? 0,
      hint: (summary.data?.suspendedTutors ?? 0) > 0 ? 'Access restricted' : 'No suspended tutors',
      icon: ShieldAlert,
      tint: 'bg-sky-50 border-sky-200/70',
      iconTone: 'bg-sky-100 text-sky-700',
      targetTab: 'suspended' as TutorTab,
    },
  ];

  const tabs: Array<{ id: TutorTab; label: string; icon: typeof Users; badge?: number }> = [
    { id: 'all', label: 'All Tutors', icon: Users },
    { id: 'pending', label: 'Pending Verification', icon: Clock, badge: summary.data?.pendingVerification ?? 0 },
    { id: 'approved', label: 'Approved Tutors', icon: UserCheck },
    { id: 'rejected', label: 'Rejected Applications', icon: XCircle, badge: summary.data?.rejectedApplications ?? 0 },
    { id: 'suspended', label: 'Suspended Tutors', icon: ShieldAlert },
  ];

  const loadedItems = tutors.data?.items ?? [];
  const totalAssignedCourses = loadedItems.reduce((sum, t) => sum + t.courses, 0);
  const totalAssignedStudents = loadedItems.reduce((sum, t) => sum + t.students, 0);
  const avgCourses =
    loadedItems.length > 0 ? (totalAssignedCourses / loadedItems.length).toFixed(1) : '0.0';

  const total = tutors.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Tutor Management</h1>
            <p className="text-sm text-slate-600">
              Manage tutor accounts, verification, course assignments and status.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Verification &amp; account status separated
          </span>
          <Button variant="outline" disabled={!loadedItems.length} onClick={handleExportCsv}>
            <Download className="h-4 w-4" /> Export
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void summary.refetch();
              void tutors.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* 5 Navigation Tabs */}
      <nav aria-label="Tutor management sections" className="flex flex-wrap gap-1 border-b border-slate-200">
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
                    item.badge > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600',
                  )}
                >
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

      {/* Main Grid: Tutor Directory + Right Sidebar (Quick Actions & Tutor Insights) */}
      <div className="grid gap-5 xl:grid-cols-4">
        <div className="xl:col-span-3">
          <Card
            title={
              tab === 'all'
                ? 'Tutor Directory'
                : tab === 'pending'
                  ? 'Pending Verification Applications'
                  : tab === 'approved'
                    ? 'Approved Tutors'
                    : tab === 'rejected'
                      ? 'Rejected Applications'
                      : 'Suspended Tutors'
            }
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear Filters
                </Button>
              ) : undefined
            }
          >
            {tab === 'suspended' && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                Suspended tutor accounts are signed out and blocked from restricted teaching resources. Reinstatement requires Super Admin authorization on the tutor profile.
              </div>
            )}

            <form
              role="search"
              aria-label="Filter tutors"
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
                  placeholder="Search by name or email..."
                  aria-label="Search tutors"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>

              {tab === 'all' && (
                <>
                  <select
                    aria-label="Account status filter"
                    value={accountStatus}
                    onChange={(e) => {
                      setAccountStatus(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                  >
                    <option value="">All Account Status</option>
                    {ACCOUNT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {words(s)}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Verification status filter"
                    value={verificationStatus}
                    onChange={(e) => {
                      setVerificationStatus(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                  >
                    <option value="">All Verification Status</option>
                    {VERIFICATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {words(s)}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <div className={cx('grid grid-cols-2 gap-2', tab !== 'all' ? 'lg:col-span-3' : '')}>
                <input
                  type="date"
                  aria-label="Registered from date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                />
                <input
                  type="date"
                  aria-label="Registered to date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </form>

            <div aria-busy={tutors.isPlaceholderData} className={tutors.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
              {tutors.isError ? (
                <ErrorState message={tutors.error.message} onRetry={() => void tutors.refetch()} />
              ) : !tutors.data ? (
                <LoadingState label="Loading tutors" />
              ) : tutors.data.items.length === 0 ? (
                <EmptyState title="No tutors found">
                  {hasFilters
                    ? 'Try adjusting your search or filter criteria.'
                    : 'No tutor records match this view.'}
                </EmptyState>
              ) : (
                <>
                  <Table
                    head={['Tutor', 'Email', 'Account Status', 'Verification', 'Courses', 'Students', 'Registered', 'Actions']}
                    rows={tutors.data.items.map((t) => [
                      <div key="name" className="flex items-center gap-2.5">
                        <span
                          className={cx(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                            avatarTone(t.id),
                          )}
                          aria-hidden="true"
                        >
                          {initials(t.name, t.email)}
                        </span>
                        <Link href={`/admin/tutors/${t.id}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                          {t.name ?? 'Name not provided'}
                        </Link>
                      </div>,
                      <span key="email" className="break-all text-sm text-slate-700">
                        {t.email ?? '—'}
                      </span>,
                      <State key="acct" value={t.accountStatus} />,
                      t.verificationStatus ? <State key="ver" value={t.verificationStatus} /> : 'No profile',
                      <span key="courses" className="font-medium text-slate-800">
                        {t.courses}
                      </span>,
                      <span key="students" className="font-medium text-slate-800">
                        {t.students}
                      </span>,
                      <span key="reg" className="text-sm text-slate-700">
                        {day(t.registeredAt)}
                      </span>,
                      <Link
                        key="view"
                        href={`/admin/tutors/${t.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>,
                    ])}
                  />

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
                    <p aria-live="polite">
                      Showing {start} – {end} of {total} tutors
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
                </>
              )}
            </div>
          </Card>
        </div>

        {/* Right Sidebar: Quick Actions + Tutor Insights */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-violet-200/70 bg-violet-50/50 p-4">
            <h2 className="text-sm font-semibold text-slate-900">Quick Actions</h2>
            <div className="mt-3 space-y-2">
              <Link
                href="/admin/courses"
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 transition hover:border-violet-300"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className="h-4 w-4 text-violet-600" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Assign Courses</p>
                    <p className="text-[11px] text-slate-500">Manage course-tutor assignments</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>

              <button
                type="button"
                onClick={() => switchTab('pending')}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300"
              >
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-violet-600" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Manage Verifications</p>
                    <p className="text-[11px] text-slate-500">Review tutor applications</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>

              <Link
                href="/admin/academic-reports/tutors"
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 transition hover:border-violet-300"
              >
                <div className="flex items-center gap-2.5">
                  <BarChart3 className="h-4 w-4 text-violet-600" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">View Reports</p>
                    <p className="text-[11px] text-slate-500">Tutor activity &amp; workload reports</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </Link>
            </div>
          </div>

          <Card title="Tutor Insights">
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <dt className="text-xs text-slate-600">Avg. Courses per Tutor</dt>
                <dd className="font-bold text-slate-900">{avgCourses}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <dt className="text-xs text-slate-600">Total Assigned Courses (page)</dt>
                <dd className="font-bold text-slate-900">{totalAssignedCourses}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-slate-600">Total Students (page)</dt>
                <dd className="font-bold text-slate-900">{totalAssignedStudents}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] text-slate-500">
              Calculated from currently loaded directory records (`courses / tutors`). Open individual tutor profiles for full verification and performance metrics.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
