'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { UserRound } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState, Progress, Table, Unavailable, buttonClass, cx } from '@/components/ui';
import { useStudentDetail, useStudentWork } from '@/hooks/students';
import { useTutorStudentRecords } from '@/hooks/tutor';
import { useApi } from '@/components/query';
import { attendanceLine, ReportCard, reportCardPath, type ReportCardData } from '@/components/analytics/report-card';
import {
  attentionFor, dateOnly, dateTime, evaluationStatus, isSubmitted, NOT_ASSESSABLE, pct, publishedEvaluation, RULES, submissionLabel, timeline,
  type ExamStats, type Indicator, type StudentDetail, type SubjectProgress,
} from '@/lib/students';
import { COMPLETION_LABEL, studentLabel } from '@/lib/tutor';

const TABS: [string, string][] = [['', 'Overview'], ['/progress', 'Progress'], ['/assignments', 'Assignments'], ['/examinations', 'Examinations'], ['/attendance', 'Attendance'], ['/activity', 'Activity']];

/**
 * Every student page sits behind this. The API refuses any student outside the tutor's own courses, so nothing is
 * shown until it has answered; the tutor id is never sent from the browser.
 */
export function StudentFrame({ studentId, title, children }: { studentId: string; title: string; children: (d: StudentDetail) => ReactNode }) {
  const d = useStudentDetail(studentId);
  const records = useTutorStudentRecords().data?.filter((r) => r.studentId === studentId) ?? [];
  const path = usePathname();
  const base = `/tutor/students/${studentId}`;
  const back = <Link href="/tutor/students" className="text-sm font-semibold text-(--accent) underline">Back to my students</Link>;
  if (d.loading) return <div className="space-y-3">{back}<LoadingState label="Loading student" /></div>;
  if (d.error || !d.data) {
    const message = d.error?.message ?? 'We could not load this student.';
    return (
      <div className="space-y-3">
        {back}
        {d.status === 403 || d.status === 404
          ? <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center"><h2 className="text-lg font-bold">{d.status === 404 ? 'Student not found' : 'This student is not available to you'}</h2><p className="mt-1 text-sm text-slate-600">{message}</p></div>
          : <ErrorState message={message} onRetry={d.retry} />}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {back}
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-(--accent-soft) text-(--accent)" aria-hidden><UserRound className="size-6" /></span>
        <div><h1 className="text-xl font-bold">{d.data.student?.name ?? records.find((r) => r.name)?.name ?? studentLabel(studentId)}</h1><p className="text-xs text-slate-500">{title}</p></div>
      </div>
      {!!records.length && (
        <ul aria-label="Enrolments on your courses" className="grid gap-2 sm:grid-cols-2">
          {records.map((r) => (
            <li key={r.courseId} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <span className="block font-semibold">{r.courseTitle}</span>
              <span className="text-xs text-slate-600">{COMPLETION_LABEL[r.completionStatus]} · {r.completedLessons} of {r.totalLessons} lessons · enrolled {dateOnly(r.enrolledAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Student sections" className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {TABS.map(([suffix, label]) => {
          const href = base + suffix;
          const active = suffix === '' ? path === base : path.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cx('flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold', active ? 'bg-(--accent) text-white' : 'text-slate-700 hover:bg-slate-100')}>{label}</Link>;
        })}
      </nav>
      {children(d.data)}
    </div>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div><dt className="text-xs text-slate-500">{label}</dt><dd className="text-sm font-semibold">{children}</dd></div>
);

// ------------------------------------------------------------------ attention

export function StudentAttentionIndicators({ indicators, loading, failed }: { indicators: Indicator[]; loading: boolean; failed: string }) {
  return (
    <Card title="Attention indicators">
      {loading ? <LoadingState label="Checking assignments" />
        : failed ? <p role="alert" className="text-sm font-semibold text-red-700">{failed} Indicators are not judged until everything loads.</p>
        : !indicators.length ? <p className="text-sm text-slate-700">No indicator applies to this student’s recorded assignment work.</p>
        : (
          <ul className="space-y-3">
            {indicators.map((i) => (
              <li key={i.id} className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                <p className="font-semibold">{i.title}</p>
                <ul className="mt-1 list-disc pl-5">
                  {i.evidence.map((e) => <li key={e.text}>{e.href ? <Link href={e.href} className="underline">{e.text}</Link> : e.text}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        )}
      <details className="mt-3 text-sm">
        <summary className="min-h-11 cursor-pointer font-semibold">How these are decided</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">{RULES.map((r) => <li key={r.id}>{r.text}</li>)}</ul>
        <p className="mt-2 font-semibold">Not assessed</p>
        <ul className="list-disc space-y-1 pl-5 text-slate-700">{NOT_ASSESSABLE.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="mt-2 text-slate-600">An indicator is a prompt to look closer, not a label for the student.</p>
      </details>
    </Card>
  );
}

// ------------------------------------------------------------------ overview

export function StudentAcademicOverview({ d, studentId }: { d: StudentDetail; studentId: string }) {
  const o = d.overview;
  const a = d.assignments;
  return (
    <Card title="Academic overview">
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Course progress">{pct(o.courseCompletionPercentage)}</Fact>
        <Fact label="Completed lessons">{o.lessonsCompleted}</Fact>
        <Fact label="Pending assignments">{a ? `${a.pendingCount} started, not handed in` : 'Not available'}</Fact>
        <Fact label="Assignments handed in">{a ? `${a.submittedCount} of ${a.assignedCount}` : 'Not available'}</Fact>
        <Fact label="Released examination results">{d.examinations ? d.examinations.attemptedCount : 'Not available'}</Fact>
        <Fact label="Attendance">On the report card, from your class registers</Fact>
      </dl>
      <nav aria-label="Student quick actions" className="mt-4 flex flex-wrap gap-2">
        {[['/progress', 'View Progress'], ['/assignments', 'View Assignments'], ['/attendance', 'View Attendance'], ['/examinations', 'View Examination Results'], ['/activity', 'View Learning Activity']].map(([s, l]) => (
          <Link key={s} href={`/tutor/students/${studentId}${s}`} className={buttonClass('outline')}>{l}</Link>
        ))}
      </nav>
    </Card>
  );
}

export function TutorStudentProfile({ studentId }: { studentId: string }) {
  const w = useStudentWork(studentId);
  return (
    <StudentFrame studentId={studentId} title="Student profile">
      {(d) => (
        <>
          <Card title="Student information">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Name">{d.student?.name ?? 'Not recorded'}</Fact>
              <Fact label="Academic ID">{d.student?.academicId ?? 'Not assigned'}</Fact>
              <Fact label="Contact details">Not shown to tutors (email, phone and parent details)</Fact>
              <Fact label="Profile photograph">Not shown to tutors</Fact>
              <Fact label="Academic level">Not shown to tutors</Fact>
              <Fact label="Enrolment status">Enrolled (active, in progress or completed)</Fact>
              <Fact label="Enrolled courses">{w.loading ? 'Loading…' : w.courseIds.length ? w.courseIds.map((id) => w.courseName(id) ?? 'Course').join(', ') : 'Not available'}</Fact>
              <Fact label="Your relationship">Through a course in your teaching expertise</Fact>
            </dl>
            <p className="mt-3 text-xs text-slate-500">Only what the platform allows a tutor to see is shown. No personal or parent information is available.</p>
          </Card>
          <StudentAcademicOverview d={d} studentId={studentId} />
          <StudentAttentionIndicators indicators={attentionFor(w.rows, Date.now())} loading={w.loading} failed={w.failed} />
          <ReportCard path={reportCardPath.tutor(studentId)} note="Only your own courses and the classes on them are counted." />
        </>
      )}
    </StudentFrame>
  );
}

// ------------------------------------------------------------------ progress

const Explain = ({ children }: { children: ReactNode }) => <p className="mt-1 text-xs text-slate-500">{children}</p>;

export function StudentProgressChart({ d }: { d: StudentDetail }) {
  const o = d.overview;
  const a = d.assignments;
  const subjects: SubjectProgress[] = d.subjects ?? [];
  return (
    <div className="space-y-4">
      <Card title="Learning progress">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold">Course completion</p>
            {o.courseCompletionPercentage === null ? <p className="text-sm">Not available</p> : <Progress value={o.courseCompletionPercentage} label="Course completion" />}
            <Explain>Required lessons completed, as a share of all required lessons in every course this student is enrolled in. It is one combined figure, not one per course.</Explain>
          </div>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><Fact label="Completed lessons">{o.lessonsCompleted}</Fact><Explain>Required lessons marked complete in the platform’s progress records.</Explain></div>
            <div><Fact label="Pending lessons">Not available</Fact><Explain>The platform does not give tutors the number of lessons still to do.</Explain></div>
          </dl>
        </div>
      </Card>
      <Card title="Course-wise and subject-wise progress">
        {subjects.length ? (
          <Table head={['Subject', 'Lessons completed', 'Assessment average']} rows={subjects.map((s) => [s.subjectName, `${s.completedLessons} of ${s.totalRequiredLessons}`, pct(s.assessmentAverage)])} />
        ) : <Unavailable title="Not provided by the platform">Progress per course and per subject is not available to tutors, only the combined figure above. Nothing is split or estimated here.</Unavailable>}
      </Card>
      <Card title="Assignments and examinations">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold">Assignment completion</p>
            {a?.submissionRate === null || !a ? <p className="text-sm">Not available</p> : <Progress value={a.submissionRate} label="Assignment completion" />}
            <Explain>{a ? `${a.submittedCount} handed in out of ${a.assignedCount} assignments set for this student that are past their due date or already handed in. Work never opened counts as not handed in once it is due. Cancelled assignments are left out.` : 'Not available.'}</Explain>
          </div>
          <div>
            <p className="text-sm font-semibold">Average marks on released evaluations</p>
            <p className="text-sm">{pct(a?.averageMarksPercentage ?? o.assignmentAveragePercentage)}</p>
            <Explain>The mean percentage of evaluations you have published, {a ? `${a.evaluatedCount} so far` : 'count not available'}. Drafts are not counted.</Explain>
          </div>
          <div>
            <p className="text-sm font-semibold">Examination performance</p>
            <p className="text-sm">{d.examinations && d.examinations.attemptedCount ? `${pct(d.examinations.averageScorePercentage)} average over ${d.examinations.attemptedCount} released ${d.examinations.attemptedCount === 1 ? 'result' : 'results'}` : 'No examination results released'}</p>
            <Explain>Only results the platform has released to the student are included.</Explain>
          </div>
        </div>
      </Card>
      <Card title="Learning activity">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><Fact label="Days with recorded learning activity">{o.activeLearningDays}</Fact><Explain>Distinct days among the student’s most recent 500 recorded learning events. It counts days, not hours.</Explain></div>
          <div><Fact label="Lesson watch time recorded">{o.totalLearningMinutes} min</Fact><Explain>Video time the lesson player reported as watched. It is not study time and is not estimated from page visits.</Explain></div>
        </dl>
        <Explain>A trend over time is not available: the platform gives tutors totals, not a dated series.</Explain>
      </Card>
      <p className="text-xs text-slate-500">No overall score is shown. Course completion, assignment marks and examination marks measure different things, so they are not averaged into one number.</p>
    </div>
  );
}

export const StudentProgressPage = ({ studentId }: { studentId: string }) => (
  <StudentFrame studentId={studentId} title="Academic progress">{(d) => <StudentProgressChart d={d} />}</StudentFrame>
);

// ------------------------------------------------------------------ attendance

/** Attendance from the registers of the tutor's own classes, counted as the report card counts it. */
export function StudentAttendanceSummary({ studentId }: { studentId: string }) {
  const card = useApi<ReportCardData>(reportCardPath.tutor(studentId));
  return (
    <Card title="Attendance">
      {card.isError ? <ErrorState message={card.error.message} onRetry={() => void card.refetch()} />
        : !card.data ? <LoadingState label="Loading attendance" />
        : <p className="text-sm font-semibold">{attendanceLine(card.data.attendance)}</p>}
      <p className="mt-2 text-xs text-slate-500">Counted from the registers of classes on your courses. Present and late count as attended. Mark a register from the class page once the class has started.</p>
    </Card>
  );
}
export const StudentAttendancePage = ({ studentId }: { studentId: string }) => (
  <StudentFrame studentId={studentId} title="Attendance">{() => <StudentAttendanceSummary studentId={studentId} />}</StudentFrame>
);

// ------------------------------------------------------------------ assignments

export function StudentAssignmentHistory({ studentId }: { studentId: string }) {
  const w = useStudentWork(studentId);
  if (w.loading) return <LoadingState label="Loading assignments" />;
  if (w.failed && !w.rows.length) return <ErrorState message={w.failed} onRetry={w.retry} />;
  if (!w.rows.length) return <EmptyState title="No assignment work on record">This student has not started any of your assignments. Assignments with no record cannot be listed.</EmptyState>;
  const rows = [...w.rows].sort((a, b) => Date.parse(b.assignment.dueAt ?? '1970-01-01') - Date.parse(a.assignment.dueAt ?? '1970-01-01') || b.submission.attemptNumber - a.submission.attemptNumber);
  return (
    <Card title="Assignment history">
      {w.failed && <p role="alert" className="mb-2 text-sm font-semibold text-red-700">{w.failed}</p>}
      <Table
        head={['Assignment', 'Course', 'Due', 'Submitted', 'Status', 'Evaluation', 'Marks', 'Feedback', 'Review']}
        rows={rows.map(({ assignment: a, submission: s }) => {
          const e = publishedEvaluation(s);
          return [
            <span key="t" className="font-semibold">{a.title}{s.attemptNumber > 1 && <span className="font-normal text-slate-500"> (attempt {s.attemptNumber})</span>}</span>,
            w.courseName(a.courseId) ?? 'Course',
            dateOnly(a.dueAt),
            isSubmitted(s) ? dateTime(s.submittedAt) : 'Not submitted',
            submissionLabel(s.submissionStatus),
            evaluationStatus(s),
            e && e.marksObtained !== undefined ? `${e.marksObtained} / ${e.maximumMarks ?? a.maximumMarks ?? '?'}` : 'Not released',
            e?.feedback ? <span key="f" className="block max-w-56 whitespace-pre-wrap">{e.feedback}</span> : '—',
            <Link key="r" href={`/tutor/submissions/${s.id}?assignmentId=${a.id}`} className="relative font-semibold text-(--accent) underline">Open<span className="sr-only"> {a.title}</span></Link>,
          ];
        })}
      />
      <p className="mt-3 text-xs text-slate-500">Only evaluations you have published are shown. Drafts and private notes stay in the evaluation screens. {w.truncated && 'Only your 30 most recent assignments are included. '}Open an entry to evaluate it or request a revision.</p>
    </Card>
  );
}
export const StudentAssignmentsPage = ({ studentId }: { studentId: string }) => (
  <StudentFrame studentId={studentId} title="Assignment performance">{() => <StudentAssignmentHistory studentId={studentId} />}</StudentFrame>
);

// ------------------------------------------------------------------ examinations

export function StudentExamHistory({ stats }: { stats: ExamStats | undefined }) {
  if (!stats) return <Unavailable title="Examination figures are not available" />;
  if (!stats.attemptedCount) return <EmptyState title="No examination results released">Results appear here once the platform has released them to the student. Unreleased results are never shown to tutors here.</EmptyState>;
  return (
    <div className="space-y-4">
      <Card title="Released examination results">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Fact label="Results released">{stats.attemptedCount}</Fact>
          <Fact label="Average">{pct(stats.averageScorePercentage)}</Fact>
          <Fact label="Highest">{pct(stats.highestScorePercentage)}</Fact>
          <Fact label="Lowest">{pct(stats.lowestScorePercentage)}</Fact>
          <Fact label="Passed">{pct(stats.passPercentage)}</Fact>
        </dl>
      </Card>
      <Unavailable title="Individual results are not available">The platform gives tutors summary figures only. Each examination’s name, subject, date, marks and maximum marks are not provided, so no history table is built. Answer keys and examination content are never shown.</Unavailable>
    </div>
  );
}
export const StudentExamsPage = ({ studentId }: { studentId: string }) => (
  <StudentFrame studentId={studentId} title="Examination performance">{(d) => <StudentExamHistory stats={d.examinations} />}</StudentFrame>
);

// ------------------------------------------------------------------ activity

export function StudentActivityTimeline({ studentId }: { studentId: string }) {
  const w = useStudentWork(studentId);
  if (w.loading) return <LoadingState label="Loading activity" />;
  if (w.failed && !w.rows.length) return <ErrorState message={w.failed} onRetry={w.retry} />;
  const events = timeline(w.rows);
  return (
    <div className="space-y-4">
      <Card title="Recorded events">
        {w.failed && <p role="alert" className="mb-2 text-sm font-semibold text-red-700">{w.failed}</p>}
        {!events.length ? <EmptyState title="No events recorded">Submissions, released evaluations and revision requests for your assignments appear here with their real times.</EmptyState> : (
          <ol className="space-y-2">
            {events.map((e) => (
              <li key={e.key} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <Link href={e.href} className="font-semibold text-(--accent) underline">{e.text}</Link>
                <time dateTime={e.at} className="text-xs text-slate-600">{dateTime(e.at)}</time>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Unavailable title="Other activity is not available to tutors">
        Course enrolment, lesson completion, examination completion and class attendance have no tutor-facing record, so they are not listed. Study time is never estimated from page visits or browser activity.
      </Unavailable>
    </div>
  );
}
export const StudentActivityPage = ({ studentId }: { studentId: string }) => (
  <StudentFrame studentId={studentId} title="Learning activity">{() => <StudentActivityTimeline studentId={studentId} />}</StudentFrame>
);

