'use client';

import { AssignmentConsole } from '@/components/tutor/legacy';
import { TutorEvaluationDashboard } from '@/components/tutor/evaluation/dashboard';

export default function TutorAssignmentsPage() {
  return (
    <>
      <TutorEvaluationDashboard />
      <AssignmentConsole />
    </>
  );
}
