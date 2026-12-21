'use client';

import { BookOpenCheck, CalendarRange, ChevronLeft, ChevronRight, FlaskConical, GraduationCap, Megaphone, MessageSquareQuote, TrendingDown, TrendingUp } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { CATEGORY, type ReportCardData } from '@/components/analytics/report-card';
import { useApi } from '@/components/query';
import { cx, EmptyState, ErrorState, LoadingState, Progress, Unavailable } from '@/components/ui';
import { NOTIFICATIONS_PATH } from '@/hooks/account';
import type { AppNotification } from '@/lib/account';
import { viewerZone } from '@/lib/classes';
import {
  academicRecordPath, type AttendanceDay, improvementOf, isTestText, MARK_LABEL, MARK_TONE, monthKey, monthLabel, monthlyAttendancePath, type ParentAcademicRecord,
  type ParentMonthlyAttendance, resultsBySubject, shiftMonth, weeksOf,
} from '@/lib/parentAcademic';
import { can, type LinkedChild, pct } from '@/lib/parentDashboard';
import { formatDay } from '@/lib/student';

/**
 * EDU-PAR-004: the dashboard's detail sections for one linked child: test-data notice, subject summary, month of
 * attendance, examination results, tutor feedback and announcements. Every figure comes from the parent APIs; a
 * section the link does not share says so instead of showing anything.
 */

function Section({ id, title, icon: Icon, children, action }: { id: string; title: string; icon: typeof GraduationCap; children: ReactNode; action?: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="min-w-0 scroll-mt-20 rounded-2xl border border-blue-100 bg-white/95 p-4 shadow-[0_8px_24px_-12px_rgba(37,99,235,0.25)] sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-3 py-1 text-sm font-semibold text-white">
          <Icon className="size-4" aria-hidden />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function TestTag() {
  return <span className="ms-1 inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">Test</span>;
}

/** Shown whenever any record on the page is demonstration data, so it is never mistaken for an official record. */
export function TestDataBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div role="note" data-testid="test-data-banner" className="flex items-start gap-3 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
      <FlaskConical className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p>
        <strong className="font-bold">TEST DATA.</strong> Some records shown for this child are demonstration data, marked <strong>[TEST]</strong>. They are not
        official results or attendance and were added only to test the parent dashboard.
      </p>
    </div>
  );
}

export function useMonthlyAttendance(child: LinkedChild, month: string) {
  return useApi<ParentMonthlyAttendance>(can(child, 'VIEW_ATTENDANCE') ? monthlyAttendancePath(child.studentId, month, viewerZone()) : null, { keepPrevious: true });
}

export function useAcademicRecord(child: LinkedChild) {
  return useApi<ParentAcademicRecord>(can(child, 'VIEW_RESULTS') || can(child, 'VIEW_ASSIGNMENTS') ? academicRecordPath(child.studentId) : null, { refetchOnMount: 'always' });
}

type ReportQuery = { data?: ReportCardData; isError: boolean };

