'use client';

import Link from 'next/link';
import { useTutorNames } from '@/hooks/discovery';
import { useCourseEnrolments, useCourseSubjects, useLearningCourses } from '@/hooks/student';
import { activeEnrolments, openEnrolment, type LearningCourse } from '@/lib/student';
import { CourseCard } from '../course/CourseCard';
import { Query } from '../query';
import { buttonClass, Card, CardLink, EmptyState, ErrorState } from '../ui';

const SHOWN = 4;

function Cards({ courses }: { courses: LearningCourse[] }) {
  const enrolments = useCourseEnrolments();
  const tutorNames = useTutorNames();
  const { metaOf } = useCourseSubjects(courses.map((c) => c.courseId));
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {courses.map((c) => {
        const mine = openEnrolment(enrolments.data ?? [], c.courseId);
        return (
          <CourseCard key={c.courseId} cover describe course={c} meta={metaOf(c.courseId)} tutor={tutorNames(c.courseId)}
            enrolmentStatus={mine?.status} enrolledAt={mine?.createdAt} />
        );
      })}
    </ul>
  );
}

function List({ courses }: { courses: LearningCourse[] }) {
  const enrolments = useCourseEnrolments();
  // Enrolled, but the learning API leaves it out because it has no published version.
  const missing = activeEnrolments(enrolments.data ?? []).filter((e) => !courses.some((c) => c.courseId === e.courseId)).length;
  const note = missing > 0 && (
    <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {missing === 1 ? '1 enrolled course is' : `${missing} enrolled courses are`} not available right now.
    </p>
  );
  if (!courses.length) {
    return note || (
      <EmptyState title="No courses enrolled yet">
        <p className="mb-2">Your courses appear here after enrolment.</p>
        <Link href="/student/explore" className={buttonClass('accent')}>Browse the catalogue</Link>
      </EmptyState>
    );
  }
  return (
    <>
      {note}
      {enrolments.isError && <ErrorState message="Enrolment dates could not be loaded." onRetry={() => void enrolments.refetch()} />}
      <Cards courses={courses.slice(0, SHOWN)} />
    </>
  );
}

/** The dashboard's short list; /student/courses has the full one. */
export function EnrolledCourses() {
  const courses = useLearningCourses();
  return (
    <Card title="My Courses" action={<CardLink href="/student/courses" />}>
      <Query query={courses}>{(list) => <List courses={list} />}</Query>
    </Card>
  );
}
