'use client';

import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { courseState, STATE_LABEL, type CourseMeta } from '@/lib/course';
import { formatWhen, type LearningCourse } from '@/lib/student';
import { Badge } from '../student/badge';
import { Progress } from '../ui';
import { ContinueButton } from './ContinueButton';

const words = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

export function CourseCard({ course, meta, enrolmentStatus }: { course: LearningCourse; meta?: CourseMeta; enrolmentStatus?: string }) {
  const state = courseState(course);
  const facts = [meta?.subjectName, meta?.educationLevelName, meta?.estimatedHours ? `${meta.estimatedHours} hours` : null].filter(Boolean);
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start gap-3">
        {/* The API has no course images; a neutral icon stands in. */}
        <span className="rounded-lg bg-(--accent-soft) p-3 text-(--accent)"><BookOpen className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <Link href={`/student/courses/${course.courseId}`} className="block text-sm font-bold hover:underline">{course.courseName}</Link>
          <p className="text-xs text-slate-500">{facts.join(' · ')}</p>
        </div>
        <Badge {...STATE_LABEL[state]} />
      </div>
      {course.totalRequiredLessons > 0
        ? <Progress value={course.progressPercentage} label={`${course.courseName} progress`} />
        : <p className="text-xs text-slate-500">No required lessons to measure progress against.</p>}
      <p className="text-xs text-slate-500">
        {[
          enrolmentStatus && `Enrolment: ${words(enrolmentStatus)}`,
          course.lastAccessedAt ? `Last opened ${formatWhen(course.lastAccessedAt)}` : 'Not opened yet',
        ].filter(Boolean).join(' · ')}
      </p>
      <div className="mt-auto">
        <ContinueButton variant="outline" courseId={course.courseId} label={state === 'COMPLETED' ? 'Review Course' : state === 'IN_PROGRESS' ? 'Continue Learning' : 'Start Learning'} />
      </div>
    </li>
  );
}