/** Per subject: completion, marks, learning status, latest result, tutor feedback and what to work on. */
export function SubjectSummarySection({ child, report, record }: { child: LinkedChild; report: ReportQuery; record?: ParentAcademicRecord }) {
  if (!can(child, 'VIEW_PROGRESS')) {
    return (
      <Section id="subject-summary" title="Academic progress by subject" icon={GraduationCap}>
        <Unavailable title="Progress is not shared with you" />
      </Section>
    );
  }
  const card = report.data;
  const latest = new Map(resultsBySubject(Array.isArray(record?.results) ? record.results : []).map((s) => [s.subject, s]));
  const feedback = new Map<string, NonNullable<ParentAcademicRecord['feedback']>[number]>();
  for (const f of Array.isArray(record?.feedback) ? record.feedback : []) if (f.subjectName && !feedback.has(f.subjectName)) feedback.set(f.subjectName, f);
  return (
    <Section id="subject-summary" title="Academic progress by subject" icon={GraduationCap}>
      {report.isError ? (
        <ErrorState message="The report card could not be loaded." />
      ) : !card ? (
        <LoadingState />
      ) : !card.subjects.length ? (
        <EmptyState title="No subject progress yet" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {card.subjects.map((s) => {
            const r = latest.get(s.subjectName);
            const f = feedback.get(s.subjectName);
            const improve = f ? improvementOf(f.feedback) : null;
            return (
              <li key={s.subjectId} data-testid="subject-summary" className="flex min-w-0 flex-col gap-2 rounded-xl border border-blue-100 bg-blue-50/30 p-3 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="truncate font-bold text-slate-900">{s.subjectName}</h3>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-blue-800 ring-1 ring-blue-200">{CATEGORY[s.performanceCategory] ?? s.performanceCategory}</span>
                </div>
                {s.completionPercentage === null ? <p className="text-xs text-slate-500">No lessons recorded yet</p> : <Progress value={s.completionPercentage} label={`${s.subjectName} course completion`} />}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-slate-500">Marks average</dt>
                  <dd className="text-end font-semibold text-slate-800">{s.assessmentAverage === null ? '—' : `${pct(s.assessmentAverage)} (${s.grade})`}</dd>
                  <dt className="text-slate-500">Recent assessment</dt>
                  <dd className="min-w-0 text-end font-semibold text-slate-800">
                    {r ? <>{r.latest.marksObtained}/{r.latest.maximumMarks} · {r.latest.grade}{r.latest.isTest && <TestTag />}</> : record?.results ? 'None published' : '—'}
                  </dd>
                </dl>
                {f && (
                  <div className="rounded-lg bg-white p-2 text-xs ring-1 ring-blue-100">
                    <p className="font-semibold text-slate-700">Tutor feedback{f.isTest && <TestTag />}</p>
                    <p className="text-slate-700">{f.feedback}</p>
                    {improve && <p className="mt-1 text-slate-600"><span className="font-semibold">To work on:</span> {improve}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/** One month, day by day, with counts and the month before for comparison. Holidays and weekends are not absences. */
export function MonthlyAttendanceSection({ child, month, onMonth }: { child: LinkedChild; month: string; onMonth: (m: string) => void }) {
  const query = useMonthlyAttendance(child, month);
  const nav = (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => onMonth(shiftMonth(month, -1))} aria-label={`Previous month, ${monthLabel(shiftMonth(month, -1))}`} className="inline-flex size-11 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600">
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <span className="min-w-32 text-center text-sm font-semibold text-slate-800" aria-live="polite">{monthLabel(month)}</span>
      <button type="button" onClick={() => onMonth(shiftMonth(month, 1))} aria-label={`Next month, ${monthLabel(shiftMonth(month, 1))}`} className="inline-flex size-11 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600">
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </div>
  );
  if (!can(child, 'VIEW_ATTENDANCE')) {
    return (
      <Section id="attendance-month" title="Monthly attendance" icon={CalendarRange}>
        <Unavailable title="Attendance is not shared with you" />
      </Section>
    );
  }
  return (
    <Section id="attendance-month" title="Monthly attendance" icon={CalendarRange} action={nav}>
      {query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <LoadingState />
      ) : !query.data.summary || !query.data.previous || !Array.isArray(query.data.days) ? (
        // A response without the month is shown as unavailable, never allowed to break the dashboard.
        <Unavailable title="Attendance for this month could not be read" />
      ) : (
        <MonthView data={query.data} onMonth={onMonth} />
      )}
    </Section>
  );
}

function MonthView({ data, onMonth }: { data: ParentMonthlyAttendance; onMonth: (m: string) => void }) {
  const s = data.summary;
  const p = data.previous;
  const weeks = weeksOf(data.days);
  const tiles: [string, number, string][] = [
    ['Present', s.present, 'text-emerald-700'], ['Late', s.late, 'text-amber-700'], ['Excused (leave)', s.excused, 'text-sky-700'], ['Absent', s.absent, 'text-rose-700'],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-3">
        {data.containsTestData && <p className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-300">[TEST DATA] Demonstration attendance</p>}
        {s.totalSessions ? (
          <p data-testid="month-rate" className="text-3xl font-bold text-slate-900">
            {pct(s.attendanceRate)}
            <span className="ms-2 text-sm font-normal text-slate-600">attended, {s.totalSessions} marked classes</span>
          </p>
        ) : (
          <EmptyState title={`No classes marked in ${monthLabel(data.month)}`}>
            Unmarked days are never counted as absences.
            {!!p.totalSessions && (
              <button type="button" onClick={() => onMonth(p.month)} className="mt-2 block min-h-11 font-semibold text-blue-700 underline">Show {monthLabel(p.month)}</button>
            )}
          </EmptyState>
        )}
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map(([label, n, tone]) => (
            <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 p-2 text-center">
              <dt className="text-[11px] text-slate-600">{label}</dt>
              <dd className={cx('text-xl font-bold', tone)} data-testid={`count-${label.split(' ')[0].toLowerCase()}`}>{n}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-slate-600">
          {s.teachingDays} teaching days{s.holidays ? `, ${s.holidays} holiday${s.holidays === 1 ? '' : 's'}` : ''}. Weekends and holidays are not counted.
          {s.unmarkedTeachingDays > 0 && ` ${s.unmarkedTeachingDays} teaching day${s.unmarkedTeachingDays === 1 ? ' has' : 's have'} no marked class.`}
        </p>
        <p data-testid="month-compare" className="rounded-xl bg-blue-50/60 p-2 text-sm text-slate-700">
          {data.rateChange === null ? (
            <>No comparison: {p.totalSessions ? `no classes marked in ${monthLabel(data.month)}` : `no classes marked in ${monthLabel(p.month)}`}.</>
          ) : (
            <>
              {data.rateChange > 0 ? <TrendingUp className="me-1 inline size-4 text-emerald-600" aria-hidden /> : data.rateChange < 0 ? <TrendingDown className="me-1 inline size-4 text-rose-600" aria-hidden /> : null}
              {monthLabel(p.month)}: <strong>{pct(p.attendanceRate)}</strong> ({p.present} present, {p.late} late, {p.excused} excused, {p.absent} absent).{' '}
              {data.rateChange === 0 ? 'No change.' : `${data.rateChange > 0 ? 'Up' : 'Down'} ${Math.abs(data.rateChange)} points.`}
            </>
          )}
        </p>
      </div>
      <figure className="min-w-0">
        <table className="w-full table-fixed text-center text-xs" aria-label={`${monthLabel(data.month)} attendance calendar`}>
          <thead>
            <tr>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <th key={d} scope="col" className="pb-1 font-semibold text-slate-500">{d}</th>)}</tr>
          </thead>
          <tbody>
            {weeks.map((week, w) => (
              <tr key={w}>{week.map((day, i) => <td key={i} className="p-0.5">{day && <DayCell day={day} />}</td>)}</tr>
            ))}
          </tbody>
        </table>
        <figcaption className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
          {(Object.keys(MARK_LABEL) as (keyof typeof MARK_LABEL)[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1"><span className={cx('size-3 rounded', MARK_TONE[k])} aria-hidden />{MARK_LABEL[k]}</span>
          ))}
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded border border-dashed border-slate-300 bg-slate-50" aria-hidden />No class / weekend</span>
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded bg-violet-200" aria-hidden />Holiday</span>
        </figcaption>
      </figure>
    </div>
  );
}

function DayCell({ day }: { day: AttendanceDay }) {
  const n = Number(day.date.slice(8));
  const what = day.status
    ? `${MARK_LABEL[day.status]}${day.classes.length ? `: ${day.classes.map((c) => c.courseTitle ?? c.title).join(', ')}` : ''}`
    : day.holiday ? `Holiday: ${day.holiday}` : day.teachingDay ? 'No class marked' : 'Weekend';
  return (
    <span
      title={what}
      aria-label={`${day.date}, ${what}`}
      data-status={day.status ?? (day.holiday ? 'HOLIDAY' : 'NONE')}
      className={cx(
        'flex h-9 items-center justify-center rounded-md font-semibold',
        day.status ? MARK_TONE[day.status] : day.holiday ? 'bg-violet-200 text-violet-900' : day.teachingDay ? 'border border-slate-200 text-slate-600' : 'border border-dashed border-slate-200 bg-slate-50 text-slate-400',
        day.holiday && day.status && 'ring-2 ring-violet-400',
      )}
    >
      {n}
    </span>
  );
}

export function ExamResultsSection({ child, query }: { child: LinkedChild; query: { data?: ParentAcademicRecord; isError: boolean; error?: Error | null; refetch: () => unknown } }) {
  if (!can(child, 'VIEW_RESULTS')) {
    return (
      <Section id="exam-results" title="Examination results" icon={BookOpenCheck}>
        <Unavailable title="Results are not shared with you" />
      </Section>
    );
  }
  const results = Array.isArray(query.data?.results) ? query.data.results : [];
  const trends = resultsBySubject(results);
  return (
    <Section id="exam-results" title="Examination results" icon={BookOpenCheck}>
      {query.isError ? (
        <ErrorState message={query.error?.message ?? 'Could not load'} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <LoadingState />
      ) : !results.length ? (
        <EmptyState title="No published results yet">Results appear here once they are published.</EmptyState>
      ) : (
        <div className="space-y-4">
          {results.some((r) => r.isTest) && (
            <p className="rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
              [TEST DATA] Results marked Test are demonstration records, not officially released institutional results.
            </p>
          )}
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5" aria-label="Latest result by subject">
            {trends.map((t) => (
              <li key={t.subject} data-testid="result-trend" className="rounded-xl border border-blue-100 bg-blue-50/40 p-2 text-sm">
                <p className="font-semibold text-slate-800">{t.subject}</p>
                <p className="text-lg font-bold text-slate-900">{t.latest.percentage}% <span className="text-sm font-semibold text-blue-800">{t.latest.grade}</span></p>
                <p className="text-xs text-slate-600">
                  {t.change === null ? 'One result so far' : t.change === 0 ? 'No change' : (
                    <span className={t.change > 0 ? 'text-emerald-700' : 'text-rose-700'}>{t.change > 0 ? '▲' : '▼'} {Math.abs(t.change)} points</span>
                  )}
                </p>
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">Published examination results</caption>
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th scope="col" className="py-2 pe-2 font-semibold">Examination</th>
                  <th scope="col" className="py-2 pe-2 font-semibold">Subject</th>
                  <th scope="col" className="py-2 pe-2 font-semibold">Date</th>
                  <th scope="col" className="py-2 pe-2 text-end font-semibold">Marks</th>
                  <th scope="col" className="py-2 pe-2 text-end font-semibold">%</th>
                  <th scope="col" className="py-2 text-end font-semibold">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.id} data-testid="exam-result">
                    <td className="py-2 pe-2 font-medium text-slate-800">{r.examinationTitle}{r.isTest && <TestTag />}</td>
                    <td className="py-2 pe-2 text-slate-700">{r.subjectName ?? '—'}</td>
                    <td className="py-2 pe-2 whitespace-nowrap text-slate-700">{formatDay(r.heldAt)}</td>
                    <td className="py-2 pe-2 text-end text-slate-800">{r.marksObtained}/{r.maximumMarks}</td>
                    <td className="py-2 pe-2 text-end text-slate-800">{r.percentage}%</td>
                    <td className="py-2 text-end font-bold text-slate-900">{r.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Section>
  );
}

export function TutorFeedbackSection({ child, query }: { child: LinkedChild; query: { data?: ParentAcademicRecord; isError: boolean } }) {
  if (!can(child, 'VIEW_ASSIGNMENTS')) {
    return (
      <Section id="tutor-feedback" title="Tutor feedback" icon={MessageSquareQuote}>
        <Unavailable title="Assignment feedback is not shared with you" />
      </Section>
    );
  }
  const items = Array.isArray(query.data?.feedback) ? query.data.feedback : [];
  return (
    <Section id="tutor-feedback" title="Tutor feedback" icon={MessageSquareQuote}>
      {query.isError ? (
        <ErrorState message="Feedback could not be loaded." />
      ) : !query.data ? (
        <LoadingState />
      ) : !items.length ? (
        <EmptyState title="No released feedback yet">Feedback appears once a tutor releases a marked assignment.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {items.map((f) => (
            <li key={f.id} data-testid="tutor-feedback" className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-sm">
              <p className="flex flex-wrap items-baseline gap-x-2 font-semibold text-slate-800">
                {f.subjectName ?? f.courseTitle ?? 'Subject'}
                <span className="text-xs font-normal text-slate-600">{f.assignmentTitle} · {f.marksObtained}/{f.maximumMarks} · {f.tutorName} · {formatDay(f.releasedAt)}</span>
                {f.isTest && <TestTag />}
              </p>
              <p className="mt-1 text-slate-700">{f.feedback}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** The parent's inbox, asked for only when nabled, and reused for two minutes by every reader (EDU-PAR-005). */
export function useParentInbox(enabled = true) {
  return useApi<{ notifications: AppNotification[]; unreadCount: number; total?: number }>(enabled ? NOTIFICATIONS_PATH : null, { staleTime: 120_000 });
}

/** School announcements reach a parent as notifications in the Announcements (INSTITUTION) category. */
export function AnnouncementsSection() {
  const inbox = useParentInbox();
  const items = (Array.isArray(inbox.data?.notifications) ? inbox.data.notifications : []).filter((n) => n.category === 'INSTITUTION');
  return (
    <Section id="announcements" title="Announcements" icon={Megaphone}>
      {inbox.isError ? (
        <ErrorState message={inbox.error.message} onRetry={() => void inbox.refetch()} />
      ) : !inbox.data ? (
        <LoadingState />
      ) : !items.length ? (
        <EmptyState title="No announcements" />
      ) : (
        <ul className="space-y-2">
          {items.slice(0, 5).map((n) => (
            <li key={n.id} data-testid="announcement" className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold text-slate-800">
                <span className="min-w-0">{n.title}</span>
                {isTestText(n.title) && <TestTag />}
                {!n.readAt && <span className="shrink-0 rounded-full bg-blue-100 px-2 text-[10px] font-bold text-blue-700">Unread</span>}
              </p>
              <p className="text-slate-700">{n.message}</p>
              <p className="text-[11px] text-slate-500">{formatDay(n.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** The month the attendance section opens on: this month, in the viewer's calendar. */
export const initialMonth = () => monthKey(new Date());

export function useMonthState() {
  return useState(initialMonth);
}
