'use client';

import { CheckCircle2, ClipboardCheck, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '@/components/query';
import { Card, CardLink, EmptyState, ErrorState, LoadingState, StatCard, Table, buttonClass, cx } from '@/components/ui';
import { useEvaluationData } from '@/hooks/evaluation';
import { waiting } from '@/hooks/tutor';
import { FILTERS, filterSummaries, stateLabel, summarise, totals, type AssignmentFilter } from '@/lib/evaluation';
import { pendingRows, studentLabel, type TutorAssignment, type TutorSubmission } from '@/lib/tutor';
import { StatePill, Problem, dateTime, input, reviewHref, Facts } from './shared';

const COURSE_MISSING = 'Course not named';

/** Counts and the assignment list. "Overdue evaluations" is not shown: no evaluation deadline exists in the system. */
export function TutorEvaluationDashboard() {
  const d = useEvaluationData();
  const [filter, setFilter] = useState<AssignmentFilter>('all');
  const [q, setQ] = useState('');
  if (d.loading) return <LoadingState label="Loading assignments" />;
  if (d.failed && !d.rows.length && !d.assignments.length) return <ErrorState message={d.failed} onRetry={d.retry} />;

  const summaries = summarise(d.assignments, d.rows);
  const t = totals(summaries);
  const shown = filterSummaries(summaries, filter, q);
  return (
    <div className="space-y-4">
      {d.failed && <p role="alert" className="text-sm font-semibold text-red-700">{d.failed}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={ClipboardCheck} label="Pending evaluations" value={t.pending} href="/tutor/assignments/pending" />
        <StatCard icon={CheckCircle2} label="Evaluated submissions" value={t.evaluated} href="/tutor/evaluations" />
        <StatCard icon={RotateCcw} label="Revision requested" value={t.revision} />
      </div>
      <p className="text-xs text-slate-500">Overdue evaluations are not tracked: assignments have no evaluation deadline in the system.</p>

      <Card title="Your assignments" action={<CardLink href="/tutor/evaluations">Evaluation history</CardLink>}>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div role="group" aria-label="Filter assignments" className="flex flex-wrap gap-2">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                className={cx('min-h-11 rounded-lg border px-3 text-sm font-semibold', filter === key ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white')}>
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1 text-sm font-semibold">
            <label htmlFor="assignment-search">Search</label>
            <input id="assignment-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Assignment title" className={cx(input, 'w-56')} />
          </div>
        </div>
        {shown.length ? (
          <Table
            head={['Assignment', 'Course', 'Submissions', 'Pending', 'Due', 'Status', '']}
            rows={shown.map(({ assignment: a, submitted, pending }) => [
              <Link key="t" href={`/tutor/assignments/${a.id}`} className="font-semibold text-(--accent) underline">{a.title}</Link>,
              d.nameOf(a.courseId) ?? COURSE_MISSING,
              submitted, pending, dateTime(a.dueAt), stateLabel(a.status).toLowerCase(),
              pending ? <Link key="r" href="/tutor/assignments/pending" className="font-semibold text-(--accent) underline">Review</Link> : '',
            ])}
          />
        ) : <EmptyState title={summaries.length ? 'No assignments match these filters' : 'You have no published assignments yet'} />}
        {d.truncated && <p className="mt-2 text-xs text-slate-500">Only the first 30 assignments are included.</p>}
        <p className="mt-3 text-xs text-slate-500">Only assignments you created are listed. Drafts and cancelled assignments are not shown.</p>
      </Card>
    </div>
  );
}

/** The queue: every submission awaiting evaluation, oldest first. */
export function PendingAssignmentList() {
  const d = useEvaluationData();
  const [q, setQ] = useState('');
  if (d.loading) return <LoadingState label="Loading submissions" />;
  if (d.failed && !d.rows.length) return <ErrorState message={d.failed} onRetry={d.retry} />;
  const needle = q.trim().toLowerCase();
  const all = pendingRows(d.rows);
  const rows = all.filter((r) => !needle || r.assignment.title.toLowerCase().includes(needle) || studentLabel(r.submission.studentId).toLowerCase().includes(needle));
  return (
    <Card title={`Waiting for your evaluation (${all.length})`} action={<CardLink href="/tutor/assignments">All assignments</CardLink>}>
      {d.failed && <p role="alert" className="mb-2 text-sm font-semibold text-red-700">{d.failed}</p>}
      {all.length > 0 && (
        <div className="mb-3 flex flex-col gap-1 text-sm font-semibold sm:max-w-xs">
          <label htmlFor="pending-search">Search</label>
          <input id="pending-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Assignment or student" className={input} />
        </div>
      )}
      {rows.length ? (
        <Table
          head={['Assignment', 'Student', 'Course', 'Attempt', 'Submitted', '']}
          rows={rows.map(({ submission: s, assignment: a }) => [
            a.title, studentLabel(s.studentId), d.nameOf(a.courseId) ?? COURSE_MISSING,
            a.maximumAttempts ? `${s.attemptNumber} of ${a.maximumAttempts}` : s.attemptNumber,
            dateTime(s.submittedAt) + (s.isLate ? ' (late)' : ''),
            <Link key="r" href={reviewHref(s)} aria-label={`Review ${a.title} by ${studentLabel(s.studentId)}`} className={buttonClass('outline')}>Review</Link>,
          ])}
        />
      ) : <EmptyState title={all.length ? 'No submissions match your search' : 'No submissions are waiting for evaluation'}>{all.length ? undefined : 'New submissions from your students appear here.'}</EmptyState>}
      {d.truncated && <p className="mt-2 text-xs text-slate-500">Only the first 30 assignments are included.</p>}
    </Card>
  );
}

/** One assignment with every attempt students have made on it. */
export function AssignmentSubmissions({ assignmentId }: { assignmentId: string }) {
  const assignment = useApi<TutorAssignment>(`/assignments/${assignmentId}`);
  const subs = useApi<TutorSubmission[]>(`/assignments/${assignmentId}/submissions`);
  const course = useApi<{ courseName: string }>(assignment.data ? `/courses/${assignment.data.courseId}` : null);
  const err = [assignment, subs].find((q) => q.isError && q.data === undefined);
  if (err) return <Problem error={err.error as Error} what="assignment" onRetry={() => { void assignment.refetch(); void subs.refetch(); }} />;
  if (waiting(assignment) || waiting(subs) || !assignment.data || !subs.data) return <LoadingState label="Loading assignment" />;
  const a = assignment.data;
  const time = (s: TutorSubmission) => (s.submittedAt ? Date.parse(s.submittedAt) : 0);
  const rows = [...subs.data].sort((x, y) => time(y) - time(x));
  return (
    <div className="space-y-4">
      <Link href="/tutor/assignments" className="text-sm font-semibold text-(--accent) underline">All assignments</Link>
      <Card title={a.title}>
        <Facts items={[
          ['Course', course.data?.courseName ?? COURSE_MISSING], ['Status', stateLabel(a.status)], ['Maximum marks', a.maximumMarks ?? 'Not recorded'],
          ['Due', dateTime(a.dueAt)], ['Resubmission', a.allowResubmission === false ? 'Not allowed' : `Allowed, up to ${a.maximumAttempts ?? '?'} attempts`], ['Late work', a.allowLateSubmission ? 'Accepted' : 'Blocked'],
        ]} />
        {a.instructions && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-700">{a.instructions}</p>}
      </Card>
      <Card title={`Submissions (${rows.length})`}>
        {rows.length ? (
          <Table
            head={['Student', 'Attempt', 'Submitted', 'Status', 'Marks', '']}
            rows={rows.map((s) => {
              const published = s.evaluations.find((e) => e.evaluationStatus === 'PUBLISHED');
              return [
                studentLabel(s.studentId), a.maximumAttempts ? `${s.attemptNumber} of ${a.maximumAttempts}` : s.attemptNumber,
                s.submittedAt ? dateTime(s.submittedAt) + (s.isLate ? ' (late)' : '') : 'Not submitted', <StatePill key="p" status={s.submissionStatus} />,
                published ? `${published.marksObtained} / ${published.maximumMarks}` : '—',
                <Link key="r" href={reviewHref(s)} aria-label={`Open submission by ${studentLabel(s.studentId)}, attempt ${s.attemptNumber}`} className="font-semibold text-(--accent) underline">Open</Link>,
              ];
            })}
          />
        ) : <EmptyState title="No students have started this assignment yet" />}
      </Card>
    </div>
  );
}
