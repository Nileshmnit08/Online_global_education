'use client';

import { BarChart3, BookOpen, Bell, CalendarCheck, CalendarDays, GraduationCap, House, Settings, UserRound, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Avatar } from '@/components/account/StudentProfileCard';
import { type ReportCardData, reportCardPath } from '@/components/analytics/report-card';
import { AssignmentOverview } from '@/components/parent/assignment-overview';
import { ClassOverview } from '@/components/parent/class-overview';
import { useApi } from '@/components/query';
import { Brand, cx, EmptyState, Unavailable } from '@/components/ui';
import { UNREAD_COUNT_PATH } from '@/hooks/account';
import { countAssignments, type ParentAssignments } from '@/lib/parentAssignments';
import {
  monthGrid, can, type CalendarSection, isNotIntegrated, isRestricted, type LinkedChild, type Overview, pct,
} from '@/lib/parentDashboard';
import { formatDay } from '@/lib/student';

/**
 * The dashboard's own look: light blue and white, with the platform's blue for actions. Set on this page only, so the
 * rest of the parent portal keeps its accent (EDU-PAR-002; whether the whole portal turns blue is the owner's call).
 */
export const DASHBOARD_THEME = { '--accent': '#2563eb', '--accent-soft': '#eff6ff' } as CSSProperties;

/**
 * What a whole card does when clicked (EDU-PAR-003-FIX-01): open an existing page, or open an explanation when the
 * feature does not exist yet. `hint` says what happens, for screen readers.
 */
export type CardOpen = { href: string; hint: string } | { explain: Explanation; hint: string };

/**
 * A dashboard card: a titled white panel with a soft blue edge. Its title is the section's heading.
 * With `open`, the whole card is clickable: the title is the one link or button, and its overlay stretches over the
 * card (no nested clickable elements); the card's own links and buttons sit above that overlay and keep working.
 */
