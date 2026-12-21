'use client';

import { BarChart3, Bell, CalendarCheck, CreditCard, Info, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ReportCardData } from '@/components/analytics/report-card';
import { useApi } from '@/components/query';
import { cx, EmptyState, ErrorState, LoadingState, Progress, Unavailable } from '@/components/ui';
import { viewerZone } from '@/lib/classes';
import { summaryPath, type ParentClassSummary } from '@/lib/parentClasses';
import {
  attendanceShares, attendanceSummary, can, isRestricted, type LinkedChild, learningSummary, notificationsSummary, type Overview, type PanelId, pct,
  progressSummary, canSeeMarks, tutorsFor,
} from '@/lib/parentDashboard';
import { formatDay } from '@/lib/student';
import { MonthCalendar, PANEL_STALE_MS } from './dashboard';
import { PanelCard } from './panel-card';
import { useParentInbox } from './academic-record';

/**
 * EDU-PAR-005: the six panels around the family, each minimized until opened. A panel's details are a component that exists
 * only while it is open, so its request starts on the first open; the query lives in the page, so the answer is kept when
 * the panel is collapsed and reused when it is opened again.
 */

export interface PanelProps { expanded: boolean; onToggle: () => void }
type ReportQuery = ReturnType<typeof import('./dashboard').useChildReportCard>;
export type NoChildLink = { label: string; status: string };

const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600">
    {children} <span aria-hidden className="ms-1">→</span>
  </Link>
);

/** A child-dependent panel for a parent with no verified child: says why, and keeps the way to link one. */
function NoChild({ what, shows, link }: { what: string; shows: string; link: NoChildLink }) {
  return (
    <EmptyState title={`${what} needs a linked child`}>
      <p>{link.status}.</p>
      <p>Once a child is linked and the guardian link is verified, this panel shows {shows} that the link shares with you. Nothing is shown before then.</p>
      <Link href="/parent/children" className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
        {link.label}
      </Link>
    </EmptyState>
  );
}

function QueryBody<T>({ query, children }: { query: { data?: T; isError: boolean; error: Error | null; refetch: () => unknown }; children: (data: T) => ReactNode }) {
  if (query.isError) return <ErrorState message={query.error?.message ?? 'Something went wrong.'} onRetry={() => void query.refetch()} />;
  if (!query.data) return <LoadingState />;
  return <>{children(query.data)}</>;
}

// ---------------------------------------------------------------- Academic progress

export function ProgressPanel({ child, report, link, ...p }: PanelProps & { child: LinkedChild | null; report: ReportQuery; link: NoChildLink }) {
  return (
    <PanelCard title="Academic progress" icon={BarChart3} summary={progressSummary(child, report.data)} {...p}>
      {!child ? (
        <NoChild what="Academic progress" shows="subject progress, completed lessons and, where shared, marks" link={link} />
      ) : !can(child, 'VIEW_PROGRESS') ? (
        <Unavailable title="Progress is not shared with you">{child.studentName}’s link does not share learning progress.</Unavailable>
      ) : (
        <QueryBody query={report}>
          {(card: ReportCardData) =>
            !card.subjects.length ? (
              <EmptyState title="No subject progress yet">No subject has lessons, set work or published results on this card yet.</EmptyState>
            ) : (
              <div className="space-y-3">
                <ul className="space-y-3">
                  {card.subjects.map((s) => (
                    <li key={s.subjectId}>
                      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate font-semibold text-slate-800">{s.subjectName}</span>
                        {s.assessmentAverage !== null && <span className="shrink-0 text-xs text-slate-600">Marks {pct(s.assessmentAverage)}</span>}
                      </div>
                      {s.completionPercentage === null ? (
                        <p className="text-xs text-slate-500">No lessons recorded yet</p>
                      ) : (
                        <Progress value={s.completionPercentage} label={`${s.subjectName} course completion`} />
                      )}
                    </li>
                  ))}
                </ul>
                {card.examinationAverage !== null && <p className="text-xs text-slate-600">Published examination average: <strong>{pct(card.examinationAverage)}</strong></p>}
                {!canSeeMarks(child) && <p className="text-xs text-slate-500">Marks are not shared with you, so only lesson completion is shown.</p>}
                {!!card.coursesWithoutSubject && <p className="text-xs text-slate-500">{card.coursesWithoutSubject} course{card.coursesWithoutSubject === 1 ? ' has' : 's have'} no subject set and {card.coursesWithoutSubject === 1 ? 'is' : 'are'} not listed here.</p>}
                <div className="flex flex-wrap gap-x-4">
                  <More href="/parent/progress">Details</More>
                  <More href="/parent/reports">Report card</More>
                </div>
              </div>
            )
          }
        </QueryBody>
      )}
    </PanelCard>
  );
}

