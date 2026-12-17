'use client';

import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
  Table,
  cx,
} from '@/components/ui';
import { hasAdminPermission } from '@/lib/admin-rbac';
import { api, apiFile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useDebounced } from '@/lib/useDebounced';

type AttendanceTab = 'register' | 'reports';
type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';

interface AttendanceSummary {
  totalScheduledSessions: number;
  conductedSessions: number;
  recordsSubmitted: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  pendingSubmission: number;
  attendanceRate: number | null;
}

interface AttendanceRecordRow {
  id: string;
  liveClassId: string;
  studentId: string;
  studentCode: string | null;
  studentName: string;
  courseTitle: string;
  classTitle: string;
  tutorName: string;
  sessionStartAt: string;
  sessionStatus: string;
  status: AttendanceStatus;
  recordedByName: string;
  recordedAt: string;
  version: number;
  correctionCount: number;
}

interface AttendanceRecordDetail extends AttendanceRecordRow {
  originalStatus: AttendanceStatus;
  notes: string | null;
  corrections: Array<{
    id: string;
    previousStatus: AttendanceStatus;
    newStatus: AttendanceStatus;
    reason: string;
    modifiedByName: string;
    modifiedAt: string;
  }>;
}

interface ReportGroupRow {
  id: string;
  label: string;
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  rate: number | null;
}

interface AttendanceReports {
  students: ReportGroupRow[];
  tutors: ReportGroupRow[];
  courses: ReportGroupRow[];
}

const STATUS_BADGE: Record<AttendanceStatus, string> = {
  PRESENT: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  ABSENT: 'border-red-200 bg-red-50 text-red-800',
  LATE: 'border-amber-200 bg-amber-50 text-amber-900',
  EXCUSED: 'border-blue-200 bg-blue-50 text-blue-800',
};

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EXCUSED: 'Excused',
};

