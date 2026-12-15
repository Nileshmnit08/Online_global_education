'use client';

import { BookOpen, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useCourse, useCourseContent, useEnrol, useSubjects, useTutors } from '@/hooks/discovery';
import { useT } from '@/i18n/client';
import { lessonTypeLabel } from '@/i18n/labels';
import { useCourseEnrolments } from '@/hooks/student';
import { ApiError } from '@/lib/api';
import {
  enrolmentFor, enrolProblem, filterQuery, languageName, outcomesOf, parseFilters, previewText, words,
  type CatalogueCourse, type CourseContent,
} from '@/lib/discovery';
import { enrolmentLabel, formatDay, openEnrolment } from '@/lib/student';
import { Badge } from '../student/badge';
import { CancelEnrolment } from '../student/CancelEnrolment';
import { Button, buttonClass, Card, EmptyState, ErrorState, LoadingState } from '../ui';
import { TutorSummaries } from './tutor-summary';

export function Enrolment({ course }: { course: CatalogueCourse }) {
  const mine = useCourseEnrolments();
  const enrol = useEnrol(course.id);
  const [confirming, setConfirming] = useState(false);

  if (mine.isError) return <ErrorState message="Your enrolment status could not be checked." onRetry={() => void mine.refetch()} />;
  if (!mine.data) return <LoadingState label="Checking your enrolment" />;

  const state = enrolmentFor(course, mine.data);
  const record = openEnrolment(mine.data, course.id);
  const recorded = record?.createdAt && (
    <p className="text-xs text-slate-500">Enrolled on {formatDay(record.createdAt)} · Status: {enrolmentLabel(record.status).label}</p>
  );
  const myCourses = <Link href="/student/courses" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">View My Courses</Link>;
  const cancel = record?.canCancel && <CancelEnrolment enrolmentId={record.id} />;

  if (state === 'ENROLLED') {
    return (
      <div className="space-y-2">
        {enrol.isSuccess && (
          <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-green-900">
            <p role="status" className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="size-5 shrink-0" aria-hidden />Enrolment confirmed. The course is now in My Courses.</p>
            <p className="mt-1 break-words text-xs">
              {[course.courseName, `${course.lessonCount} ${course.lessonCount === 1 ? 'lesson' : 'lessons'}`, course.estimatedHours ? `${course.estimatedHours} hours` : null, `${words(course.difficultyLevel)} level`].filter(Boolean).join(' · ')}
            </p>
            <Link href="/courses" className="inline-flex min-h-11 items-center text-sm font-semibold underline">Continue browsing</Link>
          </div>
        )}
        <p role="status" className="text-sm font-semibold">You are enrolled in this course.</p>
        {recorded}
        <div className="flex flex-wrap items-center gap-3">
          {course.publishedVersionId
            ? <Link href={`/student/courses/${course.id}`} className={buttonClass('accent')}>Go to course</Link>
            : <p className="text-xs text-slate-500">Its lessons are not published yet.</p>}
          {myCourses}
          {cancel}
        </div>
      </div>
    );
  }
  if (state === 'PENDING') {
    return (
      <div className="space-y-2">
        <p role="status" className="text-sm font-semibold">Your enrolment is waiting for approval.</p>
        {recorded}
        {myCourses}
        {cancel}
      </div>
    );
  }
  if (state === 'CLOSED') return <p className="text-sm text-slate-600">Enrolment is not open: this course has no published lessons yet.</p>;
  const cancelled = mine.data.find((e) => e.courseId === course.id && e.status === 'DROPPED');

  const problem = enrol.error ? enrolProblem(enrol.error.message) : null;
  return (
    <div className="space-y-2">
      {cancelled && <p role="status" className="text-sm text-slate-600">You cancelled your enrolment{cancelled.actualEndDate ? ` on ${formatDay(cancelled.actualEndDate)}` : ''}. You can enrol again.</p>}
      {confirming ? (
        <div role="group" aria-label="Confirm enrolment" className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm">Enrol in “{course.courseName}”? It will be added to My Courses.</p>
          <Button variant="accent" busy={enrol.isPending} onClick={() => enrol.mutate(undefined, { onSettled: () => setConfirming(false) })}>Confirm enrolment</Button>
          <Button variant="outline" disabled={enrol.isPending} onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      ) : (
        <Button variant="accent" onClick={() => { enrol.reset(); setConfirming(true); }}>Enrol in this course</Button>
      )}
      {problem && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {problem.message}{' '}
          {problem.prerequisiteId && <Link href={`/student/explore/${problem.prerequisiteId}`} className="font-semibold underline">View the prerequisite course</Link>}
        </p>
      )}
    </div>
  );
}

