'use client';

import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  Radio,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
  Table,
  cx,
} from '@/components/ui';
import { api } from '@/lib/api';
import {
  API_BASE,
  type AdminFilters,
  type ClassDetailItem,
  type ClassItem,
  type ClassPage,
  type ClassSummary,
  dateTimeRange,
  durationOf,
  viewerZone,
} from '@/lib/classes';
import { useDebounced } from '@/lib/useDebounced';

type LiveViewTab = 'ongoing' | 'today' | 'review' | 'upcoming' | 'completed' | 'all';

const VIEW_TABS: Array<{ id: LiveViewTab; label: string }> = [
  { id: 'ongoing', label: 'Ongoing Now' },
  { id: 'today', label: "Today's Sessions" },
  { id: 'review', label: 'Needs Attention' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'all', label: 'All Sessions' },
];

function sessionStatusBadge(item: ClassItem): { label: string; cls: string } {
  if (item.status === 'CANCELLED') {
    return { label: 'Cancelled', cls: 'border-red-200 bg-red-50 text-red-800' };
  }
  if (item.status === 'COMPLETED') {
    return { label: 'Completed', cls: 'border-slate-200 bg-slate-100 text-slate-700' };
  }
  if (item.inProgress) {
    return { label: 'Live (Time-Window)', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' };
  }
  if (item.awaitingReview) {
    return { label: 'Awaiting Review', cls: 'border-amber-200 bg-amber-50 text-amber-900' };
  }
  return { label: 'Scheduled', cls: 'border-blue-200 bg-blue-50 text-blue-800' };
}

function formatUpdatedAt(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function AdminLiveClassesDashboard() {
  const zone = useMemo(() => encodeURIComponent(viewerZone()), []);
  const [view, setView] = useState<LiveViewTab>('ongoing');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [courseId, setCourseId] = useState('');
  const [tutorId, setTutorId] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const summary = useApi<ClassSummary>(`${API_BASE.admin}/summary?timezone=${zone}`, {
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const filtersQuery = useApi<AdminFilters>(`${API_BASE.admin}/filters`, {
    staleTime: 60_000,
  });

  const listPath = useMemo(() => {
    const backendTab = view === 'ongoing' ? 'today' : view;
    const p = new URLSearchParams({
      page: String(page),
      limit: '20',
      timezone: decodeURIComponent(zone),
      tab: backendTab,
    });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    if (courseId) p.set('courseId', courseId);
    if (tutorId) p.set('tutorId', tutorId);
    return `${API_BASE.admin}?${p.toString()}`;
  }, [view, page, zone, debouncedSearch, courseId, tutorId]);

  const list = useApi<ClassPage>(listPath, {
    refetchInterval: 30_000,
    keepPrevious: true,
  });

  const detail = useApi<ClassDetailItem>(
    selectedId ? `${API_BASE.admin}/${selectedId}` : null,
    { staleTime: 15_000 },
  );

  const visibleItems = useMemo(() => {
    const raw = list.data?.items ?? [];
    if (view === 'ongoing') return raw.filter((c) => c.inProgress);
    return raw;
  }, [list.data?.items, view]);

  const liveCount = useMemo(
    () => (list.data?.items ?? []).filter((c) => c.inProgress).length,
    [list.data?.items],
  );

  const activeTutorsCount = useMemo(() => {
    const ids = new Set((list.data?.items ?? []).filter((c) => c.inProgress).map((c) => c.tutor.id));
    return ids.size;
  }, [list.data?.items]);

  const lastUpdated = Math.max(summary.dataUpdatedAt || 0, list.dataUpdatedAt || 0);
  const refreshing = summary.isFetching || list.isFetching;
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.limit)) : 1;
  const hasFilters = Boolean(search.trim() || courseId || tutorId);

  function handleRefresh() {
    void Promise.all([summary.refetch(), list.refetch(), ...(selectedId ? [detail.refetch()] : [])]);
  }

  function clearFilters() {
    setSearch('');
    setCourseId('');
    setTutorId('');
    setPage(1);
  }

  async function handleCancelSession(id: string) {
    if (cancelling) return;
    setCancelling(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await api(`${API_BASE.admin}/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() || 'Cancelled by administrator from Live Classes' }),
      });
      setActionMessage('Session cancelled and recorded in the session audit trail.');
      setConfirmCancel(false);
      setCancelReason('');
      await Promise.all([summary.refetch(), list.refetch(), detail.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel session');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Live Classes Management</h1>
          <p className="text-sm text-slate-600">
            Monitor active virtual classrooms, participation, and live teaching operations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lastUpdated > 0 && (
            <span className="text-xs text-slate-500">Last updated: {formatUpdatedAt(lastUpdated)}</span>
          )}
          <Button variant="outline" busy={refreshing} onClick={handleRefresh}>
            <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
          <Link href="/admin/classes" className={buttonClass('outline')}>
            Manage Scheduled Classes
          </Link>
        </div>
      </div>

      {/* Monitoring Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
        <span className="inline-flex items-center gap-2 font-medium">
          <span className="inline-block size-2 rounded-full bg-emerald-500" aria-hidden />
          Periodic monitoring active (30s auto-refresh, pauses when hidden) · Built-in WebRTC room server not configured
        </span>
        <span>
          Scheduled classes are managed under{' '}
          <Link href="/admin/classes" className="font-semibold text-blue-700 hover:underline">
            Classes
          </Link>
          .
        </span>
      </div>

      {/* Summary Cards */}
      <section aria-label="Live classes summary">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            icon={Radio}
            label="Live Sessions"
            value={list.data ? String(liveCount) : list.isError ? '—' : '…'}
            note="Active within scheduled time window"
          />
          <StatCard
            icon={UserCheck}
            label="Active Tutors"
            value={list.data ? String(activeTutorsCount) : list.isError ? '—' : '…'}
            note="Distinct tutors conducting live sessions"
          />
          <StatCard
            icon={CalendarClock}
            label="Scheduled Today"
            href="/admin/classes?tab=today"
            value={summary.data ? String(summary.data.today) : summary.isError ? '—' : '…'}
            note="Sessions scheduled for today"
          />
          <StatCard
            icon={AlertTriangle}
            label="Requires Attention"
            value={summary.data ? String(summary.data.review) : summary.isError ? '—' : '…'}
            note="Ended window awaiting completion mark"
          />
          <StatCard
            icon={CheckCircle2}
            label="Completed Sessions"
            href="/admin/classes?tab=completed"
            value={summary.data ? String(summary.data.completed) : summary.isError ? '—' : '…'}
            note="Total completed sessions"
          />
        </div>
      </section>

      {actionMessage && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {actionMessage}
        </div>
      )}
      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {actionError}
        </div>
      )}

      {/* Lazy-Loaded Session Details */}
      {selectedId && (
        <Card
          title="Session Details"
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSelectedId(null);
                setConfirmCancel(false);
                setCancelReason('');
              }}
            >
              <X className="size-4" aria-hidden />
              Close
            </Button>
          }
        >
          {detail.isLoading ? (
            <LoadingState label="Loading session details..." />
          ) : detail.error ? (
            <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
          ) : detail.data ? (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500">Session</div>
                  <div className="font-semibold text-slate-900">{detail.data.title}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Course</div>
                  <div className="font-semibold text-slate-900">{detail.data.courseTitle ?? 'General Session'}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Tutor</div>
                  <div className="font-semibold text-slate-900">{detail.data.tutor.name}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Student / Participant</div>
                  <div className="font-semibold text-slate-900">{detail.data.student.name}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Time Window</div>
                  <div className="font-medium text-slate-800">
                    {dateTimeRange(detail.data.startAt, detail.data.endAt)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Duration</div>
                  <div className="font-medium text-slate-800">{durationOf(detail.data)} min</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Meeting Link</div>
                  <div className="font-medium text-slate-800">
                    {detail.data.hasMeetingLink ? 'Configured (private)' : 'Not configured'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Status</div>
                  <div>
                    <span
                      className={cx(
                        'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                        sessionStatusBadge(detail.data).cls,
                      )}
                    >
                      {sessionStatusBadge(detail.data).label}
                    </span>
                  </div>
                </div>
              </div>

              {detail.data.history.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Session Event History
                  </h3>
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-xs">
                    {detail.data.history.map((ev, idx) => (
                      <li key={`${ev.at}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          <strong className="text-slate-900">{ev.type}</strong> · {ev.by}
                          {ev.reason ? ` — ${ev.reason}` : ''}
                        </span>
                        <span className="text-slate-500">{new Date(ev.at).toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {detail.data.canCancel && (
                <div className="border-t border-slate-200 pt-3">
                  {!confirmCancel ? (
                    <Button variant="outline" onClick={() => setConfirmCancel(true)}>
                      Cancel Scheduled Session
                    </Button>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-3 sm:flex-row sm:items-end">
                      <Labelled label="Cancellation reason (audited)" className="flex-1">
                        <input
                          type="text"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for administrative cancellation..."
                          className={control}
                        />
                      </Labelled>
                      <div className="flex gap-2">
                        <Button
                          busy={cancelling}
                          onClick={() => void handleCancelSession(detail.data!.id)}
                        >
                          Confirm Cancel
                        </Button>
                        <Button
                          variant="outline"
                          disabled={cancelling}
                          onClick={() => {
                            setConfirmCancel(false);
                            setCancelReason('');
                          }}
                        >
                          Keep Session
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </Card>
      )}

      {/* Sessions List */}
      <Card title="Classroom Sessions">
        <div className="mb-4 flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Filter sessions by status">
          {VIEW_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              onClick={() => {
                setView(t.id);
                setPage(1);
              }}
              className={cx(
                'min-h-10 rounded-lg px-3 py-1.5 text-sm font-semibold transition',
                view === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form
          role="search"
          aria-label="Filter live classes"
          onSubmit={(e) => e.preventDefault()}
          className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Labelled label="Search session">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Title, course, tutor..."
                className={cx(control, 'pl-9')}
              />
            </div>
          </Labelled>

          <Labelled label="Course">
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                setPage(1);
              }}
              className={control}
            >
              <option value="">All courses</option>
              {(filtersQuery.data?.courses ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </Labelled>

          <Labelled label="Tutor">
            <select
              value={tutorId}
              onChange={(e) => {
                setTutorId(e.target.value);
                setPage(1);
              }}
              className={control}
            >
              <option value="">All tutors</option>
              {(filtersQuery.data?.tutors ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Labelled>

          <div className="flex items-end">
            {hasFilters && (
              <Button variant="outline" onClick={clearFilters}>
                Clear Filters
              </Button>
            )}
          </div>
        </form>

        {list.isError ? (
          <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
        ) : list.isLoading ? (
          <LoadingState label="Loading live classes..." />
        ) : visibleItems.length === 0 ? (
          <EmptyState title="No Live Classes Currently">
            <div className="space-y-3">
              <p>
                There are no active virtual classroom sessions at the moment. Scheduled classes can be viewed and managed under Classes.
              </p>
              <div>
                <Link href="/admin/classes" className={buttonClass('outline')}>
                  Go to Classes
                </Link>
              </div>
            </div>
          </EmptyState>
        ) : (
          <div className="space-y-4">
            <Table
              head={['Session', 'Course', 'Tutor', 'Student', 'Schedule & Duration', 'Status', 'Action']}
              rows={visibleItems.map((c) => {
                const badge = sessionStatusBadge(c);
                return [
                  <span key="t" className="font-semibold text-slate-900">
                    {c.title}
                  </span>,
                  c.courseTitle ?? 'General',
                  c.tutor.name,
                  c.student.name,
                  <span key="d" className="text-xs text-slate-600">
                    {dateTimeRange(c.startAt, c.endAt)} ({durationOf(c)}m)
                  </span>,
                  <span
                    key="s"
                    className={cx('inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold', badge.cls)}
                  >
                    {badge.label}
                  </span>,
                  <Button
                    key="a"
                    variant="outline"
                    onClick={() => {
                      setSelectedId(c.id);
                      setConfirmCancel(false);
                      setCancelReason('');
                    }}
                  >
                    <Eye className="size-4" aria-hidden />
                    Inspect
                  </Button>,
                ];
              })}
            />

            {view !== 'ongoing' && totalPages > 1 && list.data && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span>
                  Page {list.data.page} of {totalPages} ({list.data.total} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
