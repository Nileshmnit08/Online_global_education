'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTutorNames } from '@/hooks/discovery';
import { useLearningCourses } from '@/hooks/student';
import { learningPaths, type Outline } from '@/lib/course';
import { formatWhen } from '@/lib/student';
import { buttonClass, Card, ErrorState, LoadingState, Progress } from '../ui';

export function LearningHeader({ courseId, outline }: { courseId: string; outline?: Outline }) {
  const pathname = usePathname();
  const paths = learningPaths(pathname);
  const courses = useLearningCourses();
  const tutor = useTutorNames()(courseId);
  const summary = courses.data?.find((c) => c.courseId === courseId);
  const modules = outline?.modules;
  const lessons = modules?.reduce((sum, m) => sum + m.lessons.length, 0);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold wrap-anywhere">{outline?.course.courseName ?? summary?.courseName ?? 'Course'}</h2>
          <p className="text-xs text-slate-500">
            {[
              tutor && `Tutor: ${tutor}`,
              modules && `${modules.length} ${modules.length === 1 ? 'module' : 'modules'}`,
              lessons !== undefined && `${lessons} ${lessons === 1 ? 'lesson' : 'lessons'}`,
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Link href={paths.coursesBase} className={buttonClass('outline')}>Back to My Courses</Link>
      </div>
      {summary && summary.totalRequiredLessons > 0 && <Progress value={summary.progressPercentage} label="Course progress" />}
    </Card>
  );
}

export function ProgressPanel({ courseId, outline, moduleId }: { courseId: string; outline?: Outline; moduleId?: string }) {
  const courses = useLearningCourses();
  const summary = courses.data?.find((c) => c.courseId === courseId);
  const module = outline?.modules.find((m) => m.id === moduleId);
  const moduleDone = module?.lessons.filter((l) => l.progress?.lessonStatus === 'COMPLETED').length;
  const last = outline?.modules.flatMap((m) => m.lessons).find((l) => l.id === summary?.lastAccessedLessonId);

  const facts = summary && [
    // Only required lessons count towards progress; the API applies the same rule.
    ['Required lessons completed', `${summary.completedLessons} of ${summary.totalRequiredLessons}`],
    ['Course progress', summary.totalRequiredLessons ? `${Math.round(summary.progressPercentage)}%` : 'No required lessons'],
    ['This module', module ? `${moduleDone} of ${module.lessons.length} lessons` : '—'],
    ['Last opened lesson', last?.title ?? '—'],
    ['Last learning activity', summary.lastAccessedAt ? formatWhen(summary.lastAccessedAt) : '—'],
  ];

  return (
    <Card title="Your progress">
      {courses.isError ? <ErrorState message="Your progress could not be loaded." onRetry={() => void courses.refetch()} />
        : !courses.data ? <LoadingState label="Loading progress" />
        : facts ? (
          <>
            {summary.totalRequiredLessons > 0 && summary.completedLessons >= summary.totalRequiredLessons && (
              <p role="status" className="mb-2 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">Course completed</p>
            )}
            <dl className="space-y-2 text-sm">
              {facts.map(([term, value]) => (
                <div key={term} className="flex justify-between gap-3">
                  <dt className="text-slate-500">{term}</dt>
                  <dd className="min-w-0 text-right font-semibold wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : <p className="text-sm text-slate-500">Progress is not available for this course.</p>}
    </Card>
  );
}
