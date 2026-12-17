'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Lightbulb,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApi } from '@/components/query';
import { field, Labelled } from '@/components/tutor/course/shared';
import { Button, Card, EmptyState, ErrorState, LoadingState, Progress, Table, Unavailable, cx } from '@/components/ui';
import { useRosterPage } from '@/hooks/students';
import { api } from '@/lib/api';
import { BAND_LABEL, dateOnly, NOT_ASSESSABLE, ROSTER_PAGE_SIZE, RULES, type ProgressBand, type RosterFilter, type StudentSort } from '@/lib/students';
import { COMPLETION_LABEL, studentLabel, type RosterItem } from '@/lib/tutor';
import { useDebounced } from '@/lib/useDebounced';

type RosterTab = 'all' | 'pending' | 'verified' | 'rejected';

interface CandidateStudent {
  id: string;
  name: string | null;
  studentCode: string | null;
  existingStatus: string | null;
  alreadyEnrolled: boolean;
}

interface VerificationRecord {
  id: string;
  studentId: string;
  studentName: string | null;
  studentCode: string | null;
  accountStatus: string;
  academicStatus: string;
  onboardingStatus: string;
  courseId: string;
  courseTitle: string;
  enrolmentStatus: string;
  enrolmentSource: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'INFO_REQUESTED';
  rejectionReason: string | null;
  submittedAt: string;
  verifiedAt: string | null;
  verifiedByName: string | null;
  documentsCount: number;
  documents: Array<{ id: string; documentType: string; verificationStatus: string; uploadedAt: string }>;
  history: Array<{ id: string; action: string; decision: string | null; reason: string | null; actorName: string | null; at: string }>;
}

