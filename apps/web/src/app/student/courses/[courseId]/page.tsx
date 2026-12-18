'use client';

import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { ContinueButton } from '@/components/course/ContinueButton';
import { CourseGate } from '@/components/course/CourseGate';
import { CurriculumTree } from '@/components/course/CurriculumTree';
import { Query, useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { buttonClass, Card, CardLink, EmptyState, Progress } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useTutorNames } from '@/hooks/discovery';
import { useAssignments, useCourseEnrolments, useCourseSubjects } from '@/hooks/student';
import { courseState, learningPaths, STATE_LABEL, type OutlineModule } from '@/lib/course';
import { assignmentStatus, type LearningCourse } from '@/lib/student';

interface Overview {
  course: { courseName: string; shortDescription: string | null };
  progress: { progressPercentage: number; completedLessons: number; totalRequiredLessons: number; courseStatus: string } | null;
  modules: OutlineModule[];
}

function Assignments({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const paths = learningPaths(pathname);
  const assignments = useAssignments();
  const when = useDeadline();
  return (
    <section id="assignments" className="scroll-mt-20">
      <Card title="Assignments for this course" action={<CardLink href={paths.assignmentsBase} />}>
        <Query query={assignments}>
          {(all) => {
            const list = all.filter((a) => a.courseId === courseId);
            return list.length ? (
              <ul className="divide-y divide-slate-100">
                {list.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-xs text-slate-500">Due {when(a.dueAt)}</p>
                    </div>
                    <Badge {...assignmentStatus(a)} />
                    <Link href={`${paths.assignmentsBase}/${a.id}`} className="flex min-h-11 items-center font-semibold text-(--accent)" aria-label={`View assignment ${a.title}`}>View</Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No assignments for this course" />;
          }}
        </Query>
      </Card>
    </section>
  );
}

function Details({ courseId, overview: { course, progress, modules } }: { courseId: string; overview: Overview }) {
  const pathname = usePathname();
  const paths = learningPaths(pathname);
  const { metaOf } = useCourseSubjects([courseId]);
  const enrolments = useCourseEnrolments();
  const tutorNames = useTutorNames();
  const meta = metaOf(courseId);
  const enrolment = enrolments.data?.find((e) => e.courseId === courseId)?.status;
  const hasLessons = modules.some((m) => m.lessons.length);
  const counts: LearningCourse = {
    courseId, courseName: course.courseName, shortDescription: course.shortDescription,
    totalRequiredLessons: progress?.totalRequiredLessons ?? 0, completedLessons: progress?.completedLessons ?? 0,
    progressPercentage: progress?.progressPercentage ?? 0, courseStatus: progress?.courseStatus ?? 'NOT_STARTED',
  };
  const state = courseState(counts);
  const facts: [string, string][] = [
    ['Subject', meta?.subjectName ?? 'Not specified'],
    ['Academic level', meta?.educationLevelName ?? 'Not specified'],
    ['Duration', meta?.estimatedHours ? `${meta.estimatedHours} hours` : 'Not specified'],
    ['Tutor', tutorNames(courseId) ?? 'Not available'],
    ['Enrolment', enrolment ? enrolment.charAt(0) + enrolment.slice(1).toLowerCase() : 'Not specified'],
  ];
  const required = modules.flatMap((m) => m.lessons).filter((l) => l.isMandatory);
  const done = required.filter((l) => l.progress?.lessonStatus === 'COMPLETED').length;

  return (
    <>
      <Link href={paths.coursesBase} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← My Courses</Link>
      <Card>
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-(--accent-soft) p-4 text-(--accent)"><BookOpen className="size-6" aria-label="No course image" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">{course.courseName}</h2>
            <p className="text-sm text-slate-600">{course.shortDescription ?? 'No description yet.'}</p>
          </div>
          <Badge {...STATE_LABEL[state]} />
        </div>
        <dl className="my-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
          {facts.map(([term, value]) => (
            <div key={term}><dt className="text-xs text-slate-500">{term}</dt><dd className="font-semibold">{value}</dd></div>
          ))}
        </dl>
        {required.length > 0 ? (
          <>
            <Progress value={(done / required.length) * 100} label="Course progress" />
            <p className="mt-1 text-xs text-slate-500">{done} of {required.length} required lessons completed</p>
          </>
        ) : <p className="text-xs text-slate-500">No required lessons to measure progress against.</p>}
        {hasLessons && (
          <div className="mt-4 flex flex-wrap items-start gap-2">
            <ContinueButton courseId={courseId} label={state === 'COMPLETED' ? 'Review Course' : progress ? 'Continue Learning' : 'Start Learning'} />
            {!paths.tutorLearn && (
              <>
                <Link href={`/student/courses/${courseId}/curriculum`} className={buttonClass('outline')}>View Curriculum</Link>
                <Link href={`/student/courses/${courseId}/materials`} className={buttonClass('outline')}>Open Materials</Link>
              </>
            )}
            <a href="#assignments" className={buttonClass('outline')}>View Assignments</a>
            <Link href={paths.courseProgressHref(courseId)} className={buttonClass('outline')}>View Progress</Link>
          </div>
        )}
      </Card>
      <Card title="Curriculum">
        <CurriculumTree modules={modules} open="first" lessonHref={(id) => paths.lessonHref(courseId, id)} />
      </Card>
      <Assignments courseId={courseId} />
    </>
  );
}

export default function CourseDetailsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  // The API refuses this for a course the student is not enrolled in.
  const overview = useApi<Overview>(`/learning/courses/${encodeURIComponent(courseId)}`, { refetchOnMount: 'always' });
  return <CourseGate query={overview}>{(data) => <Details courseId={courseId} overview={data} />}</CourseGate>;
}
