'use client';

import {
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  History,
  LayoutDashboard,
  Plus,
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

type AttendanceTab = 'overview' | 'take' | 'register' | 'corrections' | 'reports';
type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
type TakeStep = 1 | 2 | 3;

interface TodaySessionItem {
  id: string;
  title: string;
  tutorName: string;
  startAt: string;
  endAt: string;
  status: string;
  enrolledCount: number;
  markedCount: number;
  attendanceTaken: boolean;
  canTakeAttendance: boolean;
}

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
  todaySessions: number;
  attendanceTakenToday: number;
  pendingToday: number;
  todaySchedule: TodaySessionItem[];
}

interface SessionOption {
  id: string;
  title: string;
  tutorName: string;
  startAt: string;
  endAt: string;
  status: string;
  enrolledCount: number;
  markedCount: number;
  canTakeAttendance: boolean;
}

interface ClassRoster {
  id: string;
  title: string;
  status: string;
  startAt: string;
  endAt: string;
  tutorName: string;
  participants: Array<{
    studentId: string;
    studentCode: string | null;
    studentName: string;
    recordId: string | null;
    attendanceStatus: AttendanceStatus | 'PENDING';
    notes: string | null;
  }>;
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

interface CorrectionRow {
  id: string;
  recordId: string;
  studentName: string;
  classTitle: string;
  sessionStartAt: string;
  previousStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  reason: string;
  modifiedByName: string;
  modifiedAt: string;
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

const TABS: Array<{ id: AttendanceTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'take', label: 'Take Attendance', icon: ClipboardCheck },
  { id: 'register', label: 'Attendance Register', icon: CalendarCheck2 },
  { id: 'corrections', label: 'Corrections & History', icon: History },
  { id: 'reports', label: 'Reports', icon: UserCheck },
];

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

function fmtTimeRange(startIso: string, endIso: string): string {
  const s = new Date(startIso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const e = new Date(endIso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${s} – ${e}`;
}

export function AdminAttendanceConsole() {
  const { user } = useSession();
  const canManage = hasAdminPermission(user?.roles ?? [], 'attendance.manage');

  const [tab, setTab] = useState<AttendanceTab>('overview');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  // Take Attendance 3-step state
  const [takeStep, setTakeStep] = useState<TakeStep>(1);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [submittingAttendance, setSubmittingAttendance] = useState(false);

  // Record detail & correction state
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('EXCUSED');
  const [reason, setReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);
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
    if (tab !== 'overview' && tab !== 'register') return null;
    const p = new URLSearchParams({ page: String(tab === 'overview' ? 1 : page), limit: tab === 'overview' ? '5' : '20' });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    if (statusFilter) p.set('status', statusFilter);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return `/admin/attendance/records?${p.toString()}`;
  }, [tab, page, debouncedSearch, statusFilter, from, to]);

  const sessionsPath = useMemo(() => {
    if (tab !== 'take') return null;
    const p = new URLSearchParams({ page: '1', limit: '25' });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return `/admin/attendance/sessions?${p.toString()}`;
  }, [tab, debouncedSearch, from, to]);

  const summary = useApi<AttendanceSummary>(summaryPath, { staleTime: 30_000 });
  const records = useApi<{ items: AttendanceRecordRow[]; total: number; page: number; limit: number }>(
    recordsPath,
    { keepPrevious: true },
  );
  const sessions = useApi<{ items: SessionOption[]; total: number }>(sessionsPath, { staleTime: 15_000 });
  const roster = useApi<ClassRoster>(
    tab === 'take' && selectedSessionId ? `/admin/attendance/classes/${selectedSessionId}` : null,
  );
  const detail = useApi<AttendanceRecordDetail>(
    selectedRecordId ? `/admin/attendance/records/${selectedRecordId}` : null,
  );
  const corrections = useApi<{ items: CorrectionRow[]; total: number }>(
    tab === 'corrections' ? `/admin/attendance/corrections?page=${page}&limit=20` : null,
    { keepPrevious: true },
  );
  const reports = useApi<AttendanceReports>(
    tab === 'reports' ? `/admin/attendance/reports${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString()}` : ''}` : null,
    { staleTime: 30_000 },
  );

  const totalPages = records.data ? Math.max(1, Math.ceil(records.data.total / records.data.limit)) : 1;
  const lastUpdated = Math.max(summary.dataUpdatedAt || 0, records.dataUpdatedAt || 0);
  const refreshing = summary.isFetching || records.isFetching || sessions.isFetching || reports.isFetching;

  const rosterParticipants = roster.data?.participants ?? [];
  const markCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    let unmarked = 0;
    for (const p of rosterParticipants) {
      const effective = marks[p.studentId] ?? (p.attendanceStatus !== 'PENDING' ? p.attendanceStatus : undefined);
      if (effective === 'PRESENT') present += 1;
      else if (effective === 'ABSENT') absent += 1;
      else if (effective === 'LATE') late += 1;
      else if (effective === 'EXCUSED') excused += 1;
      else unmarked += 1;
    }
    return { present, absent, late, excused, unmarked, total: rosterParticipants.length };
  }, [rosterParticipants, marks]);

