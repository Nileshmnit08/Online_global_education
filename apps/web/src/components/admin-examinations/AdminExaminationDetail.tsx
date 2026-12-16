'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, cx } from '@/components/ui';
import { api } from '@/lib/api';

export type ExamDetailTab = 'overview' | 'monitoring' | 'attempts' | 'results';

interface ExamDetailData {
  id: string;
  title: string;
  description: string | null;
  courseId: string | null;
  courseTitle: string | null;
  tutorName: string;
  durationMinutes: number;
  startAt: string;
  endAt: string;
  totalMarks: number;
  passingMarks: number;
  status: string;
  auditLogs: Array<{
    id: string;
    action: string;
    actorUserId: string;
    createdAt: string;
  }>;
}

interface MonitoringData {
  counts: {
    eligibleStudents: number;
    startedAttempts: number;
    activeAttempts: number;
    submittedAttempts: number;
    notStartedStudents: number;
    expiredAttempts: number;
  };
  students: Array<{
    studentId: string;
    studentCode: string | null;
    studentName: string;
    email: string | null;
    state: string;
    attemptNumber: number;
    startedAt: string | null;
    submittedAt: string | null;
  }>;
}

interface AttemptsData {
  items: Array<{
    id: string;
    studentId: string;
    studentCode: string | null;
    studentName: string;
    attemptNumber: number;
    attemptStatus: string;
    resultStatus: string;
    startedAt: string;
    submittedAt: string | null;
    serverDeadlineAt: string;
    totalMarks: number;
    marksObtained: number;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

interface ResultsData {
  summary: {
    totalAttempts: number;
    activeCount: number;
    pendingEvaluationCount: number;
    draftEvaluatedCount: number;
    releasedCount: number;
  };
  results: Array<{
    attemptId: string;
    studentId: string;
    studentCode: string | null;
    studentName: string;
    attemptNumber: number;
    attemptStatus: string;
    resultStatus: string;
    totalMarks: number;
    marksObtained: number;
    percentage: number | null;
    passStatus: string | null;
    publishedAt: string | null;
    canRelease: boolean;
  }>;
  releaseHistory: Array<{
    id: string;
    actorUserId: string;
    createdAt: string;
  }>;
}

export function AdminExaminationDetail({
  examId,
  initialTab = 'overview',
}: {
  examId: string;
  initialTab?: ExamDetailTab;
}) {
  const [tab, setTab] = useState<ExamDetailTab>(initialTab);
  const [attemptPage, setAttemptPage] = useState(1);
  const [attemptStatus, setAttemptStatus] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = useApi<ExamDetailData>(`/api/v1/admin/examinations/${examId}`);
  const monitoring = useApi<MonitoringData>(
    tab === 'monitoring' ? `/api/v1/admin/examinations/${examId}/monitoring` : null,
  );
  const attemptsPath = useMemo(() => {
    if (tab !== 'attempts') return null;
    const p = new URLSearchParams();
    p.set('page', String(attemptPage));
    p.set('pageSize', '20');
    if (attemptStatus) p.set('status', attemptStatus);
    return `/api/v1/admin/examinations/${examId}/attempts?${p.toString()}`;
  }, [tab, examId, attemptPage, attemptStatus]);
  const attempts = useApi<AttemptsData>(attemptsPath);
  const results = useApi<ResultsData>(
    tab === 'results' ? `/api/v1/admin/examinations/${examId}/results` : null,
  );

  async function runExamAction(endpoint: string, key: string) {
    setActionBusy(key);
    setActionError(null);
    try {
      await api(endpoint, { method: 'POST' });
      await Promise.all([detail.refetch(), results.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setActionBusy(null);
    }
  }

  if (detail.isLoading) return <LoadingState label="Loading examination details..." />;
  if (detail.error) return <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />;
  if (!detail.data) return <EmptyState title="Examination not found" />;

  const e = detail.data;
  const attemptTotalPages = Math.max(1, Math.ceil((attempts.data?.total ?? 0) / 20));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/admin/examinations"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Examinations
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{e.title}</h1>
          <p className="text-sm text-slate-600">
            {e.courseTitle ?? 'Unassigned Course'} · Tutor: {e.tutorName} · Status: {e.status}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/admin/examinations/${e.id}/edit`}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Edit
          </Link>
          {e.status === 'DRAFT' && (
            <Button
              busy={actionBusy === 'publish'}
              onClick={() => void runExamAction(`/api/v1/admin/examinations/${e.id}/publish`, 'publish')}
            >
              Publish
            </Button>
          )}
          {e.status !== 'CANCELLED' && e.status !== 'COMPLETED' && (
            <Button
              variant="outline"
              busy={actionBusy === 'cancel'}
              onClick={() => void runExamAction(`/api/v1/admin/examinations/${e.id}/cancel`, 'cancel')}
            >
              Cancel Exam
            </Button>
          )}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist">
        {(
          [
            { id: 'overview', label: 'Overview', href: `/admin/examinations/${e.id}` },
            { id: 'monitoring', label: 'Monitoring', href: `/admin/examinations/${e.id}/monitoring` },
            { id: 'attempts', label: 'Attempts', href: `/admin/examinations/${e.id}/attempts` },
            { id: 'results', label: 'Results & Release', href: `/admin/examinations/${e.id}/results` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="Examination Details">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Duration</dt>
                <dd className="font-semibold">{e.durationMinutes} minutes</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd className="font-semibold">{e.status}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Start</dt>
                <dd className="font-semibold">{new Date(e.startAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">End</dt>
                <dd className="font-semibold">{new Date(e.endAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Total Marks</dt>
                <dd className="font-semibold">{e.totalMarks}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Passing Marks</dt>
                <dd className="font-semibold">{e.passingMarks}</dd>
              </div>
            </dl>
            {e.description && (
              <p className="mt-4 whitespace-pre-wrap text-sm text-slate-700">{e.description}</p>
            )}
          </Card>

          <Card title="Audit History">
            {e.auditLogs.length === 0 ? (
              <EmptyState title="No audit events yet" />
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {e.auditLogs.map((log) => (
                  <li key={log.id} className="flex items-center justify-between py-2">
                    <span className="font-semibold text-slate-900">{log.action}</span>
                    <span className="text-slate-500">{new Date(log.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === 'monitoring' && (
        <Card title="Live Attempt Monitoring">
          {monitoring.isLoading ? (
            <LoadingState label="Loading monitoring state..." />
          ) : monitoring.error ? (
            <ErrorState message={monitoring.error.message} onRetry={() => void monitoring.refetch()} />
          ) : monitoring.data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-sm">
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Eligible</div>
                  <div className="text-xl font-bold">{monitoring.data.counts.eligibleStudents}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Started</div>
                  <div className="text-xl font-bold">{monitoring.data.counts.startedAttempts}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Active</div>
                  <div className="text-xl font-bold text-blue-700">{monitoring.data.counts.activeAttempts}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Submitted</div>
                  <div className="text-xl font-bold text-emerald-700">{monitoring.data.counts.submittedAttempts}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Not Started</div>
                  <div className="text-xl font-bold">{monitoring.data.counts.notStartedStudents}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Expired</div>
                  <div className="text-xl font-bold text-amber-700">{monitoring.data.counts.expiredAttempts}</div>
                </div>
              </div>

              {monitoring.data.students.length === 0 ? (
                <EmptyState title="No eligible students found" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                        <th className="py-2 pr-4">Student</th>
                        <th className="py-2 pr-4">State</th>
                        <th className="py-2 pr-4">Attempt #</th>
                        <th className="py-2 pr-4">Started</th>
                        <th className="py-2">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monitoring.data.students.map((s) => (
                        <tr key={s.studentId}>
                          <td className="py-2 pr-4 font-semibold">{s.studentName}</td>
                          <td className="py-2 pr-4 text-xs font-semibold">{s.state}</td>
                          <td className="py-2 pr-4 text-xs">{s.attemptNumber || '-'}</td>
                          <td className="py-2 pr-4 text-xs text-slate-600">
                            {s.startedAt ? new Date(s.startedAt).toLocaleString() : '-'}
                          </td>
                          <td className="py-2 text-xs text-slate-600">
                            {s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </Card>
      )}

      {tab === 'attempts' && (
        <Card title="Attempt Management">
          <div className="mb-4 flex gap-3">
            <select
              value={attemptStatus}
              onChange={(e) => {
                setAttemptStatus(e.target.value);
                setAttemptPage(1);
              }}
              aria-label="Filter attempts by status"
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Attempt States</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="AUTO_SUBMITTED">Auto-Submitted</option>
              <option value="EVALUATED">Evaluated</option>
            </select>
          </div>

          {attempts.isLoading ? (
            <LoadingState label="Loading attempts..." />
          ) : attempts.error ? (
            <ErrorState message={attempts.error.message} onRetry={() => void attempts.refetch()} />
          ) : !attempts.data || attempts.data.items.length === 0 ? (
            <EmptyState title="No attempts recorded" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Attempt</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Result</th>
                      <th className="py-2 pr-4">Started</th>
                      <th className="py-2">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attempts.data.items.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 pr-4 font-semibold">{a.studentName}</td>
                        <td className="py-2.5 pr-4 text-xs">#{a.attemptNumber}</td>
                        <td className="py-2.5 pr-4 text-xs font-semibold">{a.attemptStatus}</td>
                        <td className="py-2.5 pr-4 text-xs">{a.resultStatus}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">
                          {new Date(a.startedAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 text-xs font-semibold">
                          {a.marksObtained} / {a.totalMarks}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span>
                  Page {attemptPage} of {attemptTotalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={attemptPage <= 1}
                    onClick={() => setAttemptPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    disabled={attemptPage >= attemptTotalPages}
                    onClick={() => setAttemptPage((p) => Math.min(attemptTotalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      {tab === 'results' && (
        <Card title="Results & Authorized Release">
          {results.isLoading ? (
            <LoadingState label="Loading examination results..." />
          ) : results.error ? (
            <ErrorState message={results.error.message} onRetry={() => void results.refetch()} />
          ) : results.data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Active (Blocking Release)</div>
                  <div className="text-xl font-bold text-amber-700">{results.data.summary.activeCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Pending Evaluation</div>
                  <div className="text-xl font-bold">{results.data.summary.pendingEvaluationCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Draft Evaluated</div>
                  <div className="text-xl font-bold text-blue-700">{results.data.summary.draftEvaluatedCount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Released</div>
                  <div className="text-xl font-bold text-emerald-700">{results.data.summary.releasedCount}</div>
                </div>
              </div>

              {results.data.results.length === 0 ? (
                <EmptyState title="No attempt results available" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                        <th className="py-2 pr-4">Student</th>
                        <th className="py-2 pr-4">Attempt Status</th>
                        <th className="py-2 pr-4">Result Status</th>
                        <th className="py-2 pr-4">Marks</th>
                        <th className="py-2 pr-4">Outcome</th>
                        <th className="py-2 text-right">Release</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {results.data.results.map((r) => (
                        <tr key={r.attemptId}>
                          <td className="py-2.5 pr-4 font-semibold">
                            {r.studentName}
                            <div className="text-xs text-slate-500">Attempt #{r.attemptNumber}</div>
                          </td>
                          <td className="py-2.5 pr-4 text-xs">{r.attemptStatus}</td>
                          <td className="py-2.5 pr-4 text-xs font-semibold">{r.resultStatus}</td>
                          <td className="py-2.5 pr-4 text-xs">
                            {r.marksObtained} / {r.totalMarks}
                            {r.percentage !== null && ` (${r.percentage}%)`}
                          </td>
                          <td className="py-2.5 pr-4 text-xs font-semibold">{r.passStatus ?? '-'}</td>
                          <td className="py-2.5 text-right">
                            {r.canRelease ? (
                              <Button
                                busy={actionBusy === r.attemptId}
                                onClick={() =>
                                  void runExamAction(
                                    `/api/v1/admin/examinations/${e.id}/attempts/${r.attemptId}/publish-result`,
                                    r.attemptId,
                                  )
                                }
                              >
                                Release Result
                              </Button>
                            ) : r.resultStatus === 'PUBLISHED' ? (
                              <span className="text-xs font-semibold text-emerald-700">Released</span>
                            ) : (
                              <span className="text-xs text-slate-400">Not ready</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </Card>
      )}
    </div>
  );
}
