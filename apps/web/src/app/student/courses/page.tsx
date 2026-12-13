'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CourseCard } from '@/components/course/CourseCard';
import { Query } from '@/components/query';
import { Button, buttonClass, cx, EmptyState, ErrorState } from '@/components/ui';
import { EnrolmentHistory } from '@/components/student/EnrolmentHistory';
import { useTutorNames } from '@/hooks/discovery';
import { useCourseEnrolments, useCourseSubjects, useLearningCourses } from '@/hooks/student';

import { courseState, selectCourses, type CourseFilter, type CourseSort } from '@/lib/course';
import { activeEnrolments, openEnrolment, type LearningCourse } from '@/lib/student';

const FILTERS: [CourseFilter, string][] = [['ALL', 'All Courses'], ['IN_PROGRESS', 'In Progress'], ['COMPLETED', 'Completed'], ['NOT_STARTED', 'Not Started']];

function CourseList({ courses }: { courses: LearningCourse[] }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CourseFilter>('ALL');
  const [sort, setSort] = useState<CourseSort>('recent');
  const enrolments = useCourseEnrolments();
  // One request for every card. The API returns at most 50 published tutors.
  const tutorNames = useTutorNames();
  const { metaOf, subjectOf, failed } = useCourseSubjects(courses.map((c) => c.courseId));
  const shown = selectCourses(courses, { search, filter, sort, subjectOf });
  // Enrolled, but the learning API leaves it out because it has no published version.
  const missing = activeEnrolments(enrolments.data ?? []).filter((e) => !courses.some((c) => c.courseId === e.courseId)).length;

  if (!courses.length && !missing) {
    return (
      <EmptyState title="No courses enrolled yet">
        <p className="mb-2">Your courses appear here after enrolment.</p>
        <Link href="/student/explore" className={buttonClass('accent')}>Browse the catalogue</Link>
      </EmptyState>
    );
  }
  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by course or subject" aria-label="Search courses"
          className="min-h-11 w-full min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm" />
        <label className="flex items-center gap-2 text-sm font-semibold">
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as CourseSort)} className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal">
            <option value="recent">Recently accessed</option>
            <option value="name">Course name</option>
            <option value="progress">Progress</option>
          </select>
        </label>
      </div>
      <div role="group" aria-label="Filter courses" className="flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
            className={cx('min-h-11 rounded-full border px-4 text-sm font-semibold', filter === value ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white')}>
            {label} ({value === 'ALL' ? courses.length : courses.filter((c) => courseState(c) === value).length})
          </button>
        ))}
      </div>
      {enrolments.isError && <ErrorState message="Enrolment dates could not be loaded." onRetry={() => void enrolments.refetch()} />}
      {failed.length > 0 && <ErrorState message="Some course details could not be loaded, so search by subject may be incomplete." onRetry={() => failed.forEach((q) => void q.refetch())} />}
      {missing > 0 && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{missing === 1 ? '1 enrolled course is' : `${missing} enrolled courses are`} not available right now.</p>}
      {shown.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => {
            const mine = openEnrolment(enrolments.data ?? [], c.courseId);
            return <CourseCard key={c.courseId} cover course={c} meta={metaOf(c.courseId)} tutor={tutorNames(c.courseId)} enrolmentStatus={mine?.status} enrolledAt={mine?.createdAt} />;
          })}
        </ul>
      ) : courses.length > 0 && (
        <EmptyState title="No courses match">
          <Button variant="outline" onClick={() => { setSearch(''); setFilter('ALL'); }}>Clear search and filter</Button>
        </EmptyState>
      )}
    </>
  );
}

function History({ learning }: { learning: LearningCourse[] }) {
  const enrolments = useCourseEnrolments();
  return <Query query={enrolments}>{(records) => <EnrolmentHistory records={records} learning={learning} />}</Query>;
}

const VIEWS = [['courses', 'My courses'], ['history', 'Enrolment history']] as const;

export default function MyCoursesPage() {
  const courses = useLearningCourses();
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('courses');
  return (
    <>
      <div role="group" aria-label="View" className="flex gap-4 border-b border-slate-200">
        {VIEWS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
            className={cx('min-h-11 border-b-2 px-1 text-sm font-semibold', view === value ? 'border-(--accent) text-(--accent)' : 'border-transparent text-slate-600')}>
            {label}
          </button>
        ))}
      </div>
      <Query query={courses}>{(list) => (view === 'courses' ? <CourseList courses={list} /> : <History learning={list} />)}</Query>
    </>
  );
}
