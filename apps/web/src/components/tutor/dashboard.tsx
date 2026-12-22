'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity, Bell, BookOpen, CalendarCheck, CalendarClock, CalendarDays, CheckCircle2, ClipboardCheck, CircleHelp, ListChecks, Plus, Search,
  Send, UploadCloud, UserPlus, Users, BarChart3,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { ClassCard } from '@/components/classes/shared';
import { figure, Query, useApi } from '@/components/query';
import { buttonClass, CardLink, cx, EmptyState, ErrorState, LoadingState, StatCard } from '@/components/ui';
import { NOTIFICATIONS_PATH, UNREAD_COUNT_PATH } from '@/hooks/account';
import { useTutorProfile, useTutorDashboardSummary, TUTOR_COURSES, TUTOR_DASHBOARD_SUMMARY } from '@/hooks/tutor';
import { API_BASE, type ClassPage, viewerZone } from '@/lib/classes';
import type { AppNotification } from '@/lib/account';
import { useSession } from '@/lib/session';
import { rosterPath } from '@/lib/students';
import { categoryName, isVerified, studentLabel, type RosterPage, type TutorWorkspaceCourse, verificationLabel } from '@/lib/tutor';
import { type CardId, thisWeek, todoItems } from '@/lib/tutorDashboard';
import { useClassSummary } from '@/components/classes/dashboard';
import { CollapsibleCard, useCardPrefs } from './collapsible-card';
import { CommunicationCentre } from './communication-centre';
import { TutorAvatar } from './profile';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded');
const zone = () => encodeURIComponent(viewerZone());

/** Where the header search can take a tutor. It finds a part of the portal; it does not search student data. */
const DESTINATIONS: [string, string][] = [
  ['My courses', '/tutor/courses'], ['Students', '/tutor/students'], ['Assignments', '/tutor/assignments'], ['Classes', '/tutor/classes'],
  ['Availability', '/tutor/availability'], ['Messages', '/tutor/messages'], ['Notifications', '/tutor/notifications'], ['Reviews', '/tutor/reviews'],
  ['Performance', '/tutor/performance'], ['Profile', '/tutor/profile'], ['Settings', '/tutor/settings'],
];

function HeaderSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const match = q.trim() ? DESTINATIONS.find(([l]) => l.toLowerCase().includes(q.trim().toLowerCase())) : undefined;
  return (
    <form role="search" aria-label="Find a page" className="relative min-w-0 flex-1 basis-56" onSubmit={(e) => { e.preventDefault(); if (match) router.push(match[1]); }}>
      <label htmlFor="tutor-find" className="sr-only">Find a page, such as Students or Assignments</label>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
      <input
        id="tutor-find" list="tutor-find-list" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Go to… (Students, Assignments)" autoComplete="off"
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600"
      />
      <datalist id="tutor-find-list">{DESTINATIONS.map(([l]) => <option key={l} value={l} />)}</datalist>
    </form>
  );
}

