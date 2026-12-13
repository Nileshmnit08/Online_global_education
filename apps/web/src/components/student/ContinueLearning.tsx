'use client';

import { CheckCircle2, Clock } from 'lucide-react';
import Link from 'next/link';
import { useLearningCourses, useLearningHistory, useOutline } from '@/hooks/student';
import { formatWhen, lastCompletedLesson, recentlyOpened, type LearningCourse, type LearningEvent } from '@/lib/student';
import { ContinueButton } from '../course/ContinueButton';
import { Query } from '../query';
import { Card, EmptyState, ErrorState, LoadingState, Progress } from '../ui';

/** The history holds lesson ids only, so the title comes from the course outline. */
function LastCompleted({ event, courseName }: { event: LearningEvent; courseName: string }) {
  const outline = useOutline(event.courseId);
  if (outline.isError) return <ErrorState message="Your last completed lesson could not be loaded." onRetry={() => void outline.refetch()} />;
  if (!outline.data) return <LoadingState label="Loading your last completed lesson" />;
  const lesson = outline.data.modules.flatMap((m) => m.lessons).find((l) => l.id === event.lessonId);
  return (
    <p className="flex items-start gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 wrap-anywhere">
        Last completed lesson: <strong>{lesson?.title ?? 'a lesson'}</strong> in {courseName} · {formatWhen(event.occurredAt)}
      </span>
    </p>
  );
}

function Recent({ courses }: { courses: LearningCourse[] }) {
  const history = useLearningHistory();
  const recent = recentlyOpened(courses);
  const completed = history.data && lastCompletedLesson(history.data, courses);
  const nameOf = (courseId: string) => courses.find((c) => c.courseId === courseId)!.courseName;

  if (!courses.length) return <EmptyState title="Nothing to continue yet">Enrol in a course to start learning.</EmptyState>;
  return (
    <div className="space-y-3">
      {recent.length ? (
        <ul className="divide-y divide-slate-100">
          {recent.map((c) => (
            <li key={c.courseId} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Link href={`/student/courses/${c.courseId}`} className="text-sm font-bold hover:underline wrap-anywhere">{c.courseName}</Link>
                {c.totalRequiredLessons > 0 && <Progress value={c.progressPercentage} label={`${c.courseName} recent progress`} />}
                <p className="flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="size-3" aria-hidden />Last learning: {formatWhen(c.lastAccessedAt!)}
                </p>
              </div>
              <ContinueButton courseId={c.courseId} label="Continue" />
            </li>
          ))}
        </ul>
      ) : <EmptyState title="You have not opened a lesson yet">Open a course below to begin.</EmptyState>}
      {history.isError && <ErrorState message="Your lesson history could not be loaded." onRetry={() => void history.refetch()} />}
      {completed && <LastCompleted event={completed} courseName={nameOf(completed.courseId)} />}
    </div>
  );
}

export function ContinueLearning() {
  const courses = useLearningCourses();
  return (
    <Card title="Continue Learning">
      <Query query={courses}>{(list) => <Recent courses={list} />}</Query>
    </Card>
  );
}
