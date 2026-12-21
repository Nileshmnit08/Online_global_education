'use client';

import { useState } from 'react';
import { ASSIGNMENTS_PATH } from '@/components/parent/assignments';
import {
  AcademicProgressCard, AssignmentOverview, AttendanceCard, ChildSummary, ClassOverview, DASHBOARD_THEME, FeesCard, LearningInfoCard,
  MessagesCard, NotificationsCard, ParentHeader, UpcomingCard, useChildReportCard, useUnreadCount,
} from '@/components/parent/dashboard';
import { Query, useApi } from '@/components/query';
import { Card, CardLink, EmptyState } from '@/components/ui';
import type { ParentAssignments } from '@/lib/parentAssignments';
import {
  activeChildren, can, greetingName, type LinkedChild, linkState, PARENT_DASHBOARD_PATH, type ParentDashboardData, parentOfLine,
} from '@/lib/parentDashboard';
import { useSession } from '@/lib/session';

// EDU-PAR-002: the redesigned parent dashboard. Same sources as before (EDU-020/021 parent APIs, the parent
// assignments and classes endpoints, the parent report card and the user's own notifications); no new endpoint.
export default function ParentDashboard() {
  const { name } = useSession();
  const [selected, setSelected] = useState('');
  // The API rejects a studentId that is not an active, verified child of this parent.
  const dashboard = useApi<ParentDashboardData>(`${PARENT_DASHBOARD_PATH}${selected ? `?studentId=${encodeURIComponent(selected)}` : ''}`, { keepPrevious: true });
  const unread = useUnreadCount();

  return (
    <div style={DASHBOARD_THEME} className="-m-3 space-y-4 rounded-none bg-gradient-to-b from-blue-50 via-sky-50/40 to-white p-3 sm:-m-5 sm:p-5">
      <Query query={dashboard}>
        {(d) => {
          const active = activeChildren(d.children);
          const child = active.find((c) => c.studentId === d.selectedChildId) ?? null;
          const first = greetingName(d.parentProfile, name);
          const header = (
            <ParentHeader
              greeting={first ? `Welcome, ${first}` : 'Welcome'}
              parentOf={parentOfLine(active.map((c) => c.studentName))}
              name={first ?? name}
              unread={unread.data?.unreadCount ?? null}
              picker={
                active.length > 1 && child ? (
                  <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    Child
                    <select
                      value={child.studentId}
                      onChange={(e) => setSelected(e.target.value)}
                      className="min-h-11 rounded-lg border border-blue-200 bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      {active.map((c) => <option key={c.studentId} value={c.studentId}>{c.studentName}</option>)}
                    </select>
                  </label>
                ) : null
              }
            />
          );
          if (!child) return <>{header}<NoChild state={linkState(d.children)} /></>;
          return <>{header}<ChildView key={child.studentId} child={child} data={d} /></>;
        }}
      </Query>
    </div>
  );
}

function NoChild({ state }: { state: ReturnType<typeof linkState> }) {
  const text = {
    none: { title: 'No child linked yet', link: 'Link a child' },
    pending: { title: 'Waiting for a link to be verified', link: 'Check link status' },
    ended: { title: 'Access to your linked child has ended', link: 'Review your links' },
    active: { title: 'Choose a child', link: 'My children' },
  }[state];
  return (
    <Card title="My children">
      <EmptyState title={text.title}>
        <CardLink href="/parent/children">{text.link}</CardLink>
      </EmptyState>
    </Card>
  );
}

/** Everything about one child. Keyed by child, so switching starts each card fresh rather than showing the last child. */
function ChildView({ child, data }: { child: LinkedChild; data: ParentDashboardData }) {
  const report = useChildReportCard(child);
  const assignments = useApi<ParentAssignments>(ASSIGNMENTS_PATH, { refetchOnMount: 'always' });
  const overview = data.summary?.overview;
  return (
    <>
      <ChildSummary child={child} overview={overview} report={report} assignments={assignments} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <AcademicProgressCard child={child} report={report} />
        <AttendanceCard child={child} report={report} />
        <LearningInfoCard child={child} overview={overview} />
        <NotificationsCard />
        <UpcomingCard section={data.summary?.upcomingActivities} />
        {/* Fees only with an explicit VIEW_FEES grant: never inferred from academic access. */}
        {can(child, 'VIEW_FEES') && <FeesCard />}
        <MessagesCard />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">{assignments.data && <AssignmentOverview data={assignments.data} />}</div>
        <ClassOverview />
      </div>
    </>
  );
}
