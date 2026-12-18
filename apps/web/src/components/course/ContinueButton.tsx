'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { learningPaths } from '@/lib/course';
import { Button, buttonClass } from '../ui';

export interface ContinueResponse {
  resumeLesson: { id: string } | null;
  firstLessonId?: string | null;
  allCompleted?: boolean;
  hasPublishedLessons?: boolean;
}

/** Asks the API where this learner left off, then opens that lesson directly (never statistics). */
export function ContinueButton({ courseId, label, variant = 'accent' }: { courseId: string; label: string; variant?: 'accent' | 'outline' }) {
  const router = useRouter();
  const pathname = usePathname();
  const paths = learningPaths(pathname);

  const resume = useMutation({
    mutationFn: () => api<ContinueResponse>(`/learning/courses/${encodeURIComponent(courseId)}/continue`),
    onSuccess: (data) => {
      if (data.resumeLesson) {
        router.push(paths.lessonHref(courseId, data.resumeLesson.id));
      }
    },
  });

  const allCompleted = resume.data?.allCompleted === true;
  const noLessons = Boolean(resume.data && !resume.data.resumeLesson && !allCompleted);

  return (
    <div className="space-y-2">
      <Button variant={variant} busy={resume.isPending} onClick={() => !resume.isPending && resume.mutate()}>
        {label}
      </Button>
      {resume.isError && <p role="alert" className="text-xs text-red-600">{resume.error.message}</p>}
      {allCompleted && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
          <p className="font-semibold">You have completed all available lessons in this course.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {resume.data?.firstLessonId && (
              <Link href={paths.lessonHref(courseId, resume.data.firstLessonId)} className={buttonClass('outline')}>
                Review Lessons
              </Link>
            )}
            <Link href={paths.courseProgressHref(courseId)} className={buttonClass('outline')}>View Course Progress</Link>
            <Link href={paths.certificatesHref} className={buttonClass('outline')}>View Certificate</Link>
          </div>
        </div>
      )}
      {noLessons && (
        <p role="status" className="text-xs text-amber-800">
          This course does not have any published lessons available yet. Please check back later.
        </p>
      )}
    </div>
  );
}