// ---------------------------------------------------------------- Learning information

function Row({ term, detail }: { term: string; detail: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
      <dt className="text-slate-500">{term}</dt>
      <dd className="min-w-0 text-end font-semibold break-words text-slate-800">{detail}</dd>
    </div>
  );
}

/** Mounted only while the panel is open: the tutors come from the class summary, asked for on the first open and then reused. */
function LearningDetails({ child, ctx }: { child: LinkedChild; ctx: Overview }) {
  const classes = useApi<ParentClassSummary>(summaryPath(viewerZone()), { staleTime: PANEL_STALE_MS });
  const tutors = tutorsFor(child.studentId, classes.data);
  return (
    <div className="space-y-2">
      <dl className="grid gap-2 text-sm">
        <Row term="Programme" detail={ctx.selectedContext?.pathwayName ?? 'No active programme'} />
        <Row term="Active courses" detail={String(ctx.activeCourses?.length ?? 0)} />
        {!!ctx.groups?.length && <Row term="Groups" detail={ctx.groups.map((g) => g.groupName).join(', ')} />}
        <Row term="Tutors" detail={classes.isError ? 'Could not load' : !classes.data ? '…' : tutors.length ? tutors.join(', ') : 'None on recent or upcoming classes'} />
      </dl>
      {classes.isError && <button type="button" onClick={() => void classes.refetch()} className="min-h-11 text-sm font-semibold text-red-700 underline">Try again</button>}
      <More href="/parent/children">Child profile and enrolment</More>
    </div>
  );
}

export function InfoPanel({ child, overview, link, ...p }: PanelProps & { child: LinkedChild | null; overview?: Overview; link: NoChildLink }) {
  const shared = !!overview && !isRestricted(overview) ? overview : undefined;
  return (
    <PanelCard title="Learning information" icon={Info} summary={learningSummary(child, overview)} {...p}>
      {!child ? (
        <NoChild what="Learning information" shows="the programme, courses, groups and tutors" link={link} />
      ) : !shared ? (
        <Unavailable title="Enrolment details are not shared with you" />
      ) : (
        <LearningDetails child={child} ctx={shared} />
      )}
    </PanelCard>
  );
}

// ---------------------------------------------------------------- Notifications