function TutorHeader() {
  const { name } = useSession();
  const profile = useTutorProfile();
  const unread = useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH);
  const p = profile.data?.profile;
  const category = (profile.data?.categories ?? []).map(categoryName).find(Boolean) ?? p?.headline ?? null;
  const levels = [...new Set((profile.data?.expertise ?? []).map((x) => (x as { educationLevelName?: string | null }).educationLevelName).filter(Boolean))] as string[];
  const count = unread.data?.unreadCount ?? 0;
  return (
    <section aria-label="Welcome" className="rounded-2xl border border-indigo-200 bg-linear-to-r from-indigo-50 via-white to-violet-50 p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <TutorAvatar name={name} />
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-xl font-bold wrap-anywhere">Welcome, {name}!</h2>
          <p className="text-sm text-slate-700">{category ?? 'Your specialisation is not set yet'}{levels.length ? ` · ${levels.slice(0, 4).join(', ')}` : ''}</p>
          <p className="mt-1 text-xs font-semibold">
            {profile.isError ? <span className="text-slate-500">Verification status unavailable</span>
              : p ? <span className={isVerified(p.verificationStatus) ? 'text-emerald-700' : 'text-amber-700'}>{verificationLabel(p.verificationStatus)}</span>
              : <span className="text-slate-500">Checking verification…</span>}
          </p>
        </div>
        <HeaderSearch />
        <div className="flex gap-2">
          <Link href="/tutor/notifications" aria-label={unread.isError || !count ? 'Open notifications' : `Open notifications (${count} unread)`} className="relative flex size-11 items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50">
            <Bell className="size-5" aria-hidden />
            {count > 0 && <span aria-hidden className="absolute -top-1 -right-1 rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
          </Link>
          <Link href="/contact" aria-label="Help" className="flex size-11 items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50">
            <CircleHelp className="size-5" aria-hidden />
          </Link>
        </div>
      </div>
      <nav aria-label="Quick actions" className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/tutor/courses/new" className={cx(buttonClass('accent'), 'bg-indigo-600 hover:bg-indigo-700')}><Plus className="size-4" aria-hidden />Create Course</Link>
        <Link href="/tutor/classes" className={buttonClass('outline')}><CalendarClock className="size-4" aria-hidden />Schedule Class</Link>
        <Link href="/tutor/courses" className={buttonClass('outline')}><UploadCloud className="size-4" aria-hidden />Upload Material</Link>
        <a href="#communication-centre" className={buttonClass('outline')}><Send className="size-4" aria-hidden />Send Notification</a>
      </nav>
    </section>
  );
}

/** Five figures. Each is its own request or a shared one; loading shows …, failure shows —, and neither is ever shown as zero. */
function TutorKpis() {
  const courses = useApi<TutorWorkspaceCourse[]>(TUTOR_COURSES);
  const summary = useTutorDashboardSummary();
  const classes = useClassSummary('tutor');
  return (
    <section aria-label="Key figures" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <StatCard icon={BookOpen} label="My Courses" href="/tutor/courses" value={figure(courses, (c) => c.length)} />
      <StatCard icon={Users} label="Total Students" href="/tutor/students" value={figure(summary, (s) => s.students.total)} />
      <StatCard icon={ClipboardCheck} label="Pending Evaluations" href="/tutor/assignments" value={figure(summary, (s) => s.submissions.pendingEvaluation)} />
      <StatCard icon={CheckCircle2} label="Classes Completed" href="/tutor/classes?tab=completed" value={figure(classes, (c) => c.completed)} />
      <StatCard icon={CalendarCheck} label="Upcoming Classes" href="/tutor/classes?tab=upcoming" value={figure(classes, (c) => c.upcoming)} />
    </section>
  );
}

type Tab = 'today' | 'upcoming' | 'week';
const TABS: [Tab, string][] = [['today', 'Today'], ['upcoming', 'Upcoming'], ['week', 'This Week']];

