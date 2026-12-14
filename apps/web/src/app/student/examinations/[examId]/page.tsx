'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CourseGate } from '@/components/course/CourseGate';
import { Badge } from '@/components/student/badge';
import { buttonClass, Card } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useInstructions } from '@/hooks/exam';
import { useCourseSubjects, useExaminations } from '@/hooks/student';
import { availability, policyFacts, progressOf, type ExamInstructions } from '@/lib/exam';
import type { Tone } from '@/lib/student';

const BADGE = { OPEN: { label: 'Available Now', tone: 'good' }, UPCOMING: { label: 'Upcoming', tone: 'info' }, CLOSED: { label: 'Closed', tone: 'neutral' } } as const satisfies Record<string, { label: string; tone: Tone }>;

function Details({ exam }: { exam: ExamInstructions }) {
  const when = useDeadline();
  // The list carries the course, question count and attempt limit that the instructions do not.
  const listed = useExaminations().data?.find((e) => e.id === exam.examinationId);
  const meta = useCourseSubjects(listed?.courseId ? [listed.courseId] : []).metaOf(listed?.courseId ?? '');
  const state = availability(exam);
  const policy = listed ? policyFacts(listed) : null;
  const mine = listed ? progressOf(listed) : null;
  const facts: [string, string][] = [
    ['Course', listed?.courseId ? (meta?.courseName ?? '…') : 'Not specified'],
    ['Subject', meta?.subjectName ?? 'Not specified'],
    ['Opens', when(exam.startAt)],
    ['Closes', when(exam.endAt)],
    ['Duration', `${exam.durationMinutes} minutes`],
    ['Total questions', policy?.questionCount?.toString() ?? 'Not specified'],
    ['Maximum marks', String(exam.totalMarks)],
    ['Passing marks', exam.passingMarks ? String(exam.passingMarks) : 'Not specified'],
    ['Negative marking', policy?.negativeMarking ?? 'Not specified'],
    ['Attempts allowed', policy ? String(policy.attemptLimit) : 'Not specified'],
    ['Attempts used', mine ? String(mine.used) : 'Not specified'],
  ];
  return (
    <>
      <Link href="/student/examinations" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Examinations</Link>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-lg font-bold break-words">{exam.title}</h2>
          <Badge {...BADGE[state]} />
        </div>
        <dl className="my-4 grid grid-cols-2 gap-3 text-sm lg:grid-cols-5">
          {facts.map(([term, value]) => <div key={term}><dt className="text-xs text-slate-500">{term}</dt><dd className="font-semibold">{value}</dd></div>)}
        </dl>
        {mine?.running && <Link href={`/student/examinations/${exam.examinationId}/attempt?attempt=${encodeURIComponent(mine.running.id)}`} className={buttonClass('accent')}>Resume examination</Link>}
        {state === 'OPEN' && !mine?.running && (mine && !mine.left
          ? <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold">You have used all your attempts.</p>
          : <Link href={`/student/examinations/${exam.examinationId}/instructions`} className={buttonClass('accent')}>Read instructions</Link>)}
        {state === 'UPCOMING' && <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold">Opens {when(exam.startAt)}.</p>}
        {state === 'CLOSED' && <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold">This examination is closed.</p>}
        {state === 'OPEN' && <p className="mt-2 text-xs text-slate-500">You can start from the instructions page. The server checks your attempts and the time when you start.</p>}
      </Card>
      <Card title="Instructions">
        <p className="text-sm break-words whitespace-pre-wrap">{exam.description ?? 'No instructions were provided.'}</p>
      </Card>
      <Card title="Results">
        {mine?.released
          ? <p className="text-sm">Attempt {mine.released.attemptNumber}: <Link href={`/student/examinations/results/${mine.released.id}`} className="font-semibold text-(--accent)">View result</Link></p>
          : <p className="text-sm text-slate-600">Results appear here once your tutor releases them.</p>}
        <Link href="/student/examinations/results" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">Results and performance →</Link>
      </Card>
    </>
  );
}

export default function ExaminationPage() {
  const { examId } = useParams<{ examId: string }>();
  // The API refuses this for an examination that was not set for this student.
  return <CourseGate query={useInstructions(examId)} thing="examination">{(exam) => <Details exam={exam} />}</CourseGate>;
}
