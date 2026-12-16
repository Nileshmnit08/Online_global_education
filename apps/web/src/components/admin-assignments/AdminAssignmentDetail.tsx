'use client';

import { ArrowLeft, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, cx } from '@/components/ui';

export type AssignmentDetailTab =
  | 'overview'
  | 'instructions'
  | 'students'
  | 'submissions'
  | 'evaluation'
  | 'history';

interface AssignmentDetailData {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  assignmentType: string;
  status: string;
  courseId: string;
  courseTitle: string | null;
  courseCode: string | null;
  tutorId: string;
  tutorName: string;
  maximumMarks: number;
  passingMarks: number | null;
  startAt: string;
  dueAt: string;
  allowLateSubmission: boolean;
  lateSubmissionPolicy: string;
  allowResubmission: boolean;
  maximumAttempts: number;
  assignedStudents: Array<{
    id: string;
    studentCode: string | null;
    name: string;
    email: string | null;
    latestSubmissionId: string | null;
    submissionStatus: string;
    submittedAt: string | null;
    isLate: boolean;
  }>;
  metrics: {
    assignedCount: number;
    submittedCount: number;
    pendingEvaluationCount: number;
    evaluatedCount: number;
    returnedCount: number;
    lateCount: number;
    submissionRate: number;
  };
  activityHistory: Array<{
    id: string;
    action: string;
    actorUserId: string;
    createdAt: string;
  }>;
}

