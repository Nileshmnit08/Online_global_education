'use client';

import { notFound, useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ParentFamilyDashboard } from '@public/parents/ParentFamilyDashboard';
import { ParentMonitoringDashboard } from '@public/parents/ParentMonitoringDashboard';
import { ParentAssignmentsPage } from '@/components/parent/assignments';
import { ParentClassesPage } from '@/components/parent/classes';
import { ParentReportCardsPage } from '@/components/parent/report-cards';
import { NotificationCenter } from '@/components/account/notifications';
import { ProfileSection } from '@/components/sections/profile';
import { Unavailable } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function ParentSection() {
  const { section } = useParams<{ section: string }>();
  const { token } = useSession();
  const sections: Record<string, () => ReactNode> = {
    children: () => <ParentFamilyDashboard apiBaseUrl="" accessToken={token} />,
    progress: () => <ParentMonitoringDashboard apiBaseUrl="" accessToken={token} />,
    assignments: () => <ParentAssignmentsPage />,
    examinations: () => <Unavailable title="Children’s examinations are not connected yet">There is no verified parent endpoint for examinations.</Unavailable>,
    'live-classes': () => <ParentClassesPage />,
    reports: () => <ParentReportCardsPage />,
    settings: () => <ProfileSection />,
    // EDU-PAR-002: the bell and the dashboard link here; it 404'd before. The parent's own inbox, with no onward
    // links, since the student deep links lead to student pages.
    notifications: () => <NotificationCenter hrefFor={() => null} emptyMessage="Updates about your children and the platform will appear here." />,
  };
  const render = sections[section];
  if (!render) notFound();
  return <div className="embedded space-y-4">{render()}</div>;
}
