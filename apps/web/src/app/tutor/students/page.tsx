'use client';

import { TutorStudentDashboard } from '@/components/tutor/students/roster';

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">My students</h1>
      <TutorStudentDashboard />
    </div>
  );
}
