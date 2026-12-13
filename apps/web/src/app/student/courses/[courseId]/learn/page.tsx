'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { CourseGate } from '@/components/course/CourseGate';
import { useApi } from '@/components/query';
import { buttonClass, EmptyState, LoadingState } from '@/components/ui';

interface Resume { resumeLesson: { id: string } | null }

function Open({ lesson }: { lesson: Resume['resumeLesson'] }) {
  const router = useRouter();
  const id = lesson?.id;
  // Replaced, not pushed: Back should leave the course, not bounce here again.
  useEffect(() => {
    if (id) router.replace(`/student/learning/${id}`);
  }, [id, router]);
  if (id) return <LoadingState label="Opening your lesson" />;
  return (
    <EmptyState title="This course has no published lessons yet">
      <Link href="/student/courses" className={buttonClass('accent')}>Back to My Courses</Link>
    </EmptyState>
  );
}

/** Opens a course where the student left off. */
export default function LearnCoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  const resume = useApi<Resume>(`/learning/courses/${encodeURIComponent(courseId)}/continue`, { refetchOnMount: 'always' });
  // A cached answer could point at a lesson the student has since moved past.
  return (
    <CourseGate query={resume}>
      {(data) => (resume.isFetchedAfterMount ? <Open lesson={data.resumeLesson} /> : <LoadingState label="Opening your lesson" />)}
    </CourseGate>
  );
}
