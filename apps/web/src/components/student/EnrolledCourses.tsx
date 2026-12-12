'use client';

import { useCourseEnrolments, useCourseSubjects, useLearningCourses } from '@/hooks/student';
import type { LearningCourse } from '@/lib/student';
import { CourseCard } from '../course/CourseCard';
import { Query } from '../query';
import { Card, CardLink, EmptyState } from '../ui';

const SHOWN = 4;

function Cards({ courses }: { courses: LearningCourse[] }) {
  const enrolments = useCourseEnrolments();
  const { metaOf } = useCourseSubjects(courses.map((c) => c.courseId));
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {courses.map((c) => (
        <CourseCard key={c.courseId} course={c} meta={metaOf(c.courseId)} enrolmentStatus={enrolments.data?.find((e) => e.courseId === c.courseId)?.status} />
      ))}
    </ul>
  );
}

/** The dashboard's short list; /student/courses has the full one. */
export function EnrolledCourses() {
  const courses = useLearningCourses();
  return (
    <Card title="My Courses" action={<CardLink href="/student/courses" />}>
      <Query query={courses}>
        {(list) => list.length
          ? <Cards courses={list.slice(0, SHOWN)} />
          : <EmptyState title="No courses enrolled yet">Your courses appear here after enrolment.</EmptyState>}
      </Query>
    </Card>
  );
}
