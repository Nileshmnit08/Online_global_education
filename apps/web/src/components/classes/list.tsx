'use client';

import { CalendarCheck, CalendarClock, CalendarRange, CalendarX, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { field } from '@/components/tutor/course/shared';
import { figure, useApi } from '@/components/query';
import { Button, buttonClass, Card, cx, EmptyState, ErrorState, LoadingState, StatCard } from '@/components/ui';
import { type AdminFilters, API_BASE, type Audience, classBasePath, type ClassPage, type ClassSummary, historyError, viewerZone } from '@/lib/classes';
import { useDebounced } from '@/lib/useDebounced';
import { ClassCalendar } from './calendar';
import { ClassCard } from './shared';

type Tab = 'all' | 'today' | 'upcoming' | 'completed' | 'cancelled' | 'review';
const LABEL: Record<Tab, string> = { all: 'All History', today: 'Today', upcoming: 'Upcoming', completed: 'Completed', cancelled: 'Cancelled', review: 'Not yet marked' };
const NO_HISTORY = 'No class history is available yet. Your completed and cancelled classes will appear here.';
const EMPTY: Record<Tab, string> = {
  all: NO_HISTORY, today: 'No classes today', upcoming: 'No upcoming classes', completed: NO_HISTORY,
  cancelled: NO_HISTORY, review: 'Nothing waiting to be marked',
};

export function MyClasses({ audience, initial, nav }: { audience: Audience; initial?: Tab; nav?: ReactNode }) {
  const pathname = usePathname();
  const basePath = classBasePath(audience, pathname);
  const asked = useSearchParams().get('tab') as Tab | null;
  const first: Tab = initial ?? (audience === 'admin' ? 'all' : 'upcoming');
  const [tab, setTab] = useState<Tab>(asked && asked in LABEL ? asked : first);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [filter, setFilter] = useState({ q: '', courseId: '', tutorId: '', studentId: '', status: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const base = API_BASE[audience];
  const zone = encodeURIComponent(viewerZone());

  const summary = useApi<ClassSummary>(`${base}/summary?timezone=${zone}`, { refetchOnMount: 'always' });
  // Whatever appears on the caller's own classes, so past courses and tutors stay selectable.
  const lists = useApi<AdminFilters>(`${base}/filters`, { refetchOnMount: 'always' });
  const courses = lists.data?.courses ?? [];

  const set = (key: keyof typeof filter) => (e: { target: { value: string } }) => { setFilter({ ...filter, [key]: e.target.value }); setPage(1); };
  // The text box waits for a pause in typing; the dropdowns and dates apply at once.
  const typed = useDebounced(filter.q);
  const query = Object.entries({ ...filter, q: typed }).filter(([, v]) => v.trim()).map(([k, v]) => `&${k}=${encodeURIComponent(v.trim())}`).join('');
  const list = useApi<ClassPage>(view === 'list' ? `${base}?page=${page}&limit=20&timezone=${zone}${tab === 'all' ? '' : `&tab=${tab}`}${query}` : null, { refetchOnMount: 'always', refetchInterval: 60_000 });

  const count = (t: Tab) => summary.data ? (t === 'all' ? summary.data.total : summary.data[t]) : null;
  const tabs: Tab[] = ['upcoming', 'completed', 'cancelled', 'all', 'today', ...((summary.data?.review ?? 0) > 0 ? ['review' as const] : [])];
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.limit)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{audience === 'admin' ? 'Class management' : 'My classes'}</h1>
        <div className="flex flex-wrap gap-2">
          {audience === 'student' && (
            <Link href={`${basePath}/book`} className={buttonClass('accent')}>
              {pathname?.startsWith('/tutor/learn') ? 'Book My Class' : 'Book a class'}
            </Link>
          )}
          {audience === 'tutor' && <Link href="/tutor/classes/create" className={buttonClass('accent')}>Create class</Link>}
        </div>
      </div>
      {nav}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Class figures">
        {audience !== 'admin' && <StatCard label="Total classes" icon={CalendarRange} value={figure(summary, (s) => s.total)} />}
        {audience === 'admin' && <StatCard label="Scheduled sessions" icon={CalendarRange} value={figure(summary, (s) => s.scheduled)} />}
        <StatCard label="Today’s classes" icon={CalendarClock} value={figure(summary, (s) => s.today)} />
        {audience !== 'admin' && <StatCard label="Upcoming classes" icon={CalendarCheck} value={figure(summary, (s) => s.upcoming)} />}
        <StatCard label="Completed classes" icon={CheckCircle2} value={figure(summary, (s) => s.completed)} />
        <StatCard label="Cancelled classes" icon={CalendarX} value={figure(summary, (s) => s.cancelled)} />
      </div>
      {summary.isError && !list.isError && <ErrorState message={historyError(summary.error)} onRetry={() => void summary.refetch()} />}

      <Card>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Show as" className="flex gap-2">
              {(['list', 'calendar'] as const).map((v) => (
                <Button key={v} variant={view === v ? 'accent' : 'outline'} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'list' ? 'List' : 'Calendar'}</Button>
              ))}
            </div>
            {audience === 'admin' && <Link href="/admin/classes/new" className={buttonClass('accent')}>Schedule class</Link>}
          </div>
          {view === 'list' && (
            <div role="group" aria-label="Class lists" className="flex flex-wrap gap-2">
              {tabs.map((t) => (
                <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setPage(1); }}
                  className={cx('min-h-11 rounded-full border px-4 text-sm font-semibold', tab === t ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white hover:bg-slate-50')}>
                  {LABEL[t]}{count(t) !== null && ` (${count(t)})`}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold">Search
              <input className={field} type="search" maxLength={100} placeholder="Name, course or title" value={filter.q} onChange={set('q')} />
            </label>
            <label className="text-xs font-semibold">Course
              <select className={field} value={filter.courseId} onChange={set('courseId')}>
                <option value="">All courses</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
            {audience !== 'tutor' && (
              <label className="text-xs font-semibold">Tutor
                <select className={field} value={filter.tutorId} onChange={set('tutorId')}>
                  <option value="">All tutors</option>
                  {(lists.data?.tutors ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            {audience === 'admin' && (
              <label className="text-xs font-semibold">Student
                <select className={field} value={filter.studentId} onChange={set('studentId')}>
                  <option value="">All students</option>
                  {(lists.data?.students ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <label className="text-xs font-semibold">Status
              <select className={field} value={filter.status} onChange={set('status')}>
                <option value="">Any status</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </label>
            {view === 'list' && (
              <>
                <label className="text-xs font-semibold">From<input className={field} type="date" value={filter.from} onChange={set('from')} /></label>
                <label className="text-xs font-semibold">To<input className={field} type="date" value={filter.to} onChange={set('to')} /></label>
              </>
            )}
          </div>

          {view === 'calendar' ? <ClassCalendar audience={audience} filters={query.replace(/&(from|to)=[^&]*/g, '')} />
            : list.isError ? <ErrorState message={historyError(list.error)} onRetry={() => void list.refetch()} />
            : !list.data ? <div><LoadingState label="Loading your class history" /><p aria-hidden className="text-sm text-slate-600">Loading your class history...</p></div>
            : !list.data.items.length ? (
              <EmptyState title={query ? 'No classes match these filters' : audience === 'student' ? 'No classes booked yet. Explore available tutors and book your first learning session.' : EMPTY[tab]}>
                {!query && audience === 'student' && (
                  <Link href={`${basePath}/book`} className={buttonClass('accent')}>
                    {pathname?.startsWith('/tutor/learn') ? 'Book My Class' : 'Book a class'}
                  </Link>
                )}
              </EmptyState>
            )
            : (
              <>
                <ul aria-label={LABEL[tab]} className="space-y-2">{list.data.items.map((c) => <ClassCard key={c.id} audience={audience} item={c} />)}</ul>
                {pages > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
                    <span className="text-sm">Page {page} of {pages}</span>
                    <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
                  </div>
                )}
              </>
            )}
        </div>
      </Card>
    </div>
  );
}