interface SubmissionsResponse {
  items: Array<{
    id: string;
    assignmentId: string;
    studentId: string;
    studentCode: string | null;
    studentName: string;
    studentEmail: string | null;
    attemptNumber: number;
    submittedAt: string | null;
    submissionStatus: string;
    isSubmitted: boolean;
    isLate: boolean;
    attachmentCount: number;
    evaluationStatus: string;
    releasedMarks: number | null;
    maximumMarks: number;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

const TABS: Array<{ id: AssignmentDetailTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'instructions', label: 'Instructions' },
  { id: 'students', label: 'Assigned Students' },
  { id: 'submissions', label: 'Submissions' },
  { id: 'evaluation', label: 'Evaluation Status' },
  { id: 'history', label: 'Activity History' },
];

export function AdminAssignmentDetail({
  assignmentId,
  initialTab = 'overview',
}: {
  assignmentId: string;
  initialTab?: AssignmentDetailTab;
}) {
  const [tab, setTab] = useState<AssignmentDetailTab>(initialTab);
  const [subSearch, setSubSearch] = useState('');
  const [subStatus, setSubStatus] = useState('');
  const [subPage, setSubPage] = useState(1);
  const subPageSize = 20;

  const detail = useApi<AssignmentDetailData>(`/api/v1/admin/assignments/${assignmentId}`);

  const submissionsPath = useMemo(() => {
    if (tab !== 'submissions') return null;
    const p = new URLSearchParams();
    p.set('page', String(subPage));
    p.set('pageSize', String(subPageSize));
    if (subSearch.trim()) p.set('q', subSearch.trim());
    if (subStatus) p.set('status', subStatus);
    return `/api/v1/admin/assignments/${assignmentId}/submissions?${p.toString()}`;
  }, [tab, assignmentId, subPage, subSearch, subStatus]);

  const submissions = useApi<SubmissionsResponse>(submissionsPath);
  const subTotalPages = Math.max(1, Math.ceil((submissions.data?.total ?? 0) / subPageSize));

  if (detail.isLoading) return <LoadingState label="Loading assignment details..." />;
  if (detail.error) return <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />;
  if (!detail.data) return <EmptyState title="Assignment not found" />;

  const a = detail.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/admin/assignments"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Assignments
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">{a.title}</h1>
          <p className="text-sm text-slate-600">
            {a.courseTitle ?? a.courseId} · Tutor: {a.tutorName} · Status: {a.status}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/admin/assignments/${a.id}/submissions`}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Monitor Submissions
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              tab === t.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="Assignment Details">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Type</dt>
                <dd className="font-semibold text-slate-900">{a.assignmentType}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd className="font-semibold text-slate-900">{a.status}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Start Date</dt>
                <dd className="font-semibold text-slate-900">
                  {new Date(a.startAt).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Due Date</dt>
                <dd className="font-semibold text-slate-900">
                  {new Date(a.dueAt).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Maximum Marks</dt>
                <dd className="font-semibold text-slate-900">{a.maximumMarks}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Passing Marks</dt>
                <dd className="font-semibold text-slate-900">{a.passingMarks ?? 'Not set'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Late Submission</dt>
                <dd className="font-semibold text-slate-900">
                  {a.allowLateSubmission ? `Allowed (${a.lateSubmissionPolicy})` : 'Blocked'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Resubmission</dt>
                <dd className="font-semibold text-slate-900">
                  {a.allowResubmission ? `Up to ${a.maximumAttempts} attempts` : 'Single attempt'}
                </dd>
              </div>
            </dl>
          </Card>

          <Card title="Submission & Evaluation Summary">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Assigned</div>
                <div className="text-xl font-bold">{a.metrics.assignedCount}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Submitted</div>
                <div className="text-xl font-bold">{a.metrics.submittedCount}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Submission Rate</div>
                <div className="text-xl font-bold">{a.metrics.submissionRate}%</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Pending Evaluation</div>
                <div className="text-xl font-bold">{a.metrics.pendingEvaluationCount}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Evaluated</div>
                <div className="text-xl font-bold">{a.metrics.evaluatedCount}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Returned</div>
                <div className="text-xl font-bold">{a.metrics.returnedCount}</div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'instructions' && (
        <Card title="Instructions & Description">
          <div className="space-y-4 text-sm text-slate-700">
            <div>
              <h3 className="font-semibold text-slate-900">Description</h3>
              <p className="mt-1 whitespace-pre-wrap">{a.description || 'No description provided.'}</p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Instructions</h3>
              <p className="mt-1 whitespace-pre-wrap">{a.instructions || 'No instructions provided.'}</p>
            </div>
          </div>
        </Card>
      )}

      {tab === 'students' && (
        <Card title={`Assigned Students (${a.assignedStudents.length})`}>
          {a.assignedStudents.length === 0 ? (
            <EmptyState title="No students assigned" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Student ID</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Submitted At</th>
                    <th className="py-2 text-right">Submission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {a.assignedStudents.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        <div className="text-xs text-slate-500">{s.email ?? '-'}</div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">{s.studentCode ?? s.id}</td>
                      <td className="py-2.5 pr-4 text-xs font-semibold">
                        {s.submissionStatus}
                        {s.isLate && <span className="ml-1 text-amber-700">(Late)</span>}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '-'}
                      </td>
                      <td className="py-2.5 text-right">
                        {s.latestSubmissionId ? (
                          <Link
                            href={`/admin/assignments/${a.id}/submissions/${s.latestSubmissionId}`}
                            className="text-xs font-semibold text-blue-700 hover:underline"
                          >
                            View (Read-Only)
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'submissions' && (
        <Card title="Submission Monitoring">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="search"
              value={subSearch}
              onChange={(e) => {
                setSubSearch(e.target.value);
                setSubPage(1);
              }}
              placeholder="Search student name or email..."
              className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
            <select
              value={subStatus}
              onChange={(e) => {
                setSubStatus(e.target.value);
                setSubPage(1);
              }}
              aria-label="Filter submissions by status"
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Submissions</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="NOT_SUBMITTED">Not Submitted (Draft)</option>
              <option value="LATE">Late</option>
              <option value="PENDING_EVALUATION">Pending Evaluation</option>
              <option value="EVALUATED">Evaluated</option>
              <option value="RETURNED">Returned for Correction</option>
            </select>
          </div>

          {submissions.isLoading ? (
            <LoadingState label="Loading submissions..." />
          ) : submissions.error ? (
            <ErrorState message={submissions.error.message} onRetry={() => void submissions.refetch()} />
          ) : !submissions.data || submissions.data.items.length === 0 ? (
            <EmptyState title="No submissions match the selected filter" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Student ID</th>
                      <th className="py-2 pr-4">Submission Date</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Attachments</th>
                      <th className="py-2 pr-4">Evaluation</th>
                      <th className="py-2 pr-4">Released Marks</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {submissions.data.items.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-slate-900">{s.studentName}</div>
                          <div className="text-xs text-slate-500">Attempt #{s.attemptNumber}</div>
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">{s.studentCode ?? s.studentId}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">
                          {s.submittedAt ? new Date(s.submittedAt).toLocaleString() : 'Not submitted'}
                        </td>
                        <td className="py-2.5 pr-4 text-xs font-semibold">
                          {s.submissionStatus}
                          {s.isLate && <span className="ml-1 text-amber-700">(Late)</span>}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="size-3.5" aria-hidden />
                            {s.attachmentCount}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-xs">{s.evaluationStatus}</td>
                        <td className="py-2.5 pr-4 text-xs font-semibold">
                          {s.releasedMarks !== null ? `${s.releasedMarks} / ${s.maximumMarks}` : 'Not released'}
                        </td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={`/admin/assignments/${a.id}/submissions/${s.id}`}
                            className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span>
                  Page {subPage} of {subTotalPages} ({submissions.data.total} records)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={subPage <= 1}
                    onClick={() => setSubPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    disabled={subPage >= subTotalPages}
                    onClick={() => setSubPage((p) => Math.min(subTotalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      {tab === 'evaluation' && (
        <Card title="Evaluation Progress">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 text-sm">
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Submitted</div>
              <div className="text-xl font-bold">{a.metrics.submittedCount}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Pending Evaluation</div>
              <div className="text-xl font-bold text-amber-700">{a.metrics.pendingEvaluationCount}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Evaluated</div>
              <div className="text-xl font-bold text-emerald-700">{a.metrics.evaluatedCount}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Late Submissions</div>
              <div className="text-xl font-bold">{a.metrics.lateCount}</div>
            </div>
          </div>
        </Card>
      )}

      {tab === 'history' && (
        <Card title="Activity History">
          {a.activityHistory.length === 0 ? (
            <EmptyState title="No activity logged yet" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {a.activityHistory.map((log) => (
                <li key={log.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <span className="font-semibold text-slate-900">{log.action}</span>
                    <span className="ml-2 text-xs text-slate-500">by {log.actorUserId}</span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
