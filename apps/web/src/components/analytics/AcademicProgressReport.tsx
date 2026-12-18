'use client';

import { Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Card, Table } from '@/components/ui';
import { periodLabel } from '@/lib/analytics';
import { useSession } from '@/lib/session';
import { formatWhen } from '@/lib/student';
import { useAnalytics } from './data';

const pct = (n: number | null | undefined) => (n === null || n === undefined ? 'Not available' : `${n}%`);

/** Label and value pairs that wrap on a narrow screen instead of clipping like a table would. */
function Summary({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 py-2">
          <dt className="text-slate-600">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The student's own progress report, built from the figures on the analytics pages so the two always
 * agree. "Print or save as PDF" uses the browser's print dialog: the platform has no PDF service.
 */
export function AcademicProgressReport() {
  const a = useAnalytics();
  const { name, user } = useSession();
  const loading = a.sources.some((s) => s.state === 'loading');
  const failed = a.sources.filter((s) => s.state === 'error');
  if (a.period.error) return <p role="alert" className="text-sm font-semibold text-red-700">{a.period.error} Choose a valid period to build the report.</p>;
  if (loading) return <p role="status" className="text-sm text-slate-600">Preparing your report…</p>;
  const ex = a.exam;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Button onClick={() => window.print()}><Printer className="size-4" aria-hidden />Print or save as PDF</Button>
        <p className="text-xs text-slate-500">Use “Save as PDF” in the print dialog to download a copy.</p>
      </div>
      <article id="progress-report" aria-label="Academic progress report" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:border-0 print:p-0 print:shadow-none">
        <header>
          <h2 className="text-xl font-bold">Academic progress report</h2>
          <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div><dt className="inline font-semibold">Student: </dt><dd className="inline">{name || 'Not available'}</dd></div>
            <div><dt className="inline font-semibold">Email: </dt><dd className="inline">{user?.email ?? 'Not available'}</dd></div>
            <div><dt className="inline font-semibold">Reporting period: </dt><dd className="inline">{periodLabel(a.period, a.filters)}</dd></div>
            <div><dt className="inline font-semibold">Generated: </dt><dd className="inline">{formatWhen(new Date().toISOString())}</dd></div>
            {(a.filters.courseId || a.filters.subject) && (
              <div className="sm:col-span-2"><dt className="inline font-semibold">Filtered to: </dt><dd className="inline">{[a.courseOptions.find((c) => c.id === a.filters.courseId)?.name, a.filters.subject].filter(Boolean).join(', ')}</dd></div>
            )}
          </dl>
        </header>
        {failed.length > 0 && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">This report is incomplete. These sources could not be loaded: {failed.map((s) => s.label).join(', ')}.</p>}

        <section aria-labelledby="r-summary">
          <h3 id="r-summary" className="mb-2 font-bold">Performance summary</h3>
          <Summary rows={[
            ['Overall lesson progress', a.summary?.overall ? `${a.summary.overall.percentage}% (${a.summary.overall.completed} of ${a.summary.overall.total} required lessons)` : 'Not available'],
            ['Courses completed', a.summary ? `${a.summary.completedCourses} of ${a.summary.enrolled} enrolled` : 'Not available'],
            ['Active courses', a.summary?.active ?? 'Not available'],
            ['Assignments evaluated', a.assignments ? `${a.assignments.evaluated} of ${a.assignments.total}` : 'Not available'],
            ['Average released assignment mark', pct(a.assignments?.averagePercentage)],
            ['Average examination score', ex && ex.attemptedCount ? `${pct(ex.averageScorePercentage)} over ${ex.attemptedCount} released results` : 'No released results'],
            ['Attendance', 'On your report card, from class registers'],
          ]} />
        </section>

        <section aria-labelledby="r-courses">
          <h3 id="r-courses" className="mb-2 font-bold">Enrolled courses and completion</h3>
          {a.courses.length ? (
            <Table head={['Course', 'Subject', 'Completed lessons', 'Required lessons', 'Completion', 'Status']}
              rows={a.courses.map((c) => [c.name, a.subjectOf(c.courseId) ?? '—', c.completed, c.total || '—', c.percentage === null ? '—' : `${c.percentage}%`, c.status.replaceAll('_', ' ').toLowerCase()])} />
          ) : <p className="text-sm text-slate-600">No courses in this view.</p>}
        </section>

        <section aria-labelledby="r-assign">
          <h3 id="r-assign" className="mb-2 font-bold">Assignment performance</h3>
          {a.assignments && a.assignments.total ? (
            <Table head={['Assignments', 'Submitted', 'Pending', 'Evaluated', 'Overdue', 'On time', 'Late']}
              rows={[[a.assignments.total, a.assignments.submitted, a.assignments.pending, a.assignments.evaluated, a.assignments.overdue, a.assignments.onTime, a.assignments.late]]} />
          ) : <p className="text-sm text-slate-600">No assignments in this view.</p>}
        </section>

        <section aria-labelledby="r-exams">
          <h3 id="r-exams" className="mb-2 font-bold">Examination results</h3>
          {ex && ex.attemptedCount ? (
            <Table head={['Released results', 'Average', 'Highest', 'Lowest', 'Passed']}
              rows={[[ex.attemptedCount, pct(ex.averageScorePercentage), pct(ex.highestScorePercentage), pct(ex.lowestScorePercentage), pct(ex.passPercentage)]]} />
          ) : <p className="text-sm text-slate-600">No examination results have been released.</p>}
          <p className="mt-1 text-xs text-slate-500">Examination totals are for all released formal results and do not follow the period filter.</p>
        </section>

        {a.subjects.length > 0 && (
          <section aria-labelledby="r-subjects">
            <h3 id="r-subjects" className="mb-2 font-bold">Subjects</h3>
            <Table head={['Subject', 'Lesson progress', 'Assignment average']}
              rows={a.subjects.map((s) => [s.subject, s.progress === null ? '—' : `${s.progress}%`, s.assignmentAverage === null ? 'No released marks' : `${s.assignmentAverage}% (${s.assignmentsMarked} marked)`])} />
          </section>
        )}

        {a.insights.length > 0 && (
          <section aria-labelledby="r-insights">
            <h3 id="r-insights" className="mb-2 font-bold">Observations</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">{a.insights.map((i) => <li key={i.id}>{i.text} <span className="text-xs text-slate-500">({i.basis})</span></li>)}</ul>
          </section>
        )}
        <p className="text-xs text-slate-500">Figures come from the platform’s released and recorded data. Anything marked “Not available” or “Not recorded” has no source yet and is not counted as zero.</p>
      </article>
      <style>{`@media print { body * { visibility: hidden; } #progress-report, #progress-report * { visibility: visible; } #progress-report { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
    </div>
  );
}
