'use client';

import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  RotateCcw,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, StatCard, cx } from '@/components/ui';

interface SummaryResponse {
  totalAssignments: number;
  publishedAssignments: number;
  draftAssignments: number;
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

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  CLOSED: 'bg-amber-50 text-amber-700 border-amber-200',
  ARCHIVED: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function AdminAssignmentsDashboard() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const summaryPath = useMemo(() => {
    const p = new URLSearchParams();
    if (dueFrom) p.set('from', dueFrom);
    if (dueTo) p.set('to', dueTo);
    const qs = p.toString();
    return qs ? `/api/v1/admin/assignments/summary?${qs}` : '/api/v1/admin/assignments/summary';
  }, [dueFrom, dueTo]);

  const listPath = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('pageSize', String(pageSize));
    if (search.trim()) p.set('q', search.trim());
    if (status) p.set('status', status);
    if (submissionStatus) p.set('submissionStatus', submissionStatus);
    if (dueFrom) p.set('dueFrom', dueFrom);
    if (dueTo) p.set('dueTo', dueTo);
    return `/api/v1/admin/assignments?${p.toString()}`;
  }, [page, search, status, submissionStatus, dueFrom, dueTo]);

  const analyticsPath = useMemo(() => {
    const p = new URLSearchParams();
    if (dueFrom) p.set('from', dueFrom);
    if (dueTo) p.set('to', dueTo);
    const qs = p.toString();
    return qs ? `/api/v1/admin/assignments/analytics?${qs}` : '/api/v1/admin/assignments/analytics';
  }, [dueFrom, dueTo]);

  const summary = useApi<SummaryResponse>(summaryPath);
  const list = useApi<AssignmentListResponse>(listPath);
  const analytics = useApi<AnalyticsResponse>(analyticsPath);

  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assignment Management</h1>
          <p className="text-sm text-slate-600">
            Monitor assignments, student submissions, evaluation queues, and academic completion metrics.
          </p>
        </div>
      </div>

      {summary.isLoading ? (
        <LoadingState label="Loading assignment metrics..." />
      ) : summary.error ? (
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      ) : summary.data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <StatCard label="Total Assignments" value={summary.data.totalAssignments} icon={ClipboardList} />
          <StatCard label="Published" value={summary.data.publishedAssignments} icon={CheckCircle2} />
          <StatCard label="Drafts" value={summary.data.draftAssignments} icon={BookOpen} />
          <StatCard label="Total Submissions" value={summary.data.totalSubmissions} icon={FileCheck2} />
          <StatCard label="Pending Evaluation" value={summary.data.pendingEvaluation} icon={Clock} />
          <StatCard label="Overdue" value={summary.data.overdueAssignments} icon={AlertCircle} />
          <StatCard label="Returned" value={summary.data.returnedForCorrection} icon={RotateCcw} />
        </div>
      ) : null}

      <Card title="Assignment Directory">
        <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search assignment title or description..."
              aria-label="Search assignments"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by assignment status"
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="CLOSED">Closed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <select
            value={submissionStatus}
            onChange={(e) => {
              setSubmissionStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by submission status"
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Submission States</option>
            <option value="SUBMITTED">Has Submissions</option>
            <option value="PENDING_EVALUATION">Pending Evaluation</option>
            <option value="EVALUATED">Evaluated</option>
            <option value="RETURNED">Returned for Correction</option>
            <option value="LATE">Late Submissions</option>
            <option value="NOT_SUBMITTED">No Submissions</option>
          </select>
          <div className="flex gap-2">
            <input
              type="date"
              value={dueFrom}
              onChange={(e) => {
                setDueFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Due date from"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
            />
            <input
              type="date"
              value={dueTo}
              onChange={(e) => {
                setDueTo(e.target.value);
                setPage(1);
              }}
              aria-label="Due date to"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
            />
          </div>
        </div>

        {list.isLoading ? (
          <LoadingState label="Loading assignments..." />
        ) : list.error ? (
          <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
        ) : !list.data || list.data.items.length === 0 ? (
          <EmptyState title="No assignments found">
            Try adjusting your search or filter criteria.
          </EmptyState>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2.5 pr-4">Assignment</th>
                    <th className="py-2.5 pr-4">Course</th>
                    <th className="py-2.5 pr-4">Tutor</th>
                    <th className="py-2.5 pr-4">Due Date</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Submissions</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.data.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <Link
                          href={`/admin/assignments/${item.id}`}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {item.title}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {item.assignmentType} · Max {item.maximumMarks} marks
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {item.courseTitle ?? item.courseId}
                        {item.courseCode && (
                          <div className="text-xs text-slate-500">{item.courseCode}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">{item.tutorName}</td>
                      <td className="py-3 pr-4 text-slate-700">
                        {new Date(item.dueAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={cx(
                            'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                            STATUS_BADGE[item.status] ?? 'bg-slate-100 text-slate-700 border-slate-200',
                          )}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-700">
                        <div>Submitted: {item.submittedCount}</div>
                        <div className="text-slate-500">
                          Pending: {item.pendingEvaluationCount} · Evaluated: {item.evaluatedCount}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Link
                            href={`/admin/assignments/${item.id}`}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Details
                          </Link>
                          <Link
                            href={`/admin/assignments/${item.id}/submissions`}
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            Submissions
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span>
                Page {page} of {totalPages} ({list.data.total} assignments)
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
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Card
        title="Academic Analytics"
        action={
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <BarChart3 className="size-4" aria-hidden />
            Published & targeted assignments only
          </span>
        }
      >
        {analytics.isLoading ? (
          <LoadingState label="Computing academic analytics..." />
        ) : analytics.error ? (
          <ErrorState message={analytics.error.message} onRetry={() => void analytics.refetch()} />
        ) : !analytics.data ? null : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Submission Rate</div>
                <div className="text-xl font-bold text-slate-900">
                  {analytics.data.totals.submissionRate}%
                </div>
                <div className="text-[11px] text-slate-500">
                  {analytics.data.totals.totalHandedIn} / {analytics.data.totals.expectedSubmissions} expected
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Completion Rate (Evaluated)</div>
                <div className="text-xl font-bold text-slate-900">
                  {analytics.data.totals.completionRate}%
                </div>
                <div className="text-[11px] text-slate-500">
                  {analytics.data.totals.evaluatedCount} evaluated
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Late Submission Percentage</div>
                <div className="text-xl font-bold text-slate-900">
                  {analytics.data.totals.lateSubmissionPercentage}%
                </div>
                <div className="text-[11px] text-slate-500">
                  {analytics.data.totals.lateSubmissions} late submissions
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Pending Evaluation</div>
                <div className="text-xl font-bold text-slate-900">
                  {analytics.data.totals.pendingEvaluationCount}
                </div>
                <div className="text-[11px] text-slate-500">
                  Across {analytics.data.totals.publishedTargetedAssignments} active assignments
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="mb-2 text-sm font-bold text-slate-800">Course-wise Performance</h3>
                {analytics.data.courseBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">No published targeted course assignments.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {analytics.data.courseBreakdown.map((c) => (
                      <div key={c.courseId} className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <div>
                          <div className="font-semibold text-slate-800">{c.courseTitle}</div>
                          <div className="text-slate-500">{c.assignments} assignments · {c.expected} expected</div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold text-slate-800">{c.submissionRate}% submitted</div>
                          <div className="text-slate-500">{c.completionRate}% evaluated</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="mb-2 text-sm font-bold text-slate-800">Tutor Evaluation Workload</h3>
                {analytics.data.tutorWorkload.length === 0 ? (
                  <p className="text-xs text-slate-500">No tutor evaluation workload recorded.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {analytics.data.tutorWorkload.map((t) => (
                      <div key={t.tutorId} className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <div>
                          <div className="font-semibold text-slate-800">{t.tutorName}</div>
                          <div className="text-slate-500">{t.assignments} assignments</div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold text-amber-700">{t.pendingEvaluation} pending</div>
                          <div className="text-slate-500">{t.evaluated} evaluated</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