export function DashCard({ title, icon: Icon, action, children, className, open }: { title: string; icon: LucideIcon; action?: ReactNode; children: ReactNode; className?: string; open?: CardOpen }) {
  const hintId = useId();
  const [explaining, setExplaining] = useState(false);
  const overlay =
    'outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[""] focus-visible:after:ring-2 focus-visible:after:ring-blue-600 focus-visible:after:ring-offset-2';
  const label = (
    <>
      <Icon className="size-4" aria-hidden />
      {title}
    </>
  );
  return (
    <section
      className={cx(
        'relative flex min-w-0 flex-col rounded-2xl border border-blue-100 bg-white/95 p-4 shadow-[0_8px_24px_-12px_rgba(37,99,235,0.25)] sm:p-5',
        open && 'cursor-pointer transition duration-150 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-[0_14px_30px_-12px_rgba(37,99,235,0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-3 py-1 text-sm font-semibold text-white">
          {!open ? (
            label
          ) : 'href' in open ? (
            <Link href={open.href} aria-describedby={hintId} className={cx('inline-flex items-center gap-2', overlay)}>{label}</Link>
          ) : (
            <button type="button" aria-haspopup="dialog" aria-describedby={hintId} onClick={() => setExplaining(true)} className={cx('inline-flex cursor-pointer items-center gap-2', overlay)}>{label}</button>
          )}
        </h2>
        {action && <div className="relative z-10">{action}</div>}
      </div>
      {open && <span id={hintId} className="sr-only">{open.hint}</span>}
      {/* The card's own controls stay clickable above the overlay. */}
      <div className="flex-1 [&_a]:relative [&_a]:z-10 [&_button]:relative [&_button]:z-10 [&_select]:relative [&_select]:z-10">{children}</div>
      {open && 'explain' in open && explaining && <ExplainDrawer {...open.explain} onClose={() => setExplaining(false)} />}
    </section>
  );
}

/** An honest explanation of a module that has no page yet, with only real onward links. */
export type Explanation = { title: string; body: ReactNode; actions?: { href: string; label: string }[] };

/**
 * A side drawer on the native modal dialog: focus moves into it and stays there, Escape and the Close button close
 * it, and focus returns to the card. It is mounted only while open, so it holds no listeners otherwise.
 */
function ExplainDrawer({ title, body, actions = [], onClose }: Explanation & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      aria-labelledby={titleId}
      className="m-0 ms-auto h-dvh max-h-none w-[min(26rem,100vw)] max-w-none cursor-auto bg-white p-0 text-start shadow-2xl backdrop:bg-slate-900/40"
    >
      <div className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-lg font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            Close
          </button>
        </div>
        <div className="space-y-3 text-sm leading-relaxed text-slate-700">{body}</div>
        {!!actions.length && (
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {a.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">
      {children} <span aria-hidden className="ms-1">→</span>
    </Link>
  );
}

/** The header: who is signed in, whose parent they are, the child picker and the four quick links. */
export function ParentHeader({ greeting, parentOf, name, picker, unread, className }: { greeting: string; parentOf: string; name: string; picker: ReactNode; unread: number | null; className?: string }) {
  const links: { href: string; label: string; icon: LucideIcon; current?: boolean; badge?: number | null }[] = [
    { href: '/parent/dashboard', label: 'Overview', icon: House, current: true },
    { href: '/parent/children', label: 'Child profile', icon: UserRound },
    { href: '/parent/notifications', label: 'Notifications', icon: Bell },
    { href: '/parent/settings', label: 'Settings', icon: Settings },
  ];
  return (
    <section aria-label="Welcome" className={cx('rounded-3xl border border-blue-100 bg-white p-4 shadow-[0_16px_40px_-18px_rgba(37,99,235,0.45)] sm:p-5', className)}>
      {/* EDU-PAR-003: the reference's top card: the platform's own brand, the dashboard name and the bell. */}
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Brand href="/parent/dashboard" />
          <p className="mt-0.5 ps-10 text-xs font-semibold text-slate-600">Parent dashboard</p>
        </div>
        <Link
          href="/parent/notifications"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-xl text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Bell className="size-6" aria-hidden />
          {!!unread && <span className="absolute end-1 top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
        </Link>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex min-w-0 items-center gap-3 rounded-2xl bg-gradient-to-br from-blue-50 to-sky-50 p-3">
          <Avatar name={name} />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 sm:text-xl">{greeting}</h2>
            {parentOf && <p className="text-sm text-blue-800">{parentOf}</p>}
            {picker}
          </div>
        </div>
        <nav aria-label="Quick navigation" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {links.map(({ href, label, icon: Icon, current, badge }) => (
            <Link
              key={href}
              href={href}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
                current ? 'border-blue-600 bg-blue-600 text-white shadow-md' : 'border-blue-100 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50',
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
              {!!badge && (
                <span className="absolute end-2 top-1.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                  {badge > 99 ? '99+' : badge}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}

/** Shared queries: the same keys the shell and the other parent pages use, so nothing is asked twice. */
export function useUnreadCount() {
  return useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH);
}

/** How long a panel's answer is reused (EDU-PAR-005): reopening a panel, or a section that reads the same data, does not ask again. */
export const PANEL_STALE_MS = 120_000;

export function useChildReportCard(child: LinkedChild, enabled = true) {
  // The API refuses a report card without VIEW_PROGRESS, so it is not asked for. EDU-PAR-005: nor before it is needed.
  return useApi<ReportCardData>(enabled && can(child, 'VIEW_PROGRESS') ? reportCardPath.parent(child.studentId) : null, { staleTime: PANEL_STALE_MS });
}

type CardQuery = ReturnType<typeof useChildReportCard>;

function Stat({ icon: Icon, label, value, note, href }: { icon: LucideIcon; label: string; value: ReactNode; note?: string; href: string }) {
  return (
    <Link href={href} className="flex min-w-0 items-center gap-3 rounded-2xl border border-blue-100 bg-white p-3 shadow-sm hover:border-blue-300 hover:shadow-md">
      <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Icon className="size-5" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-xl font-bold text-slate-900">{value}</span>
        <span className="block text-xs text-slate-600">{label}</span>
        <span className="block min-h-[16px] truncate text-[11px] text-slate-500">{note}</span>
      </span>
    </Link>
  );
}

/** The selected child at a glance: who they are, and four figures from the records. */
export function ChildSummary({ child, overview, report, assignments }: { child: LinkedChild; overview?: Overview; report: CardQuery; assignments: { data?: ParentAssignments; isError: boolean } }) {
  const ctx = overview && !isRestricted(overview) ? overview : undefined;
  const fromCard = (pick: (c: ReportCardData) => number | null | undefined, unshared: string): { value: string; note?: string } => {
    if (!can(child, 'VIEW_PROGRESS')) return { value: '—', note: unshared };
    if (report.isError) return { value: '—', note: 'Could not load' };
    if (!report.data) return { value: '…' };
    const v = pick(report.data);
    return v === null || v === undefined ? { value: '—', note: 'Not recorded yet' } : { value: pct(v) };
  };
  const completion = fromCard((c) => c.courseCompletionPercentage, 'Progress not shared');
  const attendance = !can(child, 'VIEW_ATTENDANCE')
    ? { value: '—', note: 'Not shared with you' }
    : fromCard((c) => (c.attendance && c.attendance.totalSessions ? c.attendance.attendanceRate : null), 'Needs progress sharing');
  const childAssignments = assignments.data?.items.filter((a) => a.studentId === child.studentId) ?? [];
  const pending = !can(child, 'VIEW_ASSIGNMENTS')
    ? { value: '—', note: 'Not shared with you' }
    : assignments.isError
      ? { value: '—', note: 'Could not load' }
      : !assignments.data
        ? { value: '…' }
        : { value: String(countAssignments(childAssignments).pending), note: countAssignments(childAssignments).overdue ? `${countAssignments(childAssignments).overdue} overdue` : undefined };
  const courses = ctx?.activeCourses ? { value: String(ctx.activeCourses.length) } : { value: '—', note: 'Not shared with you' };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section aria-label="Selected child" className="flex items-center gap-4 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-sky-400 text-white">
          <GraduationCap className="size-7" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold text-slate-900">{child.studentName}</h3>
          <p className="truncate text-sm text-slate-600">{ctx?.selectedContext?.pathwayName ?? 'No active programme shared'}</p>
          <MoreLink href="/parent/children">Child profile</MoreLink>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 lg:col-span-2 xl:grid-cols-4">
        <Stat icon={BarChart3} label="Course completion" href="/parent/progress" {...completion} />
        <Stat icon={CalendarCheck} label="Attendance rate" href="/parent/reports" {...attendance} />
        <Stat icon={BookOpen} label="Pending assignments" href="/parent/assignments" {...pending} />
        <Stat icon={GraduationCap} label="Active courses" href="/parent/children" {...courses} />
      </div>
    </div>
  );
}

/**
 * The current month, today ringed (EDU-PAR-003, as in the reference). It marks no attendance: the platform gives parents
 * totals, not days, so no day is ever shown as present or absent.
 */
export function MonthCalendar({ today = new Date() }: { today?: Date }) {
  const { label, cells } = monthGrid(today);
  return (
    <figure className="rounded-xl border border-blue-100 bg-blue-50/40 p-2">
      <figcaption className="mb-1 text-center text-xs font-bold text-slate-700">{label}</figcaption>
      <table className="w-full table-fixed text-center text-[11px]" aria-label={`${label} calendar, no days marked`}>
        <thead>
          <tr>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <th key={i} scope="col" className="font-semibold text-slate-500">{d}</th>)}</tr>
        </thead>
        <tbody>
          {cells.map((week, w) => (
            <tr key={w}>
              {week.map((day, i) => (
                <td key={i} className="py-0.5">
                  {day && <span className={cx('inline-flex size-6 items-center justify-center rounded-full', day.today ? 'bg-blue-600 font-bold text-white' : 'text-slate-700')} aria-current={day.today ? 'date' : undefined}>{day.n}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function UpcomingCard({ section }: { section?: CalendarSection }) {
  const events = section && !isRestricted(section) && !isNotIntegrated(section) ? (section.events ?? []) : null;
  return (
    <DashCard title="Upcoming activities" icon={CalendarDays} open={{ href: '/parent/live-classes', hint: 'Opens your children’s class schedule.' }} action={<MoreLink href="/parent/live-classes">Classes</MoreLink>}>
      {isRestricted(section) ? (
        <Unavailable title="Not shared with you" />
      ) : !events ? (
        <Unavailable />
      ) : !events.length ? (
        <EmptyState title="No upcoming activities" />
      ) : (
        <ul className="space-y-2">
          {events.slice(0, 4).map((e) => (
            <li key={e.id} className="flex items-center gap-3 rounded-xl bg-blue-50/60 p-2 text-sm">
              <span className="rounded-lg bg-white px-2 py-1 text-xs font-bold text-blue-700 shadow-sm">{formatDay(e.startDatetime)}</span>
              <span className="min-w-0 truncate font-medium text-slate-800">{e.title}</span>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}

export { AssignmentOverview, ClassOverview };
