'use client';

import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Layers,
  LayoutDashboard,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Button, buttonClass, Card, EmptyState, ErrorState, LoadingState, StatCard, Table, cx } from '@/components/ui';
import { useDebounced } from '@/lib/useDebounced';

type ExamTab =
  | 'overview'
  | 'examinations'
  | 'question-bank'
  | 'monitoring'
  | 'evaluations'
  | 'results'
  | 'settings';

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

interface QuestionBankItem {
  id: string;
  title: string;
  subjectId?: string | null;
  status?: string;
  _count?: { questions?: number };
  questions?: Array<{ id: string; prompt?: string; questionType?: string; marks?: number; status?: string }>;
}

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  COMPLETED: 'bg-blue-50 text-blue-700 border-blue-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
};

const TABS: Array<{ id: ExamTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'examinations', label: 'Examinations', icon: FileText },
  { id: 'question-bank', label: 'Question Bank', icon: Layers },
  { id: 'monitoring', label: 'Live Monitoring', icon: Radio },
  { id: 'evaluations', label: 'Evaluations', icon: ClipboardCheck },
  { id: 'results', label: 'Results & Publication', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function examDisplayStatus(item: ExaminationListItem): string {
  const now = Date.now();
  const start = Date.parse(item.startAt);
  const end = Date.parse(item.endAt);
  if (item.status === 'PUBLISHED' && Number.isFinite(start) && Number.isFinite(end)) {
    if (now >= start && now <= end) return 'In Progress';
    if (now < start) return 'Scheduled';
  }
  return item.status.charAt(0) + item.status.slice(1).toLowerCase();
}

function resultDisplayStatus(item: ExaminationListItem): string {
  if (item.publishedResultCount > 0) return 'Published';
  if (item.pendingEvaluationCount > 0) return 'Evaluation Pending';
  if (item.attemptCount > 0) return 'Ready for Publication';
  return 'Not Evaluated';
}

export function AdminExaminationsDashboard() {
  const [tab, setTab] = useState<ExamTab>('overview');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 250);
  const [status, setStatus] = useState('');
  const [resultStatus, setResultStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selectedBankId, setSelectedBankId] = useState<string | null>(null);
  const pageSize = 15;

  const summaryPath = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    const qs = p.toString();
    return qs ? `/admin/examinations/summary?${qs}` : '/admin/examinations/summary';
  }, [from, to]);

  const listPath = useMemo(() => {
    if (tab === 'question-bank' || tab === 'settings') return null;
    const p = new URLSearchParams();
    p.set('page', String(tab === 'overview' ? 1 : page));
    p.set('pageSize', String(tab === 'overview' ? 5 : pageSize));
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    if (tab === 'evaluations') {
      p.set('resultStatus', 'PENDING');
    } else if (tab === 'results') {
      if (resultStatus) p.set('resultStatus', resultStatus);
    } else {
      if (status) p.set('status', status);
      if (resultStatus) p.set('resultStatus', resultStatus);
    }
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return `/admin/examinations?${p.toString()}`;
  }, [tab, page, debouncedSearch, status, resultStatus, from, to]);

  const summary = useApi<SummaryResponse>(summaryPath, { staleTime: 30_000 });
  const list = useApi<ExaminationListResponse>(listPath, { keepPrevious: true });
  const banks = useApi<QuestionBankItem[]>(
    tab === 'question-bank' ? '/question-banks' : null,
    { staleTime: 30_000 },
  );
  const bankDetail = useApi<QuestionBankItem>(
    tab === 'question-bank' && selectedBankId ? `/question-banks/${selectedBankId}` : null,
  );

  const items = list.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / pageSize));
  const refreshing = summary.isFetching || list.isFetching || banks.isFetching;

  const upcomingItems = useMemo(
    () => items.filter((e) => e.status === 'PUBLISHED' && Date.parse(e.endAt) >= Date.now()).slice(0, 4),
    [items],
  );

  const liveItems = useMemo(
    () =>
      items.filter(
        (e) =>
          e.activeAttemptCount > 0 ||
          (e.status === 'PUBLISHED' && Date.parse(e.startAt) <= Date.now() && Date.parse(e.endAt) >= Date.now()),
      ),
    [items],
  );

  function refreshAll() {
    void Promise.all([
      summary.refetch(),
      ...(listPath ? [list.refetch()] : []),
      ...(tab === 'question-bank' ? [banks.refetch()] : []),
    ]);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Examination Management</h1>
          <p className="text-sm text-slate-600">
            Schedule examinations, monitor live attempts, and manage evaluation and result publication.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" busy={refreshing} onClick={refreshAll}>
            <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
          <Link
            href="/admin/examinations/new"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="size-4" aria-hidden />
            New Examination
          </Link>
        </div>
      </div>

      {/* 7 Navigation Tabs */}
      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist" aria-label="Examination sections">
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
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {summary.isLoading ? (
            <LoadingState label="Loading examination metrics..." />
          ) : summary.error ? (
            <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
          ) : summary.data ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <button type="button" onClick={() => setTab('examinations')} className="text-left">
                <StatCard label="Total Examinations" value={summary.data.totalExaminations} icon={FileText} />
              </button>
              <button type="button" onClick={() => { setStatus('PUBLISHED'); setTab('examinations'); }} className="text-left">
                <StatCard label="Upcoming" value={summary.data.upcomingExaminations} icon={Calendar} />
              </button>
              <button type="button" onClick={() => setTab('monitoring')} className="text-left">
                <StatCard label="In Progress (Live)" value={summary.data.activeExaminations} icon={Activity} />
              </button>
              <button type="button" onClick={() => setTab('evaluations')} className="text-left">
                <StatCard label="To Evaluate" value={summary.data.pendingEvaluation} icon={Clock} />
              </button>
              <button type="button" onClick={() => setTab('results')} className="text-left">
                <StatCard
                  label="Results Published"
                  value={summary.data.completedExaminations}
                  note={
                    summary.data.totalExaminations > 0
                      ? `${Math.round((summary.data.completedExaminations / summary.data.totalExaminations) * 100)}% of total`
                      : undefined
                  }
                  icon={CheckCircle2}
                />
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card
              title="Upcoming Examinations"
              action={
                <button
                  type="button"
                  onClick={() => setTab('examinations')}
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  View All →
                </button>
              }
            >
              {list.isLoading ? (
                <LoadingState label="Loading upcoming examinations..." />
              ) : upcomingItems.length === 0 ? (
                <EmptyState title="No upcoming scheduled examinations" />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {upcomingItems.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <Link href={`/admin/examinations/${item.id}`} className="font-semibold text-slate-900 hover:underline">
                          {item.title}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {item.courseTitle ?? 'General'} · {new Date(item.startAt).toLocaleString()}
                        </div>
                      </div>
                      <Link href={`/admin/examinations/${item.id}`} className={buttonClass('outline')}>
                        Manage
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Quick Actions">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 p-4 text-xs sm:grid-cols-3">
                <Link href="/admin/examinations/new" className="rounded-lg bg-white p-3 font-semibold text-indigo-700 hover:bg-indigo-50">
                  Create Examination
                </Link>
                <button type="button" onClick={() => setTab('question-bank')} className="rounded-lg bg-white p-3 text-left font-semibold text-indigo-700 hover:bg-indigo-50">
                  Question Bank
                </button>
                <Link href="/admin/examinations/new" className="rounded-lg bg-white p-3 font-semibold text-indigo-700 hover:bg-indigo-50">
                  Schedule Exam
                </Link>
                <button type="button" onClick={() => setTab('monitoring')} className="rounded-lg bg-white p-3 text-left font-semibold text-indigo-700 hover:bg-indigo-50">
                  Monitor Live Exam
                </button>
                <button type="button" onClick={() => setTab('evaluations')} className="rounded-lg bg-white p-3 text-left font-semibold text-indigo-700 hover:bg-indigo-50">
                  Evaluate Responses
                </button>
                <button type="button" onClick={() => setTab('results')} className="rounded-lg bg-white p-3 text-left font-semibold text-indigo-700 hover:bg-indigo-50">
                  Publish Results
                </button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* DIRECTORY / EVALUATIONS / RESULTS */}
      {(tab === 'overview' || tab === 'examinations' || tab === 'evaluations' || tab === 'results') && (
        <Card
          title={
            tab === 'evaluations'
              ? 'Submissions Awaiting Evaluation'
              : tab === 'results'
                ? 'Results & Publication'
                : 'Examination Directory'
          }
        >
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
              <option value="PUBLISHED">Published / Scheduled</option>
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
          ) : items.length === 0 ? (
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
                      <th className="py-2.5 pr-4">Course / Tutor</th>
                      <th className="py-2.5 pr-4">Date &amp; Time</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Result Status</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4">
                          <Link
                            href={`/admin/examinations/${item.id}`}
                            className="font-semibold text-indigo-700 hover:underline"
                          >
                            {item.title}
                          </Link>
                          <div className="text-xs text-slate-500">
                            {item.durationMinutes} min · {item.totalMarks} marks (pass: {item.passingMarks})
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {item.courseTitle ?? 'Unassigned'}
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
                            {examDisplayStatus(item)}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-700">
                          <div className="font-semibold">{resultDisplayStatus(item)}</div>
                          <div className="text-slate-500">
                            Pending: {item.pendingEvaluationCount} · Released: {item.publishedResultCount}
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
                              className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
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

              {tab !== 'overview' && (
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    Page {page} of {totalPages} ({list.data?.total ?? 0} examinations)
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </Button>
                    <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* TAB 3: QUESTION BANK */}
      {tab === 'question-bank' && (
        <div className="space-y-4">
          {selectedBankId && bankDetail.data && (
            <Card
              title={`Question Bank: ${bankDetail.data.title}`}
              action={<Button variant="outline" onClick={() => setSelectedBankId(null)}>Close</Button>}
            >
              {!bankDetail.data.questions?.length ? (
                <EmptyState title="No questions in this bank yet" />
              ) : (
                <Table
                  head={['Question', 'Type', 'Marks', 'Status']}
                  rows={bankDetail.data.questions.map((q) => [
                    q.prompt ?? q.id,
                    q.questionType ?? '—',
                    q.marks ?? '—',
                    q.status ?? 'ACTIVE',
                  ])}
                />
              )}
            </Card>
          )}
          <Card title="Question Banks">
            {banks.isLoading ? (
              <LoadingState label="Loading question banks..." />
            ) : banks.error ? (
              <ErrorState message={banks.error.message} onRetry={() => void banks.refetch()} />
            ) : !banks.data?.length ? (
              <EmptyState title="No question banks created yet" />
            ) : (
              <Table
                head={['Title', 'Questions', 'Status', 'Action']}
                rows={banks.data.map((b) => [
                  b.title,
                  b._count?.questions ?? b.questions?.length ?? 0,
                  b.status ?? 'ACTIVE',
                  <Button key="v" variant="outline" onClick={() => setSelectedBankId(b.id)}>
                    Inspect Questions
                  </Button>,
                ])}
              />
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: LIVE MONITORING */}
      {tab === 'monitoring' && (
        <Card title="Live Examination Monitoring">
          {list.isLoading ? (
            <LoadingState label="Loading live examinations..." />
          ) : list.error ? (
            <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
          ) : liveItems.length === 0 ? (
            <EmptyState title="No examinations are currently live" />
          ) : (
            <Table
              head={['Examination', 'Window', 'Active Attempts', 'Total Attempts', 'Monitor']}
              rows={liveItems.map((e) => [
                e.title,
                `${new Date(e.startAt).toLocaleTimeString()} – ${new Date(e.endAt).toLocaleTimeString()}`,
                e.activeAttemptCount,
                e.attemptCount,
                <Link key="m" href={`/admin/examinations/${e.id}/monitoring`} className={buttonClass('outline')}>
                  Open Live Monitor
                </Link>,
              ])}
            />
          )}
        </Card>
      )}

      {/* TAB 7: SETTINGS */}
      {tab === 'settings' && (
        <Card title="Examination Governance & Policy Defaults">
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-semibold uppercase text-slate-500">Premature Result Release</dt>
              <dd className="mt-1 font-medium text-slate-900">
                Blocked while examination is in progress (`academic.publish` required)
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-semibold uppercase text-slate-500">Examiner Marking Guidance</dt>
              <dd className="mt-1 font-medium text-slate-900">
                Stripped from student &amp; parent API responses (`AssessmentsService`)
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-semibold uppercase text-slate-500">Draft vs Released Grades</dt>
              <dd className="mt-1 font-medium text-slate-900">
                Draft grades are saved separately and require explicit release to become visible
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-semibold uppercase text-slate-500">Audit Logging</dt>
              <dd className="mt-1 font-medium text-slate-900">
                All create, publish, cancel, and result-release actions are immutably logged
              </dd>
            </div>
          </dl>
        </Card>
      )}
    </div>
  );
}