export function NotificationsPanel({ unread, unreadFailed, inbox, ...p }: PanelProps & { unread: number | null | undefined; unreadFailed: boolean; inbox: ReturnType<typeof useParentInbox> }) {
  // A response without a list is treated as empty, never allowed to break the whole dashboard.
  const items = Array.isArray(inbox.data?.notifications) ? inbox.data.notifications : [];
  return (
    <PanelCard title="Notifications" icon={Bell} summary={notificationsSummary(unread, unreadFailed)} {...p}>
      <QueryBody query={inbox}>
        {() =>
          !items.length ? (
            <EmptyState title="No notifications yet" />
          ) : (
            <div className="space-y-1">
              <ul className="divide-y divide-slate-100">
                {items.slice(0, 4).map((n) => (
                  <li key={n.id} className="flex gap-3 py-2">
                    <span aria-hidden className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-slate-200' : 'bg-blue-600')} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                        <span className="truncate">{n.title}</span>
                        {!n.readAt && <span className="shrink-0 rounded-full bg-blue-100 px-2 text-[10px] font-bold text-blue-700">Unread</span>}
                      </p>
                      <p className="line-clamp-2 text-xs text-slate-600">{n.message}</p>
                      <p className="text-[11px] text-slate-500">{formatDay(n.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <More href="/parent/notifications">View all</More>
            </div>
          )
        }
      </QueryBody>
    </PanelCard>
  );
}

// ---------------------------------------------------------------- Attendance

export function AttendancePanel({ child, report, link, ...p }: PanelProps & { child: LinkedChild | null; report: ReportQuery; link: NoChildLink }) {
  return (
    <PanelCard title="Attendance" icon={CalendarCheck} summary={attendanceSummary(child, report.data)} {...p}>
      {!child ? (
        <NoChild what="Attendance" shows="attendance totals from marked class registers" link={link} />
      ) : !can(child, 'VIEW_ATTENDANCE') ? (
        <Unavailable title="Attendance is not shared with you" />
      ) : !can(child, 'VIEW_PROGRESS') ? (
        <Unavailable title="Attendance is shown once progress is shared too">The attendance summary comes with the report card, which needs progress sharing.</Unavailable>
      ) : (
        <QueryBody query={report}>
          {(card: ReportCardData) => {
            const a = card.attendance;
            if (!a) return <Unavailable title="Attendance is not shared with you" />;
            if (!a.totalSessions) return <EmptyState title="No classes marked yet">Attendance appears once a tutor marks a class register.</EmptyState>;
            const shares = attendanceShares(a);
            return (
              <div className="space-y-3">
                <p className="text-3xl font-bold text-slate-900">{pct(a.attendanceRate)}<span className="ms-2 text-sm font-normal text-slate-600">of {a.totalSessions} marked classes attended</span></p>
                <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${a.present} present, ${a.late} late, ${a.excused} excused, ${a.absent} absent`}>
                  {shares.map((s) => <span key={s.label} className={s.tone} style={{ width: `${s.width}%` }} />)}
                </div>
                <ul className="grid grid-cols-2 gap-1 text-xs text-slate-700">
                  <li>{a.present} present</li>
                  <li>{a.late} late</li>
                  <li>{a.excused} excused</li>
                  <li>{a.absent} absent</li>
                </ul>
                <MonthCalendar />
                <p className="text-xs text-slate-500">Totals cover every marked class so far; present and late count as attended. This calendar marks no days: day-by-day attendance is in <a href="#attendance-month" className="font-semibold text-blue-700 underline">Monthly attendance</a> below.</p>
                <More href="/parent/reports">Report card</More>
              </div>
            );
          }}
        </QueryBody>
      )}
    </PanelCard>
  );
}

// ---------------------------------------------------------------- Fees & payments, Messages (no data source: no request)

export function FeesPanel({ child, ...p }: PanelProps & { child: LinkedChild | null }) {
  // Fees follow an explicit VIEW_FEES grant, never academic access. The platform holds no fee records yet, so nothing is requested.
  const granted = can(child ?? undefined, 'VIEW_FEES');
  return (
    <PanelCard title="Fees & payments" icon={CreditCard} summary={child && !granted ? 'Not shared with you' : 'Not connected yet'} {...p}>
      <Unavailable title={child && !granted ? 'Fees are not shared with you' : 'Fee records are not connected yet'}>
        <p>The platform does not hold fee or payment records yet, so there is nothing to review or pay here. No amounts are shown or estimated.</p>
        {granted && <p>Your link for this child includes fee access; fees will appear here when fee records are connected.</p>}
      </Unavailable>
    </PanelCard>
  );
}

export function MessagesPanel(p: PanelProps) {
  return (
    <PanelCard title="Messages" icon={MessageSquare} summary="Not available yet" {...p}>
      <Unavailable title="Messaging is not available for parents yet">
        <p>The platform has no parent inbox yet, so there are no conversations to show. Updates about your children reach you as notifications.</p>
        <Link href="/parent/notifications" className="mt-2 inline-flex min-h-11 items-center font-semibold text-blue-700 underline">Open notifications</Link>
      </Unavailable>
    </PanelCard>
  );
}

export type { PanelId };
