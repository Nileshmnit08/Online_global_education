'use client';

import { ServicesTool } from '@/components/tutor/legacy';
import { TutorCourseList } from '@/components/tutor/lists';

export default function TutorCoursesPage() {
  return (
    <>
      <TutorCourseList />
      <section aria-label="Your published services" className="space-y-2">
        <h2 className="text-base font-bold">Your published services</h2>
        <ServicesTool />
      </section>
    </>
  );
}