interface VerificationResponse {
  items: VerificationRecord[];
  counts: { pending: number; verified: number; rejected: number };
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

function initials(name: string | null | undefined, studentId: string) {
  const source = name?.trim() || studentId;
  const parts = source.split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase().slice(0, 2) || 'ST';
}

function VerificationBadge({ status }: { status: VerificationRecord['verificationStatus'] }) {
  const cls =
    status === 'VERIFIED'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : status === 'REJECTED'
        ? 'border-rose-200 bg-rose-50 text-rose-700'
        : 'border-amber-200 bg-amber-50 text-amber-800';
  const label =
    status === 'VERIFIED'
      ? 'Verified'
      : status === 'REJECTED'
        ? 'Rejected'
        : status === 'INFO_REQUESTED'
          ? 'Info Requested'
          : 'Pending';
  return (
    <span className={cx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', cls)}>
      {label}
    </span>
  );
}

export function StudentSearchFilters({
  f,
  set,
  courses,
  shown,
  total,
}: {
  f: RosterFilter;
  set: (p: Partial<RosterFilter>) => void;
  courses: { id: string; name: string }[];
  shown: number;
  total: number;
}) {
  return (
    <form role="search" aria-label="Filter students" className="space-y-2" onSubmit={(e) => e.preventDefault()}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Labelled id="student-search" label="Search by name, ID or course">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="student-search"
              type="search"
              maxLength={100}
              placeholder="Search student or course..."
              className={cx(field, 'pl-9')}
              value={f.q}
              onChange={(e) => set({ q: e.target.value })}
            />
          </div>
        </Labelled>
        <Labelled id="student-course" label="Course">
          <select id="student-course" className={field} value={f.courseId} onChange={(e) => set({ courseId: e.target.value })}>
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Labelled>
        <Labelled id="student-band" label="Learning progress">
          <select
            id="student-band"
            className={field}
            value={f.band}
            onChange={(e) => set({ band: e.target.value as '' | ProgressBand })}
          >
            <option value="">Any progress</option>
            {(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETE'] as const).map((b) => (
              <option key={b} value={b}>
                {BAND_LABEL[b]}
              </option>
            ))}
          </select>
        </Labelled>
        <Labelled id="student-attention" label="Attention indicators">
          <select
            id="student-attention"
            className={field}
            value={f.attention}
            onChange={(e) => set({ attention: e.target.value as RosterFilter['attention'] })}
          >
            <option value="">All students</option>
            <option value="FLAGGED">Has an indicator</option>
            <option value="CLEAR">No indicator</option>
          </select>
        </Labelled>
        <Labelled id="student-sort" label="Sort by">
          <select
            id="student-sort"
            className={field}
            value={f.sort}
            onChange={(e) => set({ sort: e.target.value as StudentSort })}
          >
            <option value="id">Name</option>
            <option value="progress">Learning progress</option>
            <option value="attention">Most indicators</option>
          </select>
        </Labelled>
      </div>
      <p className="text-xs text-slate-500" aria-live="polite">
        Showing {shown} of {total} students.
      </p>
    </form>
  );
}

export function StudentAttentionIndicators({ row }: { row: RosterItem }) {
  if (!row.attention.length) {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        On track
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      {row.attention.map((a) => a.toLowerCase()).join(', ')}
    </span>
  );
}

export function TutorStudentTable({ rows }: { rows: RosterItem[] }) {
  return (
    <Table
      head={['Student', 'Course(s)', 'Learning progress', 'Lessons completed', 'Attention', 'Actions']}
      rows={rows.map((r) => {
        const label = r.name ?? studentLabel(r.studentId);
        return [
          <div key="st" className="flex items-center gap-2.5">
            <span
              className={cx(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                avatarTone(r.studentId),
              )}
              aria-hidden="true"
            >
              {initials(r.name, r.studentId)}
            </span>
            <Link href={`/tutor/students/${r.studentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
              {label}
            </Link>
          </div>,
          !r.courses.length ? (
            'Not available'
          ) : (
            <ul key="c" className="min-w-52 space-y-1">
              {r.courses.map((x) => (
                <li key={x.courseId}>
                  <span className="font-semibold text-slate-900">{x.courseTitle}</span>
                  <span className="block text-xs text-slate-500">
                    {COMPLETION_LABEL[x.completionStatus]} · {x.completedLessons} of {x.totalLessons} lessons · enrolled{' '}
                    {dateOnly(x.enrolledAt)}
                  </span>
                </li>
              ))}
            </ul>
          ),
          r.completion === null ? (
            'Not available'
          ) : (
            <div key="p" className="min-w-28">
              <Progress value={r.completion} label={`${label} learning progress`} />
            </div>
          ),
          <span key="l" className="font-medium text-slate-800">
            {r.lessonsCompleted}
          </span>,
          <StudentAttentionIndicators key="a" row={r} />,
          <Link
            key="v"
            href={`/tutor/students/${r.studentId}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" /> View
            <span className="sr-only"> {label}</span>
          </Link>,
        ];
      })}
    />
  );
}

function AddStudentModal({
  courses,
  onClose,
  onSuccess,
}: {
  courses: Array<{ courseId: string; title: string }>;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [courseId, setCourseId] = useState(courses[0]?.courseId ?? '');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search.trim(), 250);
  const [selectedStudent, setSelectedStudent] = useState<CandidateStudent | null>(null);

  const candidates = useApi<{ items: CandidateStudent[] }>(
    step >= 2 && courseId
      ? `/tutors/me/students/candidates?courseId=${encodeURIComponent(courseId)}${debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : ''}`
      : null,
  );

  const addMutation = useMutation({
    mutationFn: () =>
      api('/tutors/me/students/add', {
        method: 'POST',
        body: JSON.stringify({ courseId, studentId: selectedStudent!.id }),
      }),
    onSuccess: () => {
      onSuccess(
        `Added ${selectedStudent?.name ?? 'student'} as pending verification on ${courses.find((c) => c.courseId === courseId)?.title ?? 'course'}.`,
      );
      onClose();
    },
  });

  const selectedCourse = courses.find((c) => c.courseId === courseId);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="add-student-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 id="add-student-title" className="text-lg font-bold text-slate-900">
              Add Student to Course
            </h2>
            <p className="text-xs text-slate-500">
              Step {step} of 3 · {step === 1 ? 'Select Course' : step === 2 ? 'Find Eligible Student' : 'Review & Confirm'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Add Student dialog" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              <Labelled id="add-course" label="Select an authorized course">
                <select id="add-course" className={field} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </Labelled>
              {!courses.length && (
                <p className="text-xs text-rose-600">You have no assigned courses to add students to.</p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button variant="primary" disabled={!courseId} onClick={() => setStep(2)}>
                  Next: Find Student
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <Labelled id="cand-search" label="Search eligible active students (name, email, or student ID)">
                <input
                  id="cand-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Type name, email, or STU ID..."
                  className={field}
                />
              </Labelled>

              <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-2">
                {candidates.isLoading ? (
                  <LoadingState label="Searching eligible students" />
                ) : candidates.isError ? (
                  <ErrorState message={candidates.error.message} onRetry={() => void candidates.refetch()} />
                ) : !candidates.data?.items.length ? (
                  <EmptyState title="No matching active students found">
                    New students must complete self-registration and OTP verification before joining a course.
                  </EmptyState>
                ) : (
                  candidates.data.items.map((st) => {
                    const chosen = selectedStudent?.id === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={st.alreadyEnrolled}
                        onClick={() => setSelectedStudent(st)}
                        className={cx(
                          'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition',
                          st.alreadyEnrolled
                            ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400'
                            : chosen
                              ? 'border-violet-600 bg-violet-50 text-violet-900'
                              : 'border-slate-200 bg-white hover:border-violet-300',
                        )}
                      >
                        <div>
                          <p className="font-semibold">{st.name ?? 'Unnamed student'}</p>
                          <p className="text-xs text-slate-500">{st.studentCode ?? 'No student code'}</p>
                        </div>
                        {st.alreadyEnrolled ? (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                            {st.existingStatus}
                          </span>
                        ) : chosen ? (
                          <span className="text-xs font-semibold text-violet-700">Selected</span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button variant="primary" disabled={!selectedStudent} onClick={() => setStep(3)}>
                  Next: Review &amp; Confirm
                </Button>
              </div>
            </div>
          )}

          {step === 3 && selectedStudent && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <p>
                  <span className="font-semibold text-slate-700">Course:</span> {selectedCourse?.title}
                </p>
                <p className="mt-1">
                  <span className="font-semibold text-slate-700">Student:</span> {selectedStudent.name ?? 'Unnamed student'}{' '}
                  {selectedStudent.studentCode ? `(${selectedStudent.studentCode})` : ''}
                </p>
                <p className="mt-1">
                  <span className="font-semibold text-slate-700">Initial Status:</span> Pending Verification (requires review before active course access)
                </p>
              </div>
              {addMutation.isError && <ErrorState message={addMutation.error.message} onRetry={() => addMutation.reset()} />}
              <div className="flex justify-between pt-2">
                <Button variant="outline" disabled={addMutation.isPending} onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button variant="primary" disabled={addMutation.isPending} onClick={() => addMutation.mutate()}>
                  {addMutation.isPending ? 'Adding...' : 'Confirm & Add Student'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function VerificationDetailPanel({
  record,
  onClose,
  onVerified,
}: {
  record: VerificationRecord;
  onClose: () => void;
  onVerified: (msg: string) => void;
}) {
  const [reason, setReason] = useState('');
  const verifyMutation = useMutation({
    mutationFn: ({ decision }: { decision: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' }) =>
      api(`/tutors/me/students/${record.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      }),
    onSuccess: (_d, vars) => {
      onVerified(
        vars.decision === 'APPROVE'
          ? `Approved verification for ${record.studentName ?? 'student'}.`
          : vars.decision === 'REJECT'
            ? `Rejected verification for ${record.studentName ?? 'student'}.`
            : `Requested additional information from ${record.studentName ?? 'student'}.`,
      );
      onClose();
    },
  });

  const canDecide = record.verificationStatus === 'PENDING' || record.verificationStatus === 'INFO_REQUESTED';

  return (
    <Card
      title={`Verification Details · ${record.studentName ?? studentLabel(record.studentId)}`}
      action={
        <Button variant="outline" onClick={onClose}>
          <X className="h-4 w-4" /> Close
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-slate-500">Student</p>
            <p className="font-semibold text-slate-900">{record.studentName ?? studentLabel(record.studentId)}</p>
            <p className="text-xs text-slate-500">{record.studentCode ?? 'No student ID'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Course</p>
            <p className="font-semibold text-slate-900">{record.courseTitle}</p>
            <p className="text-xs text-slate-500">Enrolment: {record.enrolmentStatus}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Verification Status</p>
            <div className="mt-1">
              <VerificationBadge status={record.verificationStatus} />
            </div>
          </div>
          <div>
            <p className="text-xs text-slate-500">Account &amp; Onboarding</p>
            <p className="font-medium text-slate-800">
              {record.accountStatus} · {record.onboardingStatus}
            </p>
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Submitted Verification Evidence ({record.documentsCount})
          </h3>
          {record.documents.length ? (
            <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              {record.documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                    <FileText className="h-4 w-4 text-violet-600" />
                    {d.documentType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs text-slate-500">
                    {d.verificationStatus} · Uploaded {dateOnly(d.uploadedAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">No identity or registration documents uploaded yet.</p>
          )}
        </div>

        {canDecide && (
          <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/40 p-4">
            <Labelled id="ver-reason" label="Reason / notes (mandatory for Reject or Request Info)">
              <input
                id="ver-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                placeholder="Enter verification note or rejection reason..."
                className={field}
              />
            </Labelled>
            {verifyMutation.isError && <ErrorState message={verifyMutation.error.message} onRetry={() => verifyMutation.reset()} />}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={verifyMutation.isPending}
                onClick={() => verifyMutation.mutate({ decision: 'APPROVE' })}
              >
                Approve Verification
              </Button>
              <Button
                variant="outline"
                disabled={verifyMutation.isPending || !reason.trim()}
                onClick={() => verifyMutation.mutate({ decision: 'REQUEST_INFO' })}
              >
                Request Additional Info
              </Button>
              <Button
                variant="outline"
                disabled={verifyMutation.isPending || !reason.trim()}
                onClick={() => verifyMutation.mutate({ decision: 'REJECT' })}
              >
                Reject
              </Button>
            </div>
          </div>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Verification History</h3>
          {record.history.length ? (
            <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              {record.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0">
                  <span>
                    <strong className="text-slate-900">{h.decision ?? h.action}</strong>
                    {h.reason ? ` — ${h.reason}` : ''}
                  </span>
                  <span className="text-xs text-slate-500">
                    {h.actorName ?? 'Tutor'} · {dateOnly(h.at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">No verification events recorded yet.</p>
          )}
        </div>
      </div>
    </Card>
  );
}

export function TutorStudentDashboard() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<RosterTab>('all');
  const [f, setF] = useState<RosterFilter>({ q: '', courseId: '', band: '', attention: '', sort: 'id' });
  const [page, setPage] = useState(1);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedVerification, setSelectedVerification] = useState<VerificationRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const typed = useDebounced(f.q.trim(), 300);

  const roster = useRosterPage({ ...f, q: typed }, page);
  const verStatusParam = tab === 'pending' ? 'PENDING' : tab === 'verified' ? 'VERIFIED' : tab === 'rejected' ? 'REJECTED' : 'ALL';
  const verifications = useApi<VerificationResponse>(
    `/tutors/me/students/verifications?status=${verStatusParam}`,
    { staleTime: 15_000 },
  );

  const set = (p: Partial<RosterFilter>) => {
    setF((x) => ({ ...x, ...p }));
    setPage(1);
  };
  const data = roster.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / ROSTER_PAGE_SIZE)) : 1;
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);

  const switchTab = (next: RosterTab) => {
    setTab(next);
    setSelectedVerification(null);
    setPage(1);
  };

  const clearFilters = () => {
    setF({ q: '', courseId: '', band: '', attention: '', sort: 'id' });
    setPage(1);
  };

  if (roster.error) return <ErrorState message={roster.error.message} onRetry={roster.retry} />;
  if (roster.loading || !data) return <LoadingState label="Loading students" />;

  const filtered = !!(typed || f.courseId || f.band || f.attention);
  const first = data.total ? (data.page - 1) * data.pageSize + 1 : 0;

  const counts = verifications.data?.counts ?? { pending: 0, verified: 0, rejected: 0 };

  const kpis = [
    {
      key: 'total',
      label: 'Total Students',
      value: data.totals.students,
      hint: `${data.courses.length} assigned courses`,
      icon: Users,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      onClick: () => switchTab('all'),
    },
    {
      key: 'verified',
      label: 'Verified Students',
      value: counts.verified,
      hint: 'Approved course verifications',
      icon: CheckCircle2,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      onClick: () => switchTab('verified'),
    },
    {
      key: 'pending',
      label: 'Pending Verification',
      value: counts.pending,
      hint: counts.pending > 0 ? 'Requires review' : 'No pending reviews',
      icon: Clock,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      onClick: () => switchTab('pending'),
    },
    {
      key: 'rejected',
      label: 'Unverified / Rejected',
      value: counts.rejected,
      hint: 'Rejected or withdrawn',
      icon: XCircle,
      tint: 'bg-rose-50 border-rose-200/70',
      iconTone: 'bg-rose-100 text-rose-700',
      onClick: () => switchTab('rejected'),
    },
  ];

  const tabs: Array<{ id: RosterTab; label: string; icon: typeof Users; badge?: number }> = [
    { id: 'all', label: 'All Students', icon: Users, badge: data.totals.students },
    { id: 'pending', label: 'Pending Verification', icon: Clock, badge: counts.pending },
    { id: 'verified', label: 'Verified', icon: UserCheck, badge: counts.verified },
    { id: 'rejected', label: 'Rejected', icon: XCircle, badge: counts.rejected },
  ];

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Students</h1>
            <p className="text-sm text-slate-600">
              Manage the students in your courses, add new students, and review student verification.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Course-scoped access
          </span>
          <Button
            variant="outline"
            onClick={() => {
              roster.retry();
              void verifications.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="primary" onClick={() => setShowAddModal(true)}>
            <Plus className="h-4 w-4" /> Add Student
          </Button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Student figures">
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
                <p className="text-2xl font-bold tracking-tight text-slate-900">{kpi.value.toLocaleString()}</p>
                <p className="mt-0.5 text-xs text-slate-600">{kpi.hint}</p>
              </div>
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 4 Navigation Tabs */}
      <nav aria-label="Student roster views" className="flex flex-wrap gap-1 border-b border-slate-200">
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
                    item.id === 'pending' && item.badge > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Selected Verification Detail Panel */}
      {selectedVerification && (
        <VerificationDetailPanel
          record={selectedVerification}
          onClose={() => setSelectedVerification(null)}
          onVerified={(msg) => {
            setNotice(msg);
            void queryClient.invalidateQueries();
          }}
        />
      )}

      {/* Tab 1: All Students */}
      {tab === 'all' && (
        !data.totals.students ? (
          <EmptyState title="No students are enrolled in your courses yet">
            Students appear here once they enrol in a course linked to your teaching profile, or click Add Student to link an eligible student.
          </EmptyState>
        ) : (
          <Card
            title="Student Directory"
            action={
              filtered ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear Filters
                </Button>
              ) : undefined
            }
          >
            <div className="space-y-4" aria-busy={roster.refreshing}>
              <StudentSearchFilters
                f={f}
                set={set}
                total={data.totals.students}
                shown={data.total}
                courses={data.courses.map((c) => ({ id: c.courseId, name: c.title }))}
              />
              {data.items.length ? (
                <div className={roster.refreshing ? 'opacity-60 transition-opacity' : undefined}>
                  <TutorStudentTable rows={data.items} />
                </div>
              ) : (
                <EmptyState title={filtered ? 'No students match these filters' : 'No students on this page'} />
              )}
              {pages > 1 && (
                <nav aria-label="Student pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-sm text-slate-600" aria-live="polite">
                    Showing {first}–{first + data.items.length - 1} of {data.total} · Page {page} of {pages}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                      Previous
                    </Button>
                    <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                      Next
                    </Button>
                  </div>
                </nav>
              )}
              <p className="text-xs text-slate-500">
                Tutors see a student’s name, enrolment date and lesson progress on the courses assigned to them, and no contact details, photo or grade level.
              </p>
            </div>
          </Card>
        )
      )}

      {/* Tabs 2, 3, 4: Pending Verification / Verified / Rejected */}
      {tab !== 'all' && (
        <Card
          title={
            tab === 'pending'
              ? 'Pending Student Verifications'
              : tab === 'verified'
                ? 'Verified Students'
                : 'Rejected Student Verifications'
          }
        >
          {verifications.isError ? (
            <ErrorState message={verifications.error.message} onRetry={() => void verifications.refetch()} />
          ) : !verifications.data ? (
            <LoadingState label="Loading verification records" />
          ) : !verifications.data.items.length ? (
            <EmptyState
              title={
                tab === 'pending'
                  ? 'No pending student verifications'
                  : tab === 'verified'
                    ? 'No verified student records yet'
                    : 'No rejected verifications'
              }
            >
              {tab === 'pending'
                ? 'Students added to your courses or awaiting verification review will appear here.'
                : 'Verification records for your assigned courses will appear here.'}
            </EmptyState>
          ) : (
            <Table
              head={
                tab === 'rejected'
                  ? ['Student', 'Student ID', 'Course', 'Submitted', 'Reason', 'Status', 'Actions']
                  : ['Student', 'Student ID', 'Course', 'Submitted', 'Documents', 'Status', 'Actions']
              }
              rows={verifications.data.items.map((v) => [
                <span key="n" className="font-semibold text-slate-900">
                  {v.studentName ?? studentLabel(v.studentId)}
                </span>,
                <span key="c" className="font-mono text-xs text-slate-700">
                  {v.studentCode ?? '—'}
                </span>,
                v.courseTitle,
                dateOnly(v.submittedAt),
                tab === 'rejected' ? (
                  <span key="rsn" className="text-xs text-slate-700">
                    {v.rejectionReason ?? '—'}
                  </span>
                ) : (
                  <span key="docs" className="text-xs text-slate-700">
                    {v.documentsCount} file(s)
                  </span>
                ),
                <VerificationBadge key="st" status={v.verificationStatus} />,
                <Button key="act" variant="outline" onClick={() => setSelectedVerification(v)}>
                  {tab === 'pending' ? 'Review' : 'History'}
                </Button>,
              ])}
            />
          )}
        </Card>
      )}

      {/* Tips & Attention Indicator Rules */}
      <div className="rounded-2xl border border-violet-200/70 bg-violet-50/50 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <Lightbulb className="h-5 w-5" />
          </span>
          <div className="flex-1 space-y-2 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">Student Management Tips &amp; Attention Indicators</p>
            <p className="text-xs text-slate-600">
              Add eligible students to your courses, review verification evidence, and inspect individual student profiles for progress and assignment history.
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer font-semibold text-violet-700">View indicator rules &amp; scope</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
                {RULES.map((x) => (
                  <li key={x.id}>{x.text}</li>
                ))}
              </ul>
              <div className="mt-2">
                <Unavailable title="What cannot be assessed">
                  <ul className="space-y-1 text-left">
                    {NOT_ASSESSABLE.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </Unavailable>
              </div>
            </details>
          </div>
        </div>
      </div>

      {showAddModal && (
        <AddStudentModal
          courses={data.courses}
          onClose={() => setShowAddModal(false)}
          onSuccess={(msg) => {
            setNotice(msg);
            void queryClient.invalidateQueries();
          }}
        />
      )}
    </div>
  );
}
