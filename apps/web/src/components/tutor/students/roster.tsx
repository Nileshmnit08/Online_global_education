'use client';

import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Eye,
  Flag,
  GraduationCap,
  Lightbulb,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { field, Labelled } from '@/components/tutor/course/shared';
import { Button, Card, EmptyState, ErrorState, LoadingState, Progress, Table, Unavailable, cx } from '@/components/ui';
import { useRosterPage } from '@/hooks/students';
import { BAND_LABEL, dateOnly, NOT_ASSESSABLE, ROSTER_PAGE_SIZE, RULES, type ProgressBand, type RosterFilter, type StudentSort } from '@/lib/students';
import { COMPLETION_LABEL, studentLabel, type RosterItem } from '@/lib/tutor';
import { useDebounced } from '@/lib/useDebounced';

type RosterTab = 'all' | 'in-progress' | 'completed' | 'attention';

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

export function TutorStudentDashboard() {
  const [tab, setTab] = useState<RosterTab>('all');
  const [f, setF] = useState<RosterFilter>({ q: '', courseId: '', band: '', attention: '', sort: 'id' });
  const [page, setPage] = useState(1);
  const typed = useDebounced(f.q.trim(), 300);

  const effectiveFilter: RosterFilter = {
    ...f,
    q: typed,
    band: tab === 'in-progress' ? 'IN_PROGRESS' : tab === 'completed' ? 'COMPLETE' : f.band,
    attention: tab === 'attention' ? 'FLAGGED' : f.attention,
  };

  const roster = useRosterPage(effectiveFilter, page);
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
    setPage(1);
  };

  const clearFilters = () => {
    setF({ q: '', courseId: '', band: '', attention: '', sort: 'id' });
    setTab('all');
    setPage(1);
  };

  if (roster.error) return <ErrorState message={roster.error.message} onRetry={roster.retry} />;
  if (roster.loading || !data) return <LoadingState label="Loading students" />;

  const filtered = !!(typed || f.courseId || f.band || f.attention || tab !== 'all');
  const first = data.total ? (data.page - 1) * data.pageSize + 1 : 0;

  const kpis = [
    {
      key: 'total',
      label: 'Total Students',
      value: data.totals.students,
      hint: 'Unique students in your courses',
      icon: Users,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      onClick: () => switchTab('all'),
    },
    {
      key: 'courses',
      label: 'Assigned Courses',
      value: data.courses.length,
      hint: 'Active teaching courses',
      icon: BookOpen,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      onClick: () => switchTab('all'),
    },
    {
      key: 'attention',
      label: 'Needs Attention',
      value: data.totals.needingAttention,
      hint: data.totals.needingAttention > 0 ? 'Has academic indicator' : 'All students on track',
      icon: Flag,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      onClick: () => switchTab('attention'),
    },
    {
      key: 'pending',
      label: 'Pending Evaluations',
      value: data.totals.pendingEvaluations,
      hint: 'Submissions awaiting grading',
      icon: ClipboardList,
      tint: 'bg-sky-50 border-sky-200/70',
      iconTone: 'bg-sky-100 text-sky-700',
      href: '/tutor/evaluations',
    },
  ];

  const tabs: Array<{ id: RosterTab; label: string; icon: typeof Users; badge?: number }> = [
    { id: 'all', label: 'All Students', icon: Users, badge: data.totals.students },
    { id: 'in-progress', label: 'In Progress', icon: BookOpen },
    { id: 'completed', label: 'Completed', icon: CheckCircle2 },
    { id: 'attention', label: 'Needs Attention', icon: Flag, badge: data.totals.needingAttention },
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
              Monitor students enrolled in your assigned courses, track progress, and review academic indicators.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Course-scoped access · Privacy enforced
          </span>
          <Button variant="outline" onClick={roster.retry}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Student figures">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          const cardBody = (
            <>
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
            </>
          );
          return kpi.href ? (
            <Link
              key={kpi.key}
              href={kpi.href}
              className={cx('flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:shadow-sm', kpi.tint)}
            >
              {cardBody}
            </Link>
          ) : (
            <button
              key={kpi.key}
              type="button"
              onClick={kpi.onClick}
              className={cx('flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:shadow-sm', kpi.tint)}
            >
              {cardBody}
            </button>
          );
        })}
      </div>

      {/* Navigation Tabs */}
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
                    item.id === 'attention' && item.badge > 0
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

      {/* Main Directory */}
      {!data.totals.students ? (
        <EmptyState title="No students are enrolled in your courses yet">
          Students appear here once they enrol in a course linked to your teaching profile.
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
              f={effectiveFilter}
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
              Tutors see a student’s name, enrolment date and lesson progress on the courses assigned to them, and no contact details, photo or grade level. Learning progress and attention indicators cover your courses only.
            </p>
          </div>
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
              An indicator is a prompt to look at a student’s work, never a judgement of the student. Open a student profile to inspect their progress, assignments, and examination evidence.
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
    </div>
  );
}