export function Curriculum({ content }: { content: CourseContent }) {
  const t = useT();
  if (!content.modules.length) return <EmptyState title={t('catalogue.details.noModules')} />;
  return (
    <ol className="space-y-2">
      {content.modules.map((m, i) => (
        <li key={m.id}>
          <details open={i === 0} className="rounded-xl border border-slate-200">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm font-semibold">
              <span className="min-w-0 break-words">{m.title}</span>
              <span className="shrink-0 text-xs font-normal text-slate-500">{t('catalogue.lessons', { count: m.lessons.length })}</span>
            </summary>
            {m.description && <p className="px-3 pb-2 text-xs text-slate-600">{m.description}</p>}
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {m.lessons.map((l) => (
                <li key={l.id} className="px-3 py-2 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 break-words">{l.title}{l.isPreview && <span className="ml-2"><Badge label={t('catalogue.details.freePreview')} tone="good" /></span>}</span>
                    <span className="shrink-0 text-xs text-slate-500">{[lessonTypeLabel(t, l.lessonType), l.durationMinutes ? t('catalogue.minutes', { count: l.durationMinutes }) : null].filter(Boolean).join(' · ')}</span>
                  </div>
                  {l.isPreview && previewText(l) && (
                    <details className="mt-1">
                      <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-(--accent)">{t('catalogue.details.readPreview')}<span className="sr-only">{t('catalogue.details.previewOf', { title: l.title })}</span></summary>
                      <p className="whitespace-pre-line break-words text-sm text-slate-700">{previewText(l)}</p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ol>
  );
}

function Tutors({ courseId }: { courseId: string }) {
  const tutors = useTutors(courseId);
  const subjects = useSubjects();
  if (tutors.isError) return <ErrorState message={tutors.error.message} onRetry={() => void tutors.refetch()} />;
  if (!tutors.data) return <LoadingState label="Loading tutors" />;
  if (!tutors.data.tutors.length) return <EmptyState title="No published tutor profile is linked to this course yet" />;
  return <TutorSummaries tutors={tutors.data.tutors} subjects={subjects.data?.items ?? []} />;
}

function Details({ course }: { course: CatalogueCourse }) {
  const subjects = useSubjects();
  // Without a published version the content route answers 404, so it is not asked.
  const content = useCourseContent(course.publishedVersionId ? course.id : null);
  const category = subjects.data?.items.find((s) => s.id === course.subjectId)?.subjectCategory;
  const facts: [string, string][] = [
    ['Category', category ?? 'Not specified'],
    ['Subject', course.subjectName ?? 'Not specified'],
    ['Difficulty', words(course.difficultyLevel)],
    ['Academic level', course.educationLevelName ?? 'Not specified'],
    ['Duration', course.estimatedHours ? `${course.estimatedHours} hours` : 'Not specified'],
    ['Lessons', `${course.lessonCount} in ${course.moduleCount} ${course.moduleCount === 1 ? 'module' : 'modules'}`],
    ['Language', languageName(course.languageCode)],
    ['Price', 'Not published'],
    ['Availability', course.status === 'PUBLISHED' && course.publishedVersionId ? 'Open for enrolment' : 'Not open'],
  ];
  const outcomes = content.data ? outcomesOf(content.data.modules) : [];

  function ready(render: (data: CourseContent) => React.ReactNode, none: string) {
    if (!course.publishedVersionId) return <EmptyState title={none} />;
    if (content.isError) return <ErrorState message={content.error.message} onRetry={() => void content.refetch()} />;
    return content.data ? render(content.data) : <LoadingState label="Loading curriculum" />;
  }

  return (
    <>
      <Card>
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-(--accent-soft) p-4 text-(--accent)"><BookOpen className="size-6" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-bold">{course.courseName}</h2>
            <p className="text-xs text-slate-500">{course.courseCode}</p>
          </div>
        </div>
        <dl className="my-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {facts.map(([term, value]) => (
            <div key={term} className="min-w-0"><dt className="text-xs text-slate-500">{term}</dt><dd className="break-words font-semibold">{value}</dd></div>
          ))}
        </dl>
        {!!course.prerequisites?.length && (
          <p className="mb-3 text-sm text-slate-600">
            Requires: {course.prerequisites.map((p, i) => (
              <span key={p.id}>{i > 0 && ', '}{p.title ? <Link href={`/student/explore/${p.id}`} className="font-semibold underline">{p.title}</Link> : 'a course that is not currently available'}</span>
            ))}
          </p>
        )}
        <Enrolment course={course} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Card title="Overview">
            <p className="whitespace-pre-line break-words text-sm text-slate-700">{course.shortDescription ?? 'No description yet.'}</p>
          </Card>
          <Card title="Learning outcomes">
            {ready(() => outcomes.length ? (
              <ul className="space-y-1">
                {outcomes.map((o) => (
                  <li key={o} className="flex gap-2 text-sm"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden /><span className="min-w-0 break-words">{o}</span></li>
                ))}
              </ul>
            ) : <EmptyState title="No learning outcomes listed" />, 'No learning outcomes listed')}
          </Card>
          <Card title="Curriculum">{ready((data) => <Curriculum content={data} />, 'Curriculum not published yet')}</Card>
        </div>
        <Card title="Tutors teaching this course" className="self-start"><Tutors courseId={course.id} /></Card>
      </div>
    </>
  );
}

export function ExploreDetails({ courseId }: { courseId: string }) {
  const course = useCourse(courseId);
  // Return to the search the visitor came from.
  const back = `/student/explore${filterQuery(parseFilters(useSearchParams()))}`;
  const link = <Link href={back} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Explore Courses</Link>;

  if (course.isError) {
    // A malformed, unknown or unpublished id: trying again cannot help.
    const gone = course.error instanceof ApiError && [400, 403, 404].includes(course.error.status);
    return (
      <>
        {link}
        {gone
          ? <EmptyState title="This course is not available">It may have been removed or not yet published.</EmptyState>
          : <ErrorState message={course.error.message} onRetry={() => void course.refetch()} />}
      </>
    );
  }
  return <>{link}{course.data ? <Details course={course.data} /> : <LoadingState label="Loading course" />}</>;
}
