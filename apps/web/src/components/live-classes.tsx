'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarClock, CheckCircle2, Clock, Plus, Radio, Search, Video } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ConfirmButton, Problem } from '@/components/admin-courses/shared';
import { figure, useApi } from '@/components/query';
import { Button, buttonClass, Card, cx, EmptyState, ErrorState, LoadingState, StatCard } from '@/components/ui';
import { api } from '@/lib/api';
import {
  API_BASE,
  type ClassItem,
  type ClassPage,
  type ClassSummary,
  dateTimeRange,
  durationOf,
  viewerZone,
} from '@/lib/classes';
import { withWho } from './classes/shared';

type Audience = 'student' | 'tutor' | 'admin';
type FilterTab = 'all' | 'upcoming' | 'ongoing' | 'completed' | 'cancelled';

const COPY: Record<Audience, { about: string; today: string; link: [string, string] }> = {
  student: {
    about: 'You will be able to join your tutor in an online classroom inside the platform.',
    today: 'Scheduled classes are separate and are managed under My Classes.',
    link: ['/student/classes', 'Go to My Classes'],
  },
  tutor: {
    about: 'Live teaching and a virtual classroom will be introduced in a future release.',
    today: 'Scheduling classes is separate and is managed under Class Schedule.',
    link: ['/tutor/classes', 'Go to Class Schedule'],
  },
  admin: {
    about: 'Planned feature: live teaching in a virtual classroom. There are no live sessions, figures or settings to manage.',
    today: 'Scheduled classes are separate and are managed under Classes.',
    link: ['/admin/classes', 'Go to Classes'],
  },
};

export function LiveClassesSoon({ audience }: { audience: Audience }) {
  const { about, today, link } = COPY[audience];
  return (
    <Card>
      <div className="mx-auto flex max-w-xl flex-col items-center gap-3 px-2 py-8 text-center sm:py-12">
        <span className="rounded-full bg-(--accent-soft) p-5 text-(--accent)">
          <Radio className="size-10" aria-hidden />
        </span>
        <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">Coming soon</span>
        <h2 className="text-xl font-bold sm:text-2xl">Live Classes Are Coming Soon</h2>
        <p className="text-slate-700">This feature is planned for a future release. We’re working to bring interactive online classes to the platform.</p>
        <p className="text-sm text-slate-600">{about}</p>
        <p className="text-sm text-slate-600">{today}</p>
        <Link href={link[0]} className={buttonClass('outline')}>{link[1]}</Link>
      </div>
    </Card>
  );
}

