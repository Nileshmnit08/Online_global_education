'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ClassOverviewCard } from '@/components/classes/dashboard';
import { CourseStats, TeachingStatus } from '@/components/tutor/courses-overview';
import { TutorCourseList } from '@/components/tutor/lists';
import { TeachingServices } from '@/components/tutor/services';
import { buttonClass } from '@/components/ui';

const RELATED = [
  ['Classes & schedule', '/tutor/classes'],
  ['Students', '/tutor/students'],
  ['Course analytics', '/tutor/performance'],
] as const;

export default function TutorCoursesPage() {
  const [statusFilter, setStatusFilter] = useState('');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">My courses</h1>
        <Link href="/tutor/courses/new" className={buttonClass('accent')}>+ Create New Course</Link>
      </div>
      <TeachingStatus />
      <CourseStats onSelectStatus={setStatusFilter} />
      <TeachingServices />
      <nav aria-label="Related pages" className="flex flex-wrap gap-2">
        {RELATED.map(([label, href]) => <Link key={href} href={href} className={buttonClass('outline')}>{label}</Link>)}
      </nav>
      <section aria-label="Course management" className="space-y-2">
        <h2 className="text-base font-bold">Course management</h2>
        <TutorCourseList statusFilter={statusFilter} onStatusFilterChange={setStatusFilter} />
      </section>
      <ClassOverviewCard audience="tutor" />
    </div>
  );
}
