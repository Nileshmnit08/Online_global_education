'use client';

import { Award, BookCheck, BookOpen, CalendarCheck, ClipboardCheck, Gauge, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card, EmptyState, Progress, StatCard, Table, Unavailable } from '@/components/ui';
import { HISTORY_LIMIT } from '@/lib/analytics';
import { formatWhen } from '@/lib/student';
import { BarList, Caveat, ColumnChart, SplitBar } from './charts';
import { useAnalytics } from './data';
import { MyAttendanceSection, rateNote, rateText, useMyAttendance } from './my-attendance';

const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n}%`);
const MONTHS = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });
const monthLabel = (key: string) => MONTHS.format(new Date(`${key}-01T12:00:00`));
const dayLabel = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** A figure for a card: shown as "…" while loading and "—" when the platform has no value. */
export function PerformanceMetricCard({ label, value, note, icon, loading }: { label: string; value: ReactNode; note?: string; icon: LucideIcon; loading?: boolean }) {
  return <StatCard icon={icon} label={label} value={loading ? '…' : value} note={note} />;
}

/** Lists, honestly, every part of the analytics that could not be built or loaded. */
export function AvailabilityNotice() {
  const { sources, retryFailed } = useAnalytics();
  const failed = sources.filter((s) => s.state === 'error');
  return (
    <Card title="What these figures cover">
      {failed.length > 0 && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <span>
            Some data could not be loaded, so the sections that depend on it are incomplete: {failed.map((s) => `${s.label}${s.message ? ` (${s.message})` : ''}`).join('; ')}.
          </span>
          <button type="button" onClick={retryFailed} className="font-semibold underline">
            Try again
          </button>
        </div>
      )}
      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
        <li><b>Not available from the platform yet:</b> attendance by subject or month, examination score history and per-subject exam scores, study time, and an academic-year calendar.</li>
        <li>Examination figures are platform totals for released formal results and do not change with the filters.</li>
        <li>Learning activity uses the newest {HISTORY_LIMIT} recorded events only.</li>
      </ul>
    </Card>
  );
}

export function StudentAnalyticsOverview() {
  const a = useAnalytics();
  const loading = (key: string) => a.sources.find((s) => s.key === key)?.state === 'loading';
  const examReady = a.exam && a.exam.attemptedCount > 0;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      <PerformanceMetricCard icon={Gauge} label="Overall progress" loading={loading('courses')}
        value={pct(a.summary?.overall?.percentage ?? null)}
        note={a.summary?.overall ? `${a.summary.overall.completed} of ${a.summary.overall.total} required lessons` : 'No required lessons'} />
      <PerformanceMetricCard icon={Award} label="Courses completed" loading={loading('enrolments') || loading('courses')}
        value={a.summary?.completedCourses ?? '—'} note={a.summary ? `of ${a.summary.enrolled} enrolled` : undefined} />
      <PerformanceMetricCard icon={BookOpen} label="Active courses" loading={loading('enrolments')} value={a.summary?.active ?? '—'} note="Current active enrolments" />
      <PerformanceMetricCard icon={ClipboardCheck} label="Assignments evaluated" loading={loading('assignments')}
        value={a.assignments?.evaluated ?? '—'} note={a.assignments ? `of ${a.assignments.total} assignments · released marks only` : undefined} />
      <PerformanceMetricCard icon={BookCheck} label="Average exam score" loading={loading('exams')}
        value={examReady ? pct(a.exam!.averageScorePercentage) : '—'}
        note={a.exam ? (examReady ? `${a.exam.attemptedCount} released ${a.exam.attemptedCount === 1 ? 'result' : 'results'}` : 'No results released yet') : undefined} />
      <AttendanceRateCard />
    </div>
  );
}

export function SubjectPerformanceChart() {
  const { subjects } = useAnalytics();
  if (!subjects.length) return <EmptyState title="No subject data">Subjects appear once you are enrolled in courses that have a subject.</EmptyState>;
  return (
    <div className="space-y-5">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Lesson progress by subject</h3>
          <BarList title="Lesson progress by subject" bars={subjects.map((s) => ({ label: s.subject, value: s.progress, detail: `${s.lessonsCompleted} of ${s.lessonsTotal} lessons` }))} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Average released assignment mark</h3>
          <BarList title="Average released assignment mark by subject" bars={subjects.map((s) => ({ label: s.subject, value: s.assignmentAverage, detail: `${s.assignmentsMarked} marked` }))} />
        </div>
      </div>
      <Table head={['Subject', 'Courses', 'Lesson progress', 'Assignment average', 'Examinations', 'Attendance']}
        rows={subjects.map((s) => [
          s.subject, s.courses,
          s.progress === null ? '—' : `${s.progress}% (${s.lessonsCompleted}/${s.lessonsTotal})`,
          s.assignmentAverage === null ? 'No released marks' : `${s.assignmentAverage}% (${s.assignmentsMarked} marked)`,
          'Not available by subject', 'By course, on the Attendance page',
        ])} />
      <Caveat>Lesson progress and assignment marks are shown separately. They are not combined into one subject score because the platform holds no assessment weights to combine them fairly.</Caveat>
    </div>
  );
}

export function CourseProgressChart() {
  const { courses } = useAnalytics();
  if (!courses.length) return <EmptyState title="No courses to show">Courses you are enrolled in appear here with their progress.</EmptyState>;
  const done = courses.reduce((s, c) => s + c.completed, 0);
  const pending = courses.reduce((s, c) => s + c.pending, 0);
  return (
    <div className="space-y-5">
      <BarList title="Completion percentage by course" bars={courses.map((c) => ({ label: c.name, value: c.percentage, detail: `${c.completed} of ${c.total} lessons` }))} />
      {done + pending > 0 && <SplitBar title="Completed versus pending lessons" parts={[{ label: 'Completed lessons', value: done, tone: 'bg-(--accent)' }, { label: 'Pending lessons', value: pending, tone: 'bg-slate-300' }]} />}
      <Table head={['Course', 'Lessons', 'Completed', 'Pending', 'Completion', 'Status', 'Last activity']}
        rows={courses.map((c) => [
          <Link key={c.courseId} href={`/student/courses/${c.courseId}`} className="font-semibold text-(--accent) hover:underline">{c.name}</Link>,
          c.total || 'Not available', c.completed, c.total ? c.pending : '—',
          c.percentage === null ? '—' : <Progress key="p" value={c.percentage} label={`${c.name} completion`} />,
          c.status.replaceAll('_', ' ').toLowerCase(), c.lastAccessedAt ? formatWhen(c.lastAccessedAt) : 'No activity yet',
        ])} />
    </div>
  );
}

export function AssignmentPerformanceChart() {
  const { assignments: a } = useAnalytics();
  if (!a) return <EmptyState title="Assignment figures are not available right now" />;
  if (!a.total) return <EmptyState title="No assignments in this view">Change the period, course or subject to see more.</EmptyState>;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard icon={ClipboardCheck} label="Assignments" value={a.total} />
        <StatCard icon={ClipboardCheck} label="Submitted" value={a.submitted} note="Drafts are not counted" />
        <StatCard icon={ClipboardCheck} label="Pending" value={a.pending} />
        <StatCard icon={ClipboardCheck} label="Evaluated" value={a.evaluated} note="Released only" />
        <StatCard icon={ClipboardCheck} label="Overdue" value={a.overdue} />
        <StatCard icon={ClipboardCheck} label="Average mark" value={pct(a.averagePercentage)} note={a.averagePercentage === null ? 'No released marks' : 'Mean of released marks'} />
      </div>
      {a.submitted > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">On time and late submissions</h3>
          <SplitBar title="On-time versus late submissions" parts={[{ label: 'On time', value: a.onTime, tone: 'bg-emerald-500' }, { label: 'Late', value: a.late, tone: 'bg-amber-500' }]} />
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Marks distribution</h3>
          {a.distribution.some((d) => d.count) ? <ColumnChart title="Released marks distribution" noun="Assignments" columns={a.distribution.map((d) => ({ label: d.label, value: d.count }))} /> : <p className="text-xs text-slate-500">No released marks yet.</p>}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Submissions by month</h3>
          {a.trend.length ? <ColumnChart title="Assignment submissions by month" noun="Submissions" columns={a.trend.map((t) => ({ label: monthLabel(t.month), value: t.count }))} /> : <p className="text-xs text-slate-500">No submissions in this view.</p>}
        </div>
      </div>
      <Caveat>Assignments fall in a period by their due date. Only your latest submission of each assignment is known, so a resubmission counts once. Missing marks are never counted as zero.</Caveat>
    </div>
  );
}

export function ExamPerformanceChart() {
  const { exam } = useAnalytics();
  if (!exam) return <EmptyState title="Examination figures are not available right now" />;
  if (!exam.attemptedCount) return <EmptyState title="No examination results released">Scores appear here once your results are released.</EmptyState>;
  const bars = [
    { label: 'Average score', value: exam.averageScorePercentage },
    { label: 'Highest score', value: exam.highestScorePercentage },
    { label: 'Lowest score', value: exam.lowestScorePercentage },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={BookCheck} label="Released results" value={exam.attemptedCount} />
        <StatCard icon={BookCheck} label="Average score" value={pct(exam.averageScorePercentage)} />
        <StatCard icon={BookCheck} label="Highest score" value={pct(exam.highestScorePercentage)} />
        <StatCard icon={BookCheck} label="Passed" value={pct(exam.passPercentage)} note="Platform pass rule" />
      </div>
      <BarList title="Released examination scores" bars={bars} />
      <Unavailable title="Trend, history and subject comparison are not available">
        The platform returns totals only. It does not list individual results, their dates or their subjects, so a score trend, an examination history and a subject-wise comparison cannot be drawn without inventing data.
      </Unavailable>
      <Caveat>Only finalised, released formal results are included. Each released result is counted by the platform as one result; how repeated attempts are treated under an examination’s attempt policy is not shown, so a retake may add a second result. Pass is the platform’s own decision.</Caveat>
    </div>
  );
}

/** EDU-TUTOR-E2E-004: attendance is recorded by tutors' class registers, so it is shown, not reported missing. */
export function AttendanceAnalytics() {
  return <MyAttendanceSection />;
}

function AttendanceRateCard() {
  const q = useMyAttendance(1);
  if (q.isError) return <PerformanceMetricCard icon={CalendarCheck} label="Attendance rate" value="—" note="Could not be loaded" />;
  return <PerformanceMetricCard icon={CalendarCheck} label="Attendance rate" loading={!q.data} value={rateText(q.data?.summary)} note={rateNote(q.data?.summary)} />;
}

export function LearningActivityTimeline() {
  const { activity, raw, assignments } = useAnalytics();
  const lessons = activity.reduce((s, d) => s + d.lessonsCompleted, 0);
  const submitted = activity.reduce((s, d) => s + d.assignmentsSubmitted, 0);
  const truncated = (raw.events?.length ?? 0) >= HISTORY_LIMIT;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={BookOpen} label="Lessons completed" value={lessons} />
        <StatCard icon={ClipboardCheck} label="Assignments submitted" value={assignments ? submitted : '—'} />
        <StatCard icon={CalendarCheck} label="Active days" value={activity.length} note="Days with a recorded activity" />
        <StatCard icon={BookCheck} label="Examinations completed" value="—" note="Not dated by the platform" />
      </div>
      {activity.length ? (
        <>
          <ColumnChart title="Learning activity by day" noun="Activities" columns={activity.slice(-14).map((d) => ({ label: dayLabel(d.date), value: d.lessonsCompleted + d.assignmentsSubmitted }))} />
          <Table head={['Date', 'Lessons completed', 'Assignments submitted']}
            rows={[...activity].reverse().slice(0, 14).map((d) => [dayLabel(d.date), d.lessonsCompleted, d.assignmentsSubmitted])} />
        </>
      ) : <EmptyState title="No learning activity in this view">Completed lessons and submitted assignments appear here by date.</EmptyState>}
      <Caveat>
        {truncated ? `Only the newest ${HISTORY_LIMIT} recorded events are available, so older activity can be missing. ` : ''}
        Study time is not shown: the platform does not record a reliable study duration, and it is never guessed from page visits. Classes attended are on the Attendance page.
      </Caveat>
    </div>
  );
}

export function PerformanceInsights() {
  const { insights } = useAnalytics();
  if (!insights.length) return <EmptyState title="Not enough comparable data for insights yet">Insights appear when there are enough recorded results to compare. Nothing is predicted.</EmptyState>;
  return (
    <ul className="space-y-2">
      {insights.map((i) => (
        <li key={i.id} className={`rounded-xl border p-3 text-sm ${i.tone === 'attention' ? 'border-amber-200 bg-amber-50' : i.tone === 'good' ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
          <p className="font-semibold">{i.text}</p>
          <p className="mt-1 text-xs text-slate-600">Based on: {i.basis}</p>
        </li>
      ))}
    </ul>
  );
}