  function openTakeAttendanceForSession(sessionId?: string) {
    setTab('take');
    setFeedback(null);
    setActionError(null);
    setConfirmBulk(false);
    if (sessionId) {
      setSelectedSessionId(sessionId);
      setMarks({});
      setRemarks({});
      setTakeStep(2);
    } else {
      setSelectedSessionId(null);
      setTakeStep(1);
    }
  }

  function refreshAll() {
    void Promise.all([
      summary.refetch(),
      ...(recordsPath ? [records.refetch()] : []),
      ...(sessionsPath ? [sessions.refetch()] : []),
      ...(tab === 'corrections' ? [corrections.refetch()] : []),
      ...(tab === 'reports' ? [reports.refetch()] : []),
    ]);
  }

  function applyMarkAllPresent() {
    const next: Record<string, AttendanceStatus> = { ...marks };
    for (const p of rosterParticipants) {
      next[p.studentId] = 'PRESENT';
    }
    setMarks(next);
    setConfirmBulk(false);
  }

  async function submitAttendance() {
    if (!selectedSessionId || submittingAttendance || markCounts.unmarked > 0 || rosterParticipants.length === 0) return;
    setSubmittingAttendance(true);
    setActionError(null);
    setFeedback(null);
    try {
      const entries = rosterParticipants.map((p) => {
        const status = marks[p.studentId] ?? (p.attendanceStatus !== 'PENDING' ? p.attendanceStatus : 'PRESENT');
        return {
          studentId: p.studentId,
          status,
          ...(remarks[p.studentId]?.trim() ? { notes: remarks[p.studentId].trim() } : {}),
        };
      });
      const res = await api<{ saved: number }>(`/admin/attendance/classes/${selectedSessionId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ entries }),
      });
      setFeedback(`Attendance submitted for ${res.saved} student(s).`);
      setTab('overview');
      setTakeStep(1);
      setSelectedSessionId(null);
      await Promise.all([summary.refetch(), records.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to submit attendance');
    } finally {
      setSubmittingAttendance(false);
    }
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
    if (!detail.data || savingCorrection) return;
    setSavingCorrection(true);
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
      setSavingCorrection(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Attendance Management</h1>
          <p className="text-sm text-slate-600">
            Take attendance, view records, and manage attendance corrections.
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
          {canManage && (
            <Button onClick={() => openTakeAttendanceForSession()}>
              <Plus className="size-4" aria-hidden />
              Take Attendance
            </Button>
          )}
        </div>
      </div>

      {/* 5 Main Navigation Tabs */}
      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist" aria-label="Attendance management tabs">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setPage(1);
              }}
              className={cx(
                'inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t.label}
            </button>
          );
        })}
      </nav>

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

      {/* Record Detail & Correction Panel */}
      {selectedRecordId && (
        <Card
          title="Attendance Record Details & Audit History"
          action={
            <Button variant="outline" onClick={() => setSelectedRecordId(null)}>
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
                  <div className="text-xs text-slate-500">Session</div>
                  <div className="font-semibold text-slate-900">{detail.data.classTitle}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Original → Current</div>
                  <div className="font-semibold text-slate-900">
                    {STATUS_LABEL[detail.data.originalStatus]} → {STATUS_LABEL[detail.data.status]}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Recorded By</div>
                  <div className="font-medium text-slate-800">{detail.data.recordedByName}</div>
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
                    <Button type="submit" busy={savingCorrection}>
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

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {summary.isError && (
            <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
          )}

          {/* 5 KPI Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              icon={CalendarCheck2}
              label="Today's Sessions"
              value={summary.data ? summary.data.todaySessions.toLocaleString() : summary.isError ? '—' : '…'}
              note="Sessions scheduled today"
            />
            <StatCard
              icon={CheckCircle2}
              label="Attendance Taken"
              value={summary.data ? summary.data.attendanceTakenToday.toLocaleString() : summary.isError ? '—' : '…'}
              note={
                summary.data && summary.data.todaySessions > 0
                  ? `${Math.round((summary.data.attendanceTakenToday / summary.data.todaySessions) * 100)}% of today's sessions`
                  : `${summary.data?.recordsSubmitted ?? 0} total records`
              }
            />
            <StatCard
              icon={Clock}
              label="Pending Attendance"
              value={summary.data ? summary.data.pendingSubmission.toLocaleString() : summary.isError ? '—' : '…'}
              note="Conducted sessions awaiting records"
            />
            <StatCard
              icon={UserCheck}
              label="Students Present"
              value={summary.data ? summary.data.presentCount.toLocaleString() : summary.isError ? '—' : '…'}
              note={summary.data?.attendanceRate !== null && summary.data?.attendanceRate !== undefined ? `${summary.data.attendanceRate}% attendance rate` : undefined}
            />
            <StatCard
              icon={UserX}
              label="Students Absent"
              value={summary.data ? summary.data.absentCount.toLocaleString() : summary.isError ? '—' : '…'}
              note={summary.data ? `${summary.data.lateCount} late · ${summary.data.excusedCount} excused` : undefined}
            />
          </div>

          {/* Two-Column Middle Section */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card
              title="Today's Scheduled Sessions"
              action={
                <button
                  type="button"
                  onClick={() => setTab('register')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  View All
                </button>
              }
            >
              {summary.isLoading ? (
                <LoadingState label="Loading today's sessions..." />
              ) : !summary.data?.todaySchedule.length ? (
                <EmptyState title="No sessions scheduled for today" />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {summary.data.todaySchedule.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <div className="font-semibold text-slate-900">{s.title}</div>
                        <div className="text-xs text-slate-500">
                          {fmtTimeRange(s.startAt, s.endAt)} · {s.tutorName}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-600">
                          {s.markedCount} / {s.enrolledCount}
                        </span>
                        {s.attendanceTaken ? (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            Attendance Taken
                          </span>
                        ) : s.canTakeAttendance && canManage ? (
                          <Button variant="outline" onClick={() => openTakeAttendanceForSession(s.id)}>
                            Take Attendance
                          </Button>
                        ) : (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                            Pending
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Take Attendance 3-Step Action Panel */}
            <Card title="Take Attendance">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 p-4 text-white">
                  <div>
                    <div className="text-base font-bold">Mark Session Attendance</div>
                    <p className="text-xs text-indigo-100">
                      Select an eligible session and record student attendance.
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openTakeAttendanceForSession()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                    >
                      <Plus className="size-4" aria-hidden />
                      Take Attendance
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="font-bold text-indigo-700">1. Select Session</div>
                    <p className="mt-0.5 text-slate-600">Choose an active or conducted class.</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="font-bold text-indigo-700">2. Mark Attendance</div>
                    <p className="mt-0.5 text-slate-600">Present, Absent, Late, or Excused.</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="font-bold text-indigo-700">3. Review &amp; Submit</div>
                    <p className="mt-0.5 text-slate-600">Confirm counts and save to register.</p>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: TAKE ATTENDANCE WORKFLOW */}
      {tab === 'take' && (
        <div className="space-y-4">
          {/* Stepper */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold">
            <span className={takeStep === 1 ? 'text-blue-700' : 'text-slate-500'}>1. Select Session</span>
            <ChevronRight className="size-4 text-slate-400" aria-hidden />
            <span className={takeStep === 2 ? 'text-blue-700' : 'text-slate-500'}>2. Mark Attendance</span>
            <ChevronRight className="size-4 text-slate-400" aria-hidden />
            <span className={takeStep === 3 ? 'text-blue-700' : 'text-slate-500'}>3. Review &amp; Submit</span>
          </div>

          {takeStep === 1 && (
            <Card title="Step 1: Select Eligible Session">
              <div className="mb-4 max-w-sm">
                <Labelled label="Search session">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by session title..."
                    className={control}
                  />
                </Labelled>
              </div>
              {sessions.isError ? (
                <ErrorState message={sessions.error.message} onRetry={() => void sessions.refetch()} />
              ) : sessions.isLoading ? (
                <LoadingState label="Loading eligible sessions..." />
              ) : !sessions.data?.items.length ? (
                <EmptyState title="No scheduled sessions available" />
              ) : (
                <Table
                  head={['Session', 'Tutor', 'Date & Time', 'Enrolled', 'Marked', 'Action']}
                  rows={sessions.data.items.map((s) => [
                    s.title,
                    s.tutorName,
                    `${new Date(s.startAt).toLocaleDateString()} · ${fmtTimeRange(s.startAt, s.endAt)}`,
                    s.enrolledCount,
                    s.markedCount,
                    s.canTakeAttendance && canManage ? (
                      <Button key="sel" onClick={() => openTakeAttendanceForSession(s.id)}>
                        Select Session
                      </Button>
                    ) : (
                      <span key="dis" className="text-xs text-slate-500">
                        Not yet started
                      </span>
                    ),
                  ])}
                />
              )}
            </Card>
          )}

          {takeStep === 2 && (
            <Card
              title={roster.data ? `Step 2: Mark Attendance — ${roster.data.title}` : 'Step 2: Mark Attendance'}
              action={
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setTakeStep(1)}>
                    <ArrowLeft className="size-4" aria-hidden />
                    Change Session
                  </Button>
                  {rosterParticipants.length > 0 && !confirmBulk && (
                    <Button variant="outline" onClick={() => setConfirmBulk(true)}>
                      Mark All Present
                    </Button>
                  )}
                </div>
              }
            >
              {confirmBulk && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  <span>Mark all {rosterParticipants.length} enrolled students as Present? You can still edit individual students afterwards.</span>
                  <div className="flex gap-2">
                    <Button onClick={applyMarkAllPresent}>Confirm Mark All Present</Button>
                    <Button variant="outline" onClick={() => setConfirmBulk(false)}>Cancel</Button>
                  </div>
                </div>
              )}

              {roster.isError ? (
                <ErrorState message={roster.error.message} onRetry={() => void roster.refetch()} />
              ) : roster.isLoading ? (
                <LoadingState label="Loading enrolled students..." />
              ) : rosterParticipants.length === 0 ? (
                <EmptyState title="No enrolled students in this session" />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                    <span>Total: <strong>{markCounts.total}</strong></span>
                    <span className="text-emerald-700">Present: <strong>{markCounts.present}</strong></span>
                    <span className="text-red-700">Absent: <strong>{markCounts.absent}</strong></span>
                    <span className="text-amber-700">Late: <strong>{markCounts.late}</strong></span>
                    <span className="text-blue-700">Excused: <strong>{markCounts.excused}</strong></span>
                    <span className="text-slate-600">Unmarked: <strong>{markCounts.unmarked}</strong></span>
                  </div>

                  <Table
                    head={['Student', 'Student ID', 'Attendance Status', 'Remarks']}
                    rows={rosterParticipants.map((p) => {
                      const current = marks[p.studentId] ?? (p.attendanceStatus !== 'PENDING' ? p.attendanceStatus : undefined);
                      return [
                        p.studentName,
                        p.studentCode ?? '—',
                        <div key="btns" className="flex flex-wrap gap-1.5">
                          {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setMarks((prev) => ({ ...prev, [p.studentId]: st }))}
                              className={cx(
                                'rounded-md border px-2.5 py-1 text-xs font-semibold transition',
                                current === st
                                  ? STATUS_BADGE[st]
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                              )}
                            >
                              {STATUS_LABEL[st]}
                            </button>
                          ))}
                        </div>,
                        <input
                          key="rem"
                          type="text"
                          value={remarks[p.studentId] ?? p.notes ?? ''}
                          onChange={(e) => setRemarks((prev) => ({ ...prev, [p.studentId]: e.target.value }))}
                          placeholder="Optional note..."
                          className={control}
                        />,
                      ];
                    })}
                  />

                  <div className="flex justify-end gap-2">
                    <Button disabled={markCounts.unmarked > 0} onClick={() => setTakeStep(3)}>
                      Review &amp; Submit
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}

          {takeStep === 3 && (
            <Card title="Step 3: Review & Submit Attendance">
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="text-xs text-slate-500">Total</div>
                    <div className="text-xl font-bold">{markCounts.total}</div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                    <div className="text-xs text-emerald-700">Present</div>
                    <div className="text-xl font-bold text-emerald-900">{markCounts.present}</div>
                  </div>
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                    <div className="text-xs text-red-700">Absent</div>
                    <div className="text-xl font-bold text-red-900">{markCounts.absent}</div>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="text-xs text-amber-800">Late</div>
                    <div className="text-xl font-bold text-amber-950">{markCounts.late}</div>
                  </div>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                    <div className="text-xs text-blue-700">Excused</div>
                    <div className="text-xl font-bold text-blue-900">{markCounts.excused}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="text-xs text-slate-500">Unmarked</div>
                    <div className="text-xl font-bold">{markCounts.unmarked}</div>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setTakeStep(2)}>
                    Back to Edit
                  </Button>
                  <Button
                    busy={submittingAttendance}
                    disabled={markCounts.unmarked > 0}
                    onClick={() => void submitAttendance()}
                  >
                    Confirm &amp; Submit
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* SHARED REGISTER TABLE (Shown on Overview preview & Register tab) */}
      {(tab === 'overview' || tab === 'register') && (
        <Card
          title="Attendance Register"
          action={
            <Button variant="outline" busy={exporting} onClick={() => void handleExport()}>
              <Download className="size-4" aria-hidden />
              Export CSV
            </Button>
          }
        >
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                      setSelectedRecordId(r.id);
                      setNewStatus(r.status === 'PRESENT' ? 'LATE' : 'PRESENT');
                      setReason('');
                    }}
                  >
                    <Eye className="size-4" aria-hidden />
                    View
                  </Button>,
                ])}
              />
              {tab === 'register' && totalPages > 1 && (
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

      {/* TAB 4: CORRECTIONS & HISTORY */}
      {tab === 'corrections' && (
        <Card title="Corrections & Audit History">
          {corrections.isError ? (
            <ErrorState message={corrections.error.message} onRetry={() => void corrections.refetch()} />
          ) : corrections.isLoading ? (
            <LoadingState label="Loading correction history..." />
          ) : !corrections.data?.items.length ? (
            <EmptyState title="No attendance corrections recorded yet" />
          ) : (
            <Table
              head={['Student', 'Session', 'Original', 'Updated', 'Reason', 'Updated By', 'Timestamp']}
              rows={corrections.data.items.map((c) => [
                c.studentName,
                c.classTitle,
                STATUS_LABEL[c.previousStatus],
                STATUS_LABEL[c.newStatus],
                c.reason,
                c.modifiedByName,
                new Date(c.modifiedAt).toLocaleString(),
              ])}
            />
          )}
        </Card>
      )}

      {/* TAB 5: REPORTS */}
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
                    head={['Student', 'Total', 'Present', 'Absent', 'Late', 'Excused', 'Rate']}
                    rows={reports.data.students.map((s) => [
                      s.label,
                      s.total,
                      s.present,
                      s.absent,
                      s.late,
                      s.excused,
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
                    head={['Course', 'Total', 'Present', 'Absent', 'Late', 'Excused', 'Rate']}
                    rows={reports.data.courses.map((c) => [
                      c.label,
                      c.total,
                      c.present,
                      c.absent,
                      c.late,
                      c.excused,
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
