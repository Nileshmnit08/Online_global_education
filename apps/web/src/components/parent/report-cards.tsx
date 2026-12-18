'use client';

import { useState } from 'react';
import { ReportCard, reportCardPath } from '@/components/analytics/report-card';
import { Query, useApi } from '@/components/query';
import { EmptyState } from '@/components/ui';

interface LinkedChild {
  studentId: string;
  studentName: string;
  accessStatus: string;
  grantedPermissions: string[];
}

/** Children whose link is active and shares progress: the API refuses a report card for any other. */
export const reportableChildren = (children: LinkedChild[]) =>
  children.filter((c) => c.accessStatus === 'ACTIVE' && c.grantedPermissions.includes('VIEW_PROGRESS'));

export function ParentReportCardsPage() {
  const query = useApi<{ children: LinkedChild[] }>('/parents/me/children', { refetchOnMount: 'always' });
  return (
    <>
      <div>
        <h2 className="text-xl font-bold">Report cards</h2>
        <p className="text-sm text-slate-600">Each report card shows only what your child’s link shares with you. Marks and attendance appear once your child shares them.</p>
      </div>
      <Query query={query}>{(data) => <Cards list={reportableChildren(data.children ?? [])} />}</Query>
    </>
  );
}

function Cards({ list }: { list: LinkedChild[] }) {
  const [picked, setPicked] = useState('');
  if (!list.length) return <EmptyState title="No report cards to show">None of your linked children shares progress with you yet.</EmptyState>;
  const studentId = list.some((c) => c.studentId === picked) ? picked : list[0].studentId;
  return (
    <div className="space-y-3">
      {list.length > 1 && (
        <label className="block text-sm font-semibold">
          Child
          <select className="ml-2 min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm" value={studentId} onChange={(e) => setPicked(e.target.value)}>
            {list.map((c) => <option key={c.studentId} value={c.studentId}>{c.studentName}</option>)}
          </select>
        </label>
      )}
      <ReportCard key={studentId} path={reportCardPath.parent(studentId)} />
    </div>
  );
}
