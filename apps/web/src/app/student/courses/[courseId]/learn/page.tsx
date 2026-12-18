'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ContinueResponse } from '@/components/course/ContinueButton';
import { CourseGate } from '@/components/course/CourseGate';
import { useApi } from '@/components/query';
import { buttonClass, EmptyState, LoadingState } from '@/components/ui';
import { learningPaths } from '@/lib/course';

function Open({ courseId, data }: { courseId: string; data: ContinueResponse }) {
  const router = useRouter();
  const pathname = usePathname();
  const paths = learningPaths(pathname);
  const id = data.resumeLesson?.id;

  // Replaced, not pushed: Back should leave the course, not bounce here again.
  useEffect(() => {
    if (id) router.replace(paths.lessonHref(courseId, id));
  }, [id, courseId, paths, router]);

  if (id) return <LoadingState label="Opening your lesson" />;

  if (data.allCompleted) {
    return (
      <EmptyState title="You have completed all available lessons in this course.">
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {data.firstLessonId && (
            <Link href={paths.lessonHref(courseId, data.firstLessonId)} className={buttonClass('accent')}>
              Review Lessons
            </Link>
          )}
          <Link href={paths.courseProgressHref(courseId)} className={buttonClass('outline')}>View Course Progress</Link>
          <Link href={paths.certificatesHref} className={buttonClass('outline')}>View Certificate</Link>
        </div>
      </EmptyState>
    );
  }

  return (
    <EmptyState title="This course does not have any published lessons available yet. Please check back later.">
      <Link href={paths.coursesBase} className={buttonClass('accent')}>Back to My Courses</Link>
    </EmptyState>
  );
}

/** Opens a course where the learner left off. */
export default function LearnCoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  const resume = useApi<ContinueResponse>(`/learning/courses/${encodeURIComponent(courseId)}/continue`, { refetchOnMount: 'always' });
  // A cached answer could point at a lesson the learner has since moved past.
  return (
    <CourseGate query={resume}>
      {(data) => (resume.isFetchedAfterMount ? <Open courseId={courseId} data={data} /> : <LoadingState label="Opening your lesson" />)}
    </CourseGate>
  );
}