export function AdminAttendanceConsole() {
  const { user } = useSession();
  const canManage = hasAdminPermission(user?.roles ?? [], 'attendance.manage');

  const [tab, setTab] = useState<AttendanceTab>('register');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('EXCUSED');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const summaryPath = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    const qs = p.toString();
    return qs ? `/admin/attendance/summary?${qs}` : '/admin/attendance/summary';
  }, [from, to]);

  const recordsPath = useMemo(() => {
    if (tab !== 'register') return null;
    const p = new URLSearchParams({ page: String(page), limit: '20' });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    if (statusFilter) p.set('status', statusFilter);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return `/admin/attendance/records?${p.toString()}`;
  }, [tab, page, debouncedSearch, statusFilter, from, to]);

  const reportsPath = useMemo(() => {
    if (tab !== 'reports') return null;
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    const qs = p.toString();
    return qs ? `/admin/attendance/reports?${qs}` : '/admin/attendance/reports';
  }, [tab, from, to]);

  const summary = useApi<AttendanceSummary>(summaryPath, { staleTime: 30_000 });
  const records = useApi<{ items: AttendanceRecordRow[]; total: number; page: number; limit: number }>(
    recordsPath,
    { keepPrevious: true },
  );
  const detail = useApi<AttendanceRecordDetail>(
    selectedId ? `/admin/attendance/records/${selectedId}` : null,
  );
  const reports = useApi<AttendanceReports>(reportsPath, { staleTime: 30_000 });

  const totalPages = records.data ? Math.max(1, Math.ceil(records.data.total / records.data.limit)) : 1;
  const lastUpdated = Math.max(summary.dataUpdatedAt || 0, records.dataUpdatedAt || 0);
  const refreshing = summary.isFetching || records.isFetching || reports.isFetching;

  function refreshAll() {
    void Promise.all([
      summary.refetch(),
      ...(recordsPath ? [records.refetch()] : []),
      ...(reportsPath ? [reports.refetch()] : []),
      ...(selectedId ? [detail.refetch()] : []),
    ]);
  }

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    setActionError(null);
    let url: string | null = null;
    try {
      const p = new URLSearchParams();
      if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
      if (statusFilter) p.set('status', statusFilter);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const qs = p.toString();
      const blob = await apiFile(qs ? `/admin/attendance/export?${qs}` : '/admin/attendance/export');
      url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'attendance-report.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      if (url) URL.revokeObjectURL(url);
      setExporting(false);
    }
  }

  async function handleCorrect(e: FormEvent) {
    e.preventDefault();
    if (!detail.data || saving) return;
    setSaving(true);
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/admin/attendance/records/${detail.data.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          newStatus,
          reason: reason.trim(),
          version: detail.data.version,
        }),
      });
      setReason('');
      setFeedback('Attendance record corrected and recorded in the audit trail.');
      await Promise.all([summary.refetch(), records.refetch(), detail.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Correction failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Attendance Management</h1>
          <p className="text-sm text-slate-600">
            Monitor class attendance, student participation, and auditable attendance corrections.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lastUpdated > 0 && (
            <span className="text-xs text-slate-500">
              Last updated: {new Date(lastUpdated).toLocaleTimeString()}
            </span>
          )}
          <Button variant="outline" busy={refreshing} onClick={refreshAll}>
            <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
          <Button variant="outline" busy={exporting} onClick={() => void handleExport()}>
            <Download className="size-4" aria-hidden />
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={CalendarCheck2}
          label="Scheduled Sessions"
          value={summary.data ? summary.data.totalScheduledSessions.toLocaleString() : summary.isError ? '—' : '…'}
          note={summary.data ? `${summary.data.conductedSessions.toLocaleString()} conducted` : undefined}
        />
        <StatCard
          icon={CheckCircle2}
          label="Records Submitted"
          value={summary.data ? summary.data.recordsSubmitted.toLocaleString() : summary.isError ? '—' : '…'}
          note={summary.data ? `${summary.data.pendingSubmission.toLocaleString()} session(s) pending` : undefined}
        />
        <StatCard
          icon={UserCheck}
          label="Present / Late"
          value={
            summary.data
              ? `${summary.data.presentCount.toLocaleString()} / ${summary.data.lateCount.toLocaleString()}`
              : summary.isError
                ? '—'
                : '…'
          }
          note={summary.data ? `${summary.data.excusedCount.toLocaleString()} excused` : undefined}
        />
        <StatCard
          icon={UserX}
          label="Attendance Rate"
          value={
            summary.data
              ? summary.data.attendanceRate !== null
                ? `${summary.data.attendanceRate}%`
                : '—'
              : summary.isError
                ? '—'
                : '…'
          }
          note={summary.data ? `${summary.data.absentCount.toLocaleString()} absent` : undefined}
        />
      </div>

      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {actionError}
        </div>
      )}

      {/* Detail & Correction Panel */}
      {selectedId && (
        <Card
          title="Attendance Record Details & Audit History"
          action={
            <Button variant="outline" onClick={() => setSelectedId(null)}>
              <X className="size-4" aria-hidden />
              Close
            </Button>
          }
        >
          {detail.isLoading ? (
            <LoadingState label="Loading record details..." />
          ) : detail.error ? (
            <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
          ) : detail.data ? (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500">Student</div>
                  <div className="font-semibold text-slate-900">{detail.data.studentName}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Class</div>
                  <div className="font-semibold text-slate-900">{detail.data.classTitle}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Original / Current Status</div>
                  <div className="font-semibold text-slate-900">
                    {STATUS_LABEL[detail.data.originalStatus]} → {STATUS_LABEL[detail.data.status]}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Recorded By</div>
                  <div className="font-medium text-slate-800">
                    {detail.data.recordedByName} ({new Date(detail.data.recordedAt).toLocaleString()})
                  </div>
                </div>
              </div>

              {canManage && (
                <form onSubmit={(e) => void handleCorrect(e)} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
                  <Labelled label="New status">
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
                      className={control}
                    >
                      {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </Labelled>
                  <Labelled label="Mandatory correction reason" className="sm:col-span-2">
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Explain why attendance is being corrected..."
                      className={control}
                    />
                  </Labelled>
                  <div className="flex items-end">
                    <Button type="submit" busy={saving}>
                      Save Correction
                    </Button>
                  </div>
                </form>
              )}

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Correction Audit Trail
                </h3>
                {detail.data.corrections.length === 0 ? (
                  <p className="text-xs text-slate-500">No corrections recorded for this entry.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-3 text-xs">
                    {detail.data.corrections.map((c) => (
                      <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                        <span>
                          <strong>{STATUS_LABEL[c.previousStatus]}</strong> →{' '}
                          <strong>{STATUS_LABEL[c.newStatus]}</strong> · {c.modifiedByName} — {c.reason}
                        </span>
                        <span className="text-slate-500">{new Date(c.modifiedAt).toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </Card>
      )}

      {/* Tabs */}
      <div role="tablist" aria-label="Attendance views" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'register'}
          onClick={() => setTab('register')}
          className={cx(
            'min-h-10 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
            tab === 'register' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100',
          )}
        >
          Attendance Register
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'reports'}
          onClick={() => setTab('reports')}
          className={cx(
            'min-h-10 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
            tab === 'reports' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100',
          )}
        >
          Student, Course &amp; Tutor Reports
        </button>
      </div>

      {/* Filters */}
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Labelled label="Search student or class">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Name, email, class..."
                className={cx(control, 'pl-9')}
              />
            </div>
          </Labelled>
          <Labelled label="Attendance status">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className={control}
            >
              <option value="">All statuses</option>
              {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </Labelled>
          <Labelled label="From date">
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className={control}
            />
          </Labelled>
          <Labelled label="To date">
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className={control}
            />
          </Labelled>
        </div>
      </Card>

      {tab === 'register' && (
        <Card title="Attendance Register">
          {records.isError ? (
            <ErrorState message={records.error.message} onRetry={() => void records.refetch()} />
          ) : records.isLoading ? (
            <LoadingState label="Loading attendance records..." />
          ) : !records.data?.items.length ? (
            <EmptyState title="No attendance records found" />
          ) : (
            <div className="space-y-4">
              <Table
                head={['Student', 'Course / Class', 'Tutor', 'Session Date', 'Status', 'Recorded By', 'Action']}
                rows={records.data.items.map((r) => [
                  <div key="st">
                    <div className="font-semibold text-slate-900">{r.studentName}</div>
                    {r.studentCode && <div className="text-xs text-slate-500">{r.studentCode}</div>}
                  </div>,
                  <div key="cl">
                    <div className="font-medium text-slate-900">{r.classTitle}</div>
                    <div className="text-xs text-slate-500">{r.courseTitle}</div>
                  </div>,
                  r.tutorName,
                  new Date(r.sessionStartAt).toLocaleDateString(),
                  <span
                    key="s"
                    className={cx('inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold', STATUS_BADGE[r.status])}
                  >
                    {STATUS_LABEL[r.status]}
                  </span>,
                  <span key="rb" className="text-xs text-slate-600">
                    {r.recordedByName}
                  </span>,
                  <Button
                    key="a"
                    variant="outline"
                    onClick={() => {
                      setSelectedId(r.id);
                      setNewStatus(r.status === 'PRESENT' ? 'LATE' : 'PRESENT');
                      setReason('');
                    }}
                  >
                    <Eye className="size-4" aria-hidden />
                    Inspect
                  </Button>,
                ])}
              />
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    Page {records.data.page} of {totalPages} ({records.data.total} total)
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </Button>
                    <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          {reports.isError ? (
            <ErrorState message={reports.error.message} onRetry={() => void reports.refetch()} />
          ) : reports.isLoading ? (
            <LoadingState label="Loading attendance reports..." />
          ) : !reports.data ? (
            <EmptyState title="No attendance report data" />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Student-Wise Attendance">
                {reports.data.students.length === 0 ? (
                  <EmptyState title="No student attendance records" />
                ) : (
                  <Table
                    head={['Student', 'Total', 'Present', 'Absent', 'Rate']}
                    rows={reports.data.students.map((s) => [
                      s.label,
                      s.total,
                      s.present,
                      s.absent,
                      s.rate !== null ? `${s.rate}%` : '—',
                    ])}
                  />
                )}
              </Card>
              <Card title="Course & Session Attendance">
                {reports.data.courses.length === 0 ? (
                  <EmptyState title="No course attendance records" />
                ) : (
                  <Table
                    head={['Course', 'Total', 'Present', 'Absent', 'Rate']}
                    rows={reports.data.courses.map((c) => [
                      c.label,
                      c.total,
                      c.present,
                      c.absent,
                      c.rate !== null ? `${c.rate}%` : '—',
                    ])}
                  />
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
