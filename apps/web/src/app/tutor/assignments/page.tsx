'use client';

import { TutorAssignmentsDashboard } from '@/components/tutor/assignments/dashboard';
import { TutorEvaluationDashboard } from '@/components/tutor/evaluation/dashboard';
import { AssignmentConsole } from '@/components/tutor/legacy';

export default function TutorAssignmentsPage() {
  return (
    <div className="space-y-8">
      <TutorAssignmentsDashboard />
      <TutorEvaluationDashboard />
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-indigo-700">Advanced per-course tools</summary>
        <div className="mt-3"><AssignmentConsole /></div>
      </details>
    </div>
  );
}
