'use client';

import {
  Activity,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Plus,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, StatCard, cx } from '@/components/ui';

interface SummaryResponse {
  totalExaminations: number;
  publishedExaminations: number;
  draftExaminations: number;
  upcomingExaminations: number;
  activeExaminations: number;
  completedExaminations: number;
  pendingEvaluation: number;
  resultsAwaitingRelease: number;
}

interface ExaminationListItem {
  id: string;
  title: string;
  status: string;
  courseId: string | null;
  courseTitle: string | null;
  courseCode: string | null;
  tutorId: string;
  tutorName: string;
  durationMinutes: number;
  startAt: string;
  endAt: string;
  totalMarks: number;
  passingMarks: number;
  attemptCount: number;
  activeAttemptCount: number;
  pendingEvaluationCount: number;
  publishedResultCount: number;
}

interface ExaminationListResponse {
  items: ExaminationListItem[];
  total: number;
  page: number;
  pageSize: number;
}

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  COMPLETED: 'bg-blue-50 text-blue-700 border-blue-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function AdminExaminationsDashboard() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [resultStatus, setResultStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const summaryPath = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    const qs = p.toString();
    return qs ? `/api/v1/admin/examinations/summary?${qs}` : '/api/v1/admin/examinations/summary';
  }, [from, to]);

  const listPath = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('pageSize', String(pageSize));
    if (search.trim()) p.set('q', search.trim());
    if (status) p.set('status', status);
    if (resultStatus) p.set('resultStatus', resultStatus);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return `/api/v1/admin/examinations?${p.toString()}`;
  }, [page, search, status, resultStatus, from, to]);

  const summary = useApi<SummaryResponse>(summaryPath);
  const list = useApi<ExaminationListResponse>(listPath);
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Examination Management</h1>
          <p className="text-sm text-slate-600">
            Schedule examinations, monitor live attempts, and govern authorized result publication.
          </p>
        </div>
        <Link
          href="/admin/examinations/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="size-4" aria-hidden />
          New Examination
        </Link>
      </div>

      {summary.isLoading ? (
        <LoadingState label="Loading examination metrics..." />
      ) : summary.error ? (
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      ) : summary.data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Examinations" value={summary.data.totalExaminations} icon={FileText} />
          <StatCard label="Published" value={summary.data.publishedExaminations} icon={CheckCircle2} />
          <StatCard label="Drafts" value={summary.data.draftExaminations} icon={BookOpen} />
          <StatCard label="Upcoming" value={summary.data.upcomingExaminations} icon={Calendar} />
          <StatCard label="Active Now" value={summary.data.activeExaminations} icon={Activity} />
          <StatCard label="Completed" value={summary.data.completedExaminations} icon={Award} />
          <StatCard label="Pending Evaluation" value={summary.data.pendingEvaluation} icon={Clock} />
          <StatCard label="Awaiting Release" value={summary.data.resultsAwaitingRelease} icon={CheckCircle2} />
        </div>
      ) : null}

      <Card title="Examination Directory">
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
              placeholder="Search examination title or description..."
              aria-label="Search examinations"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by exam status"
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <select
            value={resultStatus}
            onChange={(e) => {
              setResultStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by result status"
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Result States</option>
            <option value="PENDING">Pending Evaluation</option>
            <option value="EVALUATED">Evaluated (Draft)</option>
            <option value="PUBLISHED">Released</option>
          </select>
          <div className="flex gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Start date from"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              aria-label="Start date to"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
            />
          </div>
        </div>

        {list.isLoading ? (
          <LoadingState label="Loading examinations..." />
        ) : list.error ? (
          <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
        ) : !list.data || list.data.items.length === 0 ? (
          <EmptyState title="No examinations found">
            Try adjusting your filters or create a new examination.
          </EmptyState>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2.5 pr-4">Examination</th>
                    <th className="py-2.5 pr-4">Course</th>
                    <th className="py-2.5 pr-4">Window</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Attempts & Results</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.data.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <Link
                          href={`/admin/examinations/${item.id}`}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {item.title}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {item.durationMinutes} min · {item.totalMarks} marks (pass: {item.passingMarks})
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {item.courseTitle ?? item.courseId ?? 'Unassigned'}
                        <div className="text-xs text-slate-500">By {item.tutorName}</div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-700">
                        <div>{new Date(item.startAt).toLocaleString()}</div>
                        <div className="text-slate-500">to {new Date(item.endAt).toLocaleString()}</div>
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
                        <div>
                          Total: {item.attemptCount} · Active: {item.activeAttemptCount}
                        </div>
                        <div className="text-slate-500">
                          Pending eval: {item.pendingEvaluationCount} · Released: {item.publishedResultCount}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Link
                            href={`/admin/examinations/${item.id}/monitoring`}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Monitor
                          </Link>
                          <Link
                            href={`/admin/examinations/${item.id}/results`}
                            className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            Results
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
                Page {page} of {totalPages} ({list.data.total} examinations)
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
    </div>
  );
}