/** Only the selected tab is requested; a tab already seen is answered from the cache. */
function TodaysClasses() {
  const [tab, setTab] = useState<Tab>('today');
  const base = API_BASE.tutor;
  const path = tab === 'today' ? `${base}?tab=today&limit=5&timezone=${zone()}` : tab === 'upcoming' ? `${base}?tab=upcoming&limit=5&timezone=${zone()}` : `${base}?tab=upcoming&limit=50&timezone=${zone()}`;
  const q = useApi<ClassPage>(path, { refetchOnMount: 'always' });
  const items = useMemo(() => (q.data ? (tab === 'week' ? thisWeek(q.data.items, Date.now()) : q.data.items) : []), [q.data, tab]);
  return (
    <section aria-label="Classes" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Today’s Classes</h2>
        <CardLink href="/tutor/classes">All classes</CardLink>
      </div>
      <div role="tablist" aria-label="Class period" className="mb-3 flex gap-1 rounded-lg bg-slate-100 p-1">
        {TABS.map(([id, label]) => (
          <button
            key={id} type="button" role="tab" id={`classes-tab-${id}`} aria-selected={tab === id} aria-controls="classes-panel" onClick={() => setTab(id)}
            className={cx('min-h-9 flex-1 rounded-md px-2 text-sm font-semibold', tab === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900')}
          >{label}</button>
        ))}
      </div>
      <div role="tabpanel" id="classes-panel" aria-labelledby={`classes-tab-${tab}`}>
        <Query query={q}>
          {() => items.length ? <ul className="space-y-2">{items.map((c) => <ClassCard key={c.id} audience="tutor" item={c} compact />)}</ul>
            : <EmptyState title={tab === 'today' ? 'No classes today' : tab === 'upcoming' ? 'No upcoming classes' : 'No classes in the next 7 days'} />}
        </Query>
      </div>
    </section>
  );
}

function TodoList() {
  const summary = useTutorDashboardSummary();
  const classes = useClassSummary('tutor');
  const unread = useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH);
  const failed = summary.isError && classes.isError;
  const loading = (summary.isPending && !summary.isError) || (classes.isPending && !classes.isError);
  const items = todoItems({
    pendingEvaluations: summary.data?.submissions.pendingEvaluation ?? null, classesToReview: classes.data?.review ?? null,
    classesToday: classes.data?.today ?? null, unread: unread.data?.unreadCount ?? null,
  });
  const someFailed = !failed && (summary.isError || classes.isError);
  return (
    <section aria-label="To do" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 text-base font-bold"><ListChecks className="size-5 text-indigo-700" aria-hidden />To Do</h2>
      {failed ? <ErrorState message="Your to-do list could not be loaded." onRetry={() => { void summary.refetch(); void classes.refetch(); }} />
        : loading && !items.length ? <LoadingState />
        : (
          <>
            {items.length ? (
              <ul className="space-y-2">
                {items.map((t) => (
                  <li key={t.key}>
                    <Link href={t.href} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm hover:border-indigo-400 hover:bg-indigo-50">
                      <span>{t.label}</span><span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{t.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : !someFailed && !loading ? <EmptyState title="You are all caught up" /> : null}
            {someFailed && <p role="status" className="mt-2 text-xs text-amber-800">Some items could not be loaded, so this list may be incomplete.</p>}
          </>
        )}
    </section>
  );
}

// ---- detail cards: each body is mounted (and so fetches) only while its card is open ---------------------------------

function CoursesBody() {
  const q = useApi<TutorWorkspaceCourse[]>(TUTOR_COURSES);
  return (
    <Query query={q}>
      {(courses) => courses.length ? (
        <>
          <ul className="space-y-2">
            {courses.slice(0, 5).map((c) => (
              <li key={c.courseId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <span className="min-w-0"><span className="block truncate font-semibold">{c.title}</span><span className="text-xs text-slate-500">{[c.subjectName, c.educationLevelName, c.status].filter(Boolean).join(' · ')}</span></span>
                <span className="text-xs text-slate-600">{c.enrolledCount} student{c.enrolledCount === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-between text-xs text-slate-600"><span>{courses.length > 5 ? `Showing 5 of ${courses.length}` : `${courses.length} course${courses.length === 1 ? '' : 's'}`}</span><CardLink href="/tutor/courses" /></div>
        </>
      ) : (
        <EmptyState title="Start sharing your expertise with students.">
          <div className="mt-3"><Link href="/tutor/courses/new" className={buttonClass('accent')}>Create Your First Course</Link></div>
        </EmptyState>
      )}
    </Query>
  );
}

const PAGE = { q: '', courseId: '', band: '' as const, attention: '' as const };
function StudentsBody() {
  const q = useApi<RosterPage>(rosterPath({ ...PAGE, sort: 'id' }, 1, 5));
  return (
    <Query query={q}>
      {(p) => p.items.length ? (
        <>
          <ul className="space-y-2">
            {p.items.map((s) => (
              <li key={s.studentId} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <span className="min-w-0 truncate font-semibold">{s.name ?? studentLabel(s.studentId)}</span>
                <span className="text-xs text-slate-600">{s.completion === null ? 'Progress not available' : `${Math.round(s.completion)}% complete`}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-between text-xs text-slate-600"><span>Showing {p.items.length} of {p.totals.students}</span><CardLink href="/tutor/students" /></div>
        </>
      ) : <EmptyState title="No students are enrolled in your courses yet" />}
    </Query>
  );
}

function PerformanceBody() {
  const q = useApi<RosterPage>(rosterPath({ ...PAGE, sort: 'attention' }, 1, 5));
  return (
    <Query query={q}>
      {(p) => (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-lg bg-slate-50 p-2"><dt className="text-xs text-slate-600">Students</dt><dd className="text-lg font-bold">{p.totals.students}</dd></div>
            <div className="rounded-lg bg-amber-50 p-2"><dt className="text-xs text-slate-600">Need attention</dt><dd className="text-lg font-bold">{p.totals.needingAttention}</dd></div>
            <div className="rounded-lg bg-indigo-50 p-2"><dt className="text-xs text-slate-600">To evaluate</dt><dd className="text-lg font-bold">{p.totals.pendingEvaluations}</dd></div>
          </dl>
          {p.items.some((s) => s.attention.length) ? (
            <ul className="mt-3 space-y-2">
              {p.items.filter((s) => s.attention.length).map((s) => (
                <li key={s.studentId} className="rounded-lg border border-amber-200 p-3 text-sm">
                  <span className="font-semibold">{s.name ?? studentLabel(s.studentId)}</span>
                  <span className="ml-2 text-xs text-amber-800">{s.attention.map((a) => a.toLowerCase()).join(', ')}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-slate-600">No student currently needs attention.</p>}
          <div className="mt-2 text-right"><CardLink href="/tutor/performance">Performance</CardLink></div>
        </>
      )}
    </Query>
  );
}

function EnrolmentsBody() {
  const summary = useTutorDashboardSummary();
  return (
    <Query query={summary}>
      {(s) => s.recentEnrolments.length ? (
        <ul className="space-y-2">
          {s.recentEnrolments.map((r) => (
            <li key={`${r.studentId}:${r.courseId}`} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
              <span className="min-w-0"><span className="font-semibold">{r.name ?? studentLabel(r.studentId)}</span> · {r.courseTitle}</span>
              <time dateTime={r.enrolledAt} className="text-xs text-slate-500">{when(r.enrolledAt)}</time>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No enrolments on your courses yet" />}
    </Query>
  );
}

function ActivityBody() {
  const summary = useTutorDashboardSummary();
  return (
    <Query query={summary}>
      {(s) => s.recentActivity.length ? (
        <ol className="space-y-2">
          {s.recentActivity.map((e) => (
            <li key={e.key} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span><span className="font-semibold">{e.kind === 'SUBMITTED' ? 'Assignment submitted' : 'Assignment evaluated'}</span> · {e.title} · {studentLabel(e.studentId)}</span>
              <time dateTime={e.at} className="text-xs text-slate-500">{when(e.at)}</time>
            </li>
          ))}
        </ol>
      ) : <EmptyState title="No teaching activity yet" />}
    </Query>
  );
}

function NotificationsBody() {
  const q = useApi<{ notifications: AppNotification[]; unreadCount: number }>(`${NOTIFICATIONS_PATH}?limit=5`);
  return (
    <Query query={q}>
      {(n) => n.notifications.length ? (
        <>
          <ul className="space-y-2">
            {n.notifications.slice(0, 5).map((x) => (
              <li key={x.id} className={cx('rounded-lg border p-3 text-sm', x.readAt ? 'border-slate-200' : 'border-indigo-300 bg-indigo-50')}>
                <p className="font-semibold">{x.title}</p><p className="text-xs wrap-anywhere text-slate-600">{x.message}</p><time dateTime={x.createdAt} className="text-[11px] text-slate-500">{when(x.createdAt)}</time>
              </li>
            ))}
          </ul>
          <div className="mt-2 text-right"><CardLink href="/tutor/notifications" /></div>
        </>
      ) : <EmptyState title="No notifications" />}
    </Query>
  );
}

function CalendarBody() {
  const q = useApi<ClassPage>(`${API_BASE.tutor}?tab=upcoming&limit=50&timezone=${zone()}`, { refetchOnMount: 'always' });
  const days = useMemo(() => {
    const byDay = new Map<string, ReturnType<typeof thisWeek>>();
    for (const c of thisWeek(q.data?.items ?? [], Date.now())) {
      const k = new Date(c.startAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
      byDay.set(k, [...(byDay.get(k) ?? []), c]);
    }
    return [...byDay];
  }, [q.data]);
  return (
    <Query query={q}>
      {() => days.length ? (
        <div className="space-y-3">
          {days.map(([day, list]) => (
            <section key={day} aria-label={day}><h3 className="mb-1 text-xs font-bold text-slate-500 uppercase">{day}</h3><ul className="space-y-2">{list.map((c) => <ClassCard key={c.id} audience="tutor" item={c} compact />)}</ul></section>
          ))}
          <div className="text-right"><CardLink href="/tutor/classes">Full schedule</CardLink></div>
        </div>
      ) : <EmptyState title="Nothing is scheduled in the next 7 days" />}
    </Query>
  );
}

interface Detail { id: CardId; title: string; icon: typeof BookOpen; summary: ReactNode; paths: string[]; body: ReactNode }

function DetailCards() {
  const { open, toggle } = useCardPrefs();
  // The collapsed one-line summaries only use answers the header and figures already asked for: they never cause a request.
  const courses = useApi<TutorWorkspaceCourse[]>(TUTOR_COURSES);
  const summary = useTutorDashboardSummary();
  const unread = useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH);
  const classes = useClassSummary('tutor');
  const n = (x: number | undefined, one: string, many = `${one}s`) => (x === undefined ? 'Open to see' : `${x} ${x === 1 ? one : many}`);
  const cards: Detail[] = [
    { id: 'courses', title: 'My Courses', icon: BookOpen, summary: courses.isError ? 'Open to retry' : n(courses.data?.length, 'course'), paths: [TUTOR_COURSES], body: <CoursesBody /> },
    { id: 'students', title: 'My Students', icon: Users, summary: summary.isError ? 'Open to retry' : n(summary.data?.students.total, 'student'), paths: [rosterPath({ ...PAGE, sort: 'id' }, 1, 5)], body: <StudentsBody /> },
    { id: 'performance', title: 'Student Performance Overview', icon: BarChart3, summary: 'Progress and who needs attention', paths: [rosterPath({ ...PAGE, sort: 'attention' }, 1, 5)], body: <PerformanceBody /> },
    { id: 'enrolments', title: 'Recent Enrolments', icon: UserPlus, summary: 'Newest students on your courses', paths: [TUTOR_DASHBOARD_SUMMARY], body: <EnrolmentsBody /> },
    { id: 'activity', title: 'Recent Teaching Activity', icon: Activity, summary: 'Latest submissions and evaluations', paths: [TUTOR_DASHBOARD_SUMMARY], body: <ActivityBody /> },
    { id: 'notifications', title: 'Notifications & Announcements', icon: Bell, summary: unread.isError ? 'Open to retry' : unread.data ? n(unread.data.unreadCount, 'unread notification') : 'Open to see', paths: [`${NOTIFICATIONS_PATH}?limit=5`], body: <NotificationsBody /> },
    { id: 'calendar', title: 'Calendar', icon: CalendarDays, summary: classes.isError ? 'Open to retry' : n(classes.data?.upcoming, 'upcoming class', 'upcoming classes'), paths: [`${API_BASE.tutor}?tab=upcoming&limit=50&timezone=${zone()}`], body: <CalendarBody /> },
  ];
  return (
    <section aria-label="Details" className="grid items-start gap-4 lg:grid-cols-2">
      {cards.map((c) => (
        <CollapsibleCard key={c.id} id={c.id} title={c.title} icon={c.icon} summary={c.summary} open={open[c.id]} onToggle={() => toggle(c.id)} refreshPaths={c.paths}>
          {c.body}
        </CollapsibleCard>
      ))}
    </section>
  );
}

export function TutorDashboardView(): ReactNode {
  return (
    <div className="space-y-4">
      <TutorHeader />
      <TutorKpis />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <TodaysClasses />
        <TodoList />
      </div>
      <div id="communication-centre" className="scroll-mt-4"><CommunicationCentre /></div>
      <DetailCards />
    </div>
  );
}
