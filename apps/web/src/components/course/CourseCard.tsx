'use client';

import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { courseState, learningPaths, STATE_LABEL, type CourseMeta } from '@/lib/course';
import { formatDay, formatWhen, type LearningCourse } from '@/lib/student';
import { Badge } from '../student/badge';
import { Progress } from '../ui';
import { ContinueButton } from './ContinueButton';

const words = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

// The API has no course images, so the cover is a colour picked from the subject with a neutral icon.
const COVERS = ['bg-blue-100 text-blue-800', 'bg-violet-100 text-violet-800', 'bg-amber-100 text-amber-900', 'bg-emerald-100 text-emerald-800', 'bg-rose-100 text-rose-800'];
const coverOf = (name: string) => COVERS[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % COVERS.length];

export function CourseCard({ course, meta, enrolmentStatus, enrolledAt, tutor, cover, describe }: {
  course: LearningCourse; meta?: CourseMeta; enrolmentStatus?: string; enrolledAt?: string; tutor?: string; cover?: boolean; describe?: boolean;
}) {
  const pathname = usePathname();
  const paths = learningPaths(pathname);
  const state = courseState(course);
  const facts = [meta?.subjectName, meta?.educationLevelName, meta?.estimatedHours ? `${meta.estimatedHours} hours` : null].filter(Boolean);
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
      {cover && (
        <div aria-hidden className={`flex h-20 items-center justify-center rounded-lg ${coverOf(meta?.subjectName ?? course.courseName)}`}>
          <BookOpen className="size-8" />
        </div>
      )}
      <div className="flex items-start gap-3">
        {!cover && <span className="rounded-lg bg-(--accent-soft) p-3 text-(--accent)"><BookOpen className="size-5" aria-hidden /></span>}
        <div className="min-w-0 flex-1">
          <Link href={paths.courseHref(course.courseId)} className="block text-sm font-bold hover:underline wrap-anywhere">{course.courseName}</Link>
          <p className="text-xs text-slate-500">{facts.join(' · ')}</p>
          {tutor && <p className="text-xs text-slate-500">Tutor: {tutor}</p>}
        </div>
        <Badge {...STATE_LABEL[state]} />
      </div>
      {describe && course.shortDescription && <p className="line-clamp-2 text-sm text-slate-600 wrap-anywhere">{course.shortDescription}</p>}
      {course.totalRequiredLessons > 0
        ? (
          <>
            <Progress value={course.progressPercentage} label={`${course.courseName} progress`} />
            <p className="text-xs text-slate-500">{course.completedLessons} of {course.totalRequiredLessons} required lessons completed</p>
          </>
        )
        : <p className="text-xs text-slate-500">No required lessons to measure progress against.</p>}
      <p className="text-xs text-slate-500">
        {[
          enrolmentStatus && `Enrolment: ${words(enrolmentStatus)}`,
          enrolledAt && `Enrolled ${formatDay(enrolledAt)}`,
          course.lastAccessedAt ? `Last opened ${formatWhen(course.lastAccessedAt)}` : 'Not opened yet',
        ].filter(Boolean).join(' · ')}
      </p>
      <div className="mt-auto">
        <ContinueButton variant="outline" courseId={course.courseId} label={state === 'COMPLETED' ? 'Review Course' : state === 'IN_PROGRESS' ? 'Continue Learning' : 'Start Learning'} />
      </div>
    </li>
  );
}
