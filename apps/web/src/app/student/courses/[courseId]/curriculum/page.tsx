'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ContinueButton } from '@/components/course/ContinueButton';
import { CourseGate } from '@/components/course/CourseGate';
import { CurriculumTree } from '@/components/course/CurriculumTree';
import { buttonClass, ErrorState } from '@/components/ui';
import { useContentTree, useOutline } from '@/hooks/student';
import { studentResources } from '@/lib/course';

export default function CurriculumPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const outline = useOutline(courseId);
  const tree = useContentTree(courseId);
  const lessons = tree.data?.modules.flatMap((m) => m.lessons);
  const resourceCount = lessons && ((lessonId: string) => studentResources(lessons.find((l) => l.id === lessonId)?.resources).length);

  return (
    <CourseGate query={outline}>
      {({ course, modules }) => (
        <>
          <Link href={`/student/courses/${courseId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Course details</Link>
          <h2 className="text-lg font-bold">{course.courseName}: curriculum</h2>
          <div className="flex flex-wrap items-start gap-2">
            {modules.some((m) => m.lessons.length) && <ContinueButton courseId={courseId} label="Continue Learning" />}
            <Link href={`/student/courses/${courseId}/materials`} className={buttonClass('outline')}>Learning Materials</Link>
          </div>
          {tree.isError && <ErrorState message="Resource indicators could not be loaded." onRetry={() => void tree.refetch()} />}
          <CurriculumTree modules={modules} resourceCount={resourceCount} />
        </>
      )}
    </CourseGate>
  );
}
