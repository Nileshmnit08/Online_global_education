'use client';

import { useState } from 'react';
import { TutorAssignmentsConsole } from '@public/assignments/TutorAssignmentsConsole';
import { TutorAvailabilityCalendar } from '@public/tutors/TutorAvailabilityCalendar';
import { TutorServicesDashboard } from '@public/tutors/TutorServicesDashboard';
import { Query, useApi } from '@/components/query';
import { TutorReady } from '@/components/sections/tutor-ready';
import { Card, EmptyState } from '@/components/ui';
import { useSession } from '@/lib/session';

/** Existing tools, kept reachable from the new pages. They are the earlier implementation, unchanged. */
export function AssignmentConsole() {
  const { token } = useSession();
  const [courseId, setCourseId] = useState('');
  const catalogue = useApi<{ items: { id: string; courseName: string }[] }>('/courses/catalogue?limit=100');
  return (
    <Card title="Assignment tools (existing)">
      <Query query={catalogue}>
        {(c) => c.items.length ? (
          <>
            <label htmlFor="legacy-course" className="mb-3 block text-sm font-semibold">Course</label>
            <select id="legacy-course" value={courseId} onChange={(e) => setCourseId(e.target.value)} className="mb-3 min-h-11 max-w-full rounded-lg border border-slate-300 bg-white px-3">
              <option value="">Choose a course</option>
              {c.items.map((i) => <option key={i.id} value={i.id}>{i.courseName}</option>)}
            </select>
            {courseId && <TutorAssignmentsConsole key={courseId} courseId={courseId} authToken={token} />}
          </>
        ) : <EmptyState title="No published courses yet">Assignments are managed per course.</EmptyState>}
      </Query>
    </Card>
  );
}

export function AvailabilityTool() {
  const { token } = useSession();
  return <div className="embedded"><TutorReady>{() => <TutorAvailabilityCalendar apiBaseUrl="" accessToken={token} />}</TutorReady></div>;
}

export function ServicesTool() {
  const { token } = useSession();
  return <div className="embedded"><TutorReady>{() => <TutorServicesDashboard apiBaseUrl="" accessToken={token} />}</TutorReady></div>;
}
