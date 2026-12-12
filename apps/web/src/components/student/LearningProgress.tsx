'use client';

import { useCourseSubjects, useLearningCourses } from '@/hooks/student';
import { lessonProgress, subjectProgress, type LearningCourse } from '@/lib/student';
import { Query } from '../query';
import { Card, CardLink, EmptyState, ErrorState, LoadingState, Progress, Unavailable } from '../ui';

// The analytics subject endpoint always returns an empty list, so subjects are
// added up here from the same lesson counts as the overall figure.
function BySubject({ courses }: { courses: LearningCourse[] }) {
  const { loading, failed, subjectOf } = useCourseSubjects(courses.map((c) => c.courseId));
  if (loading) return <LoadingState />;
  if (failed.length) return <ErrorState message="Subjects could not be loaded." onRetry={() => failed.forEach((q) => void q.refetch())} />;
  const rows = subjectProgress(courses, subjectOf);
  return rows.length ? (
    <ul className="space-y-3">
      {rows.map((s) => (
        <li key={s.subject}>
          <p className="flex justify-between text-sm font-semibold">
            {s.subject}
            <span className="text-xs font-normal text-slate-500">{s.completed} of {s.total} lessons</span>
          </p>
          <Progress value={(s.completed / s.total) * 100} label={`${s.subject} progress`} />
        </li>
      ))}
    </ul>
  ) : <EmptyState title="No subject progress yet" />;
}

export function LearningProgress() {
  const courses = useLearningCourses();
  return (
    <Card title="Learning Progress" action={<CardLink href="/student/progress" />}>
      <Query query={courses}>
        {(list) => {
          const overall = lessonProgress(list);
          return (
            <>
              {overall && (
                <p className="mb-3 text-sm">
                  <strong>{overall.completed}</strong> lessons completed, <strong>{overall.total - overall.completed}</strong> pending
                </p>
              )}
              <BySubject courses={list} />
            </>
          );
        }}
      </Query>
      <div className="mt-3">
        <Unavailable title="Progress trend not available">The API does not keep a history of progress over time.</Unavailable>
      </div>
    </Card>
  );
}