function liveStatusMeta(item: ClassItem, nowMs = Date.now()): { label: string; tone: string } {
  if (item.status === 'CANCELLED') return { label: 'Cancelled', tone: 'bg-red-50 text-red-800 border-red-200' };
  if (item.status === 'COMPLETED') return { label: 'Completed', tone: 'bg-slate-100 text-slate-700 border-slate-200' };
  if (item.joinBlocked) return { label: 'Not Available', tone: 'bg-slate-100 text-slate-700 border-slate-200' };
  if (item.inProgress) return { label: 'Live', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  const startMs = Date.parse(item.startAt);
  if (Number.isFinite(startMs) && startMs - nowMs <= 15 * 60_000 && Date.parse(item.endAt) > nowMs) {
    return { label: 'Starting Soon', tone: 'bg-amber-50 text-amber-900 border-amber-200' };
  }
  return { label: 'Scheduled', tone: 'bg-blue-50 text-blue-800 border-blue-200' };
}

export function LiveClassesHub({ audience }: { audience: 'tutor' | 'student' }) {
  const base = API_BASE[audience];
  const zone = encodeURIComponent(viewerZone());
  const client = useQueryClient();

  const [tab, setTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [feedback, setFeedback] = useState('');

  const summary = useApi<ClassSummary>(`${base}/summary?timezone=${zone}`, { refetchOnMount: 'always', refetchInterval: 60_000 });

  const backendTab = tab === 'upcoming' || tab === 'completed' || tab === 'cancelled' ? `&tab=${tab}` : tab === 'ongoing' ? '&tab=today' : '';
  const queryParts = [
    `page=1&limit=50&timezone=${zone}`,
    backendTab,
    search.trim() ? `&q=${encodeURIComponent(search.trim())}` : '',
    fromDate ? `&from=${encodeURIComponent(fromDate)}` : '',
    toDate ? `&to=${encodeURIComponent(toDate)}` : '',
  ].join('');

  const list = useApi<ClassPage>(`${base}?${queryParts}`, { refetchOnMount: 'always', refetchInterval: 30_000 });

  const completeClass = useMutation({
    mutationFn: (classId: string) => api(`${base}/${classId}/complete`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      setFeedback('Class session marked as completed.');
      void client.invalidateQueries();
    },
  });

  const items = useMemo(() => {
    const raw = list.data?.items ?? [];
    if (tab === 'ongoing') return raw.filter((c) => c.inProgress);
    return raw;
  }, [list.data?.items, tab]);

  const ongoingCount = useMemo(
    () => (list.data ? list.data.items.filter((c) => c.inProgress).length : summary.data?.next?.inProgress ? 1 : 0),
    [list.data, summary.data],
  );

  const tabs: { id: FilterTab; label: string }[] = [
    { id: 'all', label: 'All Classes' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'ongoing', label: 'Ongoing' },
    { id: 'completed', label: 'Completed' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Live Classes</h1>
          <p className="text-sm text-slate-600">
            {audience === 'tutor'
              ? 'Manage scheduled sessions, launch your classroom link, and conduct live classes.'
              : 'View your scheduled classes, classroom availability, and join when your session opens.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {audience === 'tutor' ? (
            <Link href="/tutor/classes/create" className={buttonClass('accent')}>
              <Plus className="size-4" aria-hidden /> Schedule Class
            </Link>
          ) : (
            <Link href="/student/classes/book" className={buttonClass('accent')}>
              <Plus className="size-4" aria-hidden /> Book a Class
            </Link>
          )}
          <Link href={`/${audience}/classes`} className={buttonClass('outline')}>
            {audience === 'tutor' ? 'Class Schedule' : 'My Classes'}
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={CalendarClock} label="Today’s Classes" href={`/${audience}/classes?tab=today`} value={figure(summary, (d) => d.today)} />
        <StatCard icon={CalendarCheck} label="Upcoming Classes" href={`/${audience}/classes?tab=upcoming`} value={figure(summary, (d) => d.upcoming)} />
        <StatCard
          icon={Radio}
          label="Ongoing Classes"
          value={list.isError && summary.isError ? '—' : !list.data && !summary.data ? '…' : String(ongoingCount)}
        />
        <StatCard icon={CheckCircle2} label="Completed Classes" href={`/${audience}/classes?tab=completed`} value={figure(summary, (d) => d.completed)} />
      </div>

      <Card>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3" role="tablist" aria-label="Filter live classes by status">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cx(
                  'min-h-9 rounded-full px-3 text-sm font-semibold transition-colors',
                  tab === t.id ? 'bg-(--accent) text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <label className="relative block">
              <span className="sr-only">Search classes</span>
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by class title, course, or participant…"
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pe-3 ps-9 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span>From</span>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal text-slate-800" />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span>To</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal text-slate-800" />
            </label>
          </div>
        </div>
      </Card>

      {feedback && (
        <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
          {feedback}
        </p>
      )}
      <Problem error={completeClass.error} />

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Classroom sessions launch via the class’s authorized meeting link when open (15 minutes before start). Built-in WebRTC video/audio is not configured in this environment.
      </p>

      {list.isError ? (
        <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <LoadingState label="Loading live classes" />
      ) : items.length === 0 ? (
        <EmptyState title={tab === 'ongoing' ? 'No ongoing classes right now' : 'No classes found'}>
          <p className="mt-1 text-sm text-slate-600">
            {audience === 'tutor'
              ? 'Schedule a class or adjust your status/date filters to view sessions.'
              : 'Book a class with a tutor or adjust your filters to see scheduled sessions.'}
          </p>
          <div className="mt-3">
            <Link href={audience === 'tutor' ? '/tutor/classes/create' : '/student/classes/book'} className={buttonClass('accent')}>
              {audience === 'tutor' ? 'Schedule Class' : 'Book a Class'}
            </Link>
          </div>
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((c) => {
            const status = liveStatusMeta(c);
            const detailHref = `/${audience}/classes/${c.id}`;
            const duration = durationOf(c);
            return (
              <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">{c.title}</h2>
                      <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold', status.tone)}>
                        {status.label === 'Live' && <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden />}
                        {status.label}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-700">
                      {c.courseTitle ?? 'General Session'} · {withWho(audience, c)}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden />
                        {dateTimeRange(c.startAt, c.endAt)} · {duration} min
                      </span>
                    </p>
                    {c.status === 'SCHEDULED' && (
                      <p className="text-xs text-slate-500">
                        {c.joinBlocked
                          ? 'Classroom access is not available for this session.'
                          : c.hasMeetingLink
                            ? c.canJoin
                              ? 'Classroom is open to join now.'
                              : 'Waiting for classroom window — opens 15 minutes before start.'
                            : audience === 'tutor'
                              ? 'Add a classroom meeting link in class details before starting.'
                              : 'Classroom link has not been added by the tutor yet.'}
                      </p>
                    )}
                    {c.cancellationReason && (
                      <p className="text-xs text-red-700">Reason: {c.cancellationReason}</p>
                    )}
                  </div>

                  <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                    {c.canJoin && c.meetingUrl && (
                      <a
                        href={c.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClass('accent')}
                        aria-label={`Join classroom: ${c.title}`}
                      >
                        <Video className="size-4" aria-hidden />
                        {audience === 'tutor' && !c.inProgress ? 'Start / Join Classroom' : 'Join Classroom'}
                      </a>
                    )}
                    {audience === 'tutor' && c.canComplete && (
                      <ConfirmButton
                        label="End Class"
                        question={`Mark "${c.title}" as completed?`}
                        keep="Keep open"
                        busy={completeClass.isPending}
                        onConfirm={() => completeClass.mutate(c.id)}
                      />
                    )}
                    <Link href={detailHref} className={buttonClass('outline')}>
                      View Details
                    </Link>
                    {c.canReschedule && (
                      <Link href={`${detailHref}?do=reschedule`} className={buttonClass('outline')}>
                        Reschedule
                      </Link>
                    )}
                    {c.canCancel && (
                      <Link href={`${detailHref}?do=cancel`} className={buttonClass('outline')}>
                        Cancel
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
