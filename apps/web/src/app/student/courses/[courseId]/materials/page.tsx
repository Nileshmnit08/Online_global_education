'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CourseGate } from '@/components/course/CourseGate';
import { MaterialRow } from '@/components/course/MaterialRow';
import { Query } from '@/components/query';
import { Card, EmptyState } from '@/components/ui';
import { useContentTree, useOutline } from '@/hooks/student';
import { studentResources, type OutlineModule } from '@/lib/course';

function Materials({ courseId, modules }: { courseId: string; modules: OutlineModule[] }) {
  const tree = useContentTree(courseId);
  return (
    <Query query={tree}>
      {(content) => {
        const resourcesOf = new Map(content.modules.flatMap((m) => m.lessons.map((l) => [l.id, studentResources(l.resources)] as const)));
        const groups = modules
          .map((module) => ({ module, lessons: module.lessons.filter((l) => resourcesOf.get(l.id)?.length) }))
          .filter((g) => g.lessons.length);
        if (!groups.length) return <EmptyState title="No materials available yet">Files and links your tutor shares appear here.</EmptyState>;
        return (
          <div className="space-y-4">
            {groups.map(({ module, lessons }) => (
              <Card key={module.id} title={module.title}>
                <ul className="divide-y divide-slate-100">
                  {lessons.flatMap((lesson) => resourcesOf.get(lesson.id)!.map((link) => (
                    <MaterialRow key={link.id} lessonId={lesson.id} link={link} context={lesson.title} />
                  )))}
                </ul>
              </Card>
            ))}
          </div>
        );
      }}
    </Query>
  );
}

export default function MaterialsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const outline = useOutline(courseId);
  return (
    <CourseGate query={outline}>
      {({ course, modules }) => (
        <>
          <Link href={`/student/courses/${courseId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Course details</Link>
          <h2 className="text-lg font-bold">{course.courseName}: learning materials</h2>
          <Materials courseId={courseId} modules={modules} />
        </>
      )}
    </CourseGate>
  );
}
