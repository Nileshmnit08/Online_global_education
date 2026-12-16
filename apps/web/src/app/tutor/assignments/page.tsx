'use client';

import { useApi } from '@/components/query';
import { TutorAssignmentsDashboard } from '@/components/tutor/assignments/dashboard';
import { TutorEvaluationDashboard } from '@/components/tutor/evaluation/dashboard';
import { AssignmentConsole } from '@/components/tutor/legacy';
import { useEvaluationData } from '@/hooks/evaluation';

export default function TutorAssignmentsPage() {
  // The sections load independently and the upper ones grow from a short placeholder to a full table, which used to push
  // everything below them down (CLS 0.5). The same queries are read here (same keys, so no extra request) only to keep the
  // lower sections out of the layout until the ones above them have settled. They still mount, and fetch, straight away.
  const overview = useApi('/tutors/me/assignments/overview', { refetchOnMount: 'always' });
  const evaluation = useEvaluationData();
  const topReady = overview.data !== undefined || overview.isError;
  const allReady = topReady && !evaluation.loading;
  return (
    <div className="space-y-8">
      <TutorAssignmentsDashboard />
      <div hidden={!topReady}><TutorEvaluationDashboard /></div>
      <details hidden={!allReady}>
        <summary className="cursor-pointer text-sm font-semibold text-indigo-700">Advanced per-course tools</summary>
        <div className="mt-3"><AssignmentConsole /></div>
      </details>
    </div>
  );
}
