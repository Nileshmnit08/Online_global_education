'use client';

import { notFound, useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ParentFamilyDashboard } from '@public/parents/ParentFamilyDashboard';
import { ParentMonitoringDashboard } from '@public/parents/ParentMonitoringDashboard';
import { ProfileSection } from '@/components/sections/profile';
import { ComingSoon, Unavailable } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function ParentSection() {
  const { section } = useParams<{ section: string }>();
  const { token } = useSession();
  const sections: Record<string, () => ReactNode> = {
    children: () => <ParentFamilyDashboard apiBaseUrl="" accessToken={token} />,
    progress: () => <ParentMonitoringDashboard apiBaseUrl="" accessToken={token} />,
    assignments: () => <Unavailable title="Children’s assignments are not connected yet">The parent summary reports no assignment data source.</Unavailable>,
    examinations: () => <Unavailable title="Children’s examinations are not connected yet">There is no verified parent endpoint for examinations.</Unavailable>,
    'live-classes': () => <ComingSoon title="Live classes are not available yet" />,
    reports: () => <ComingSoon title="Reports are not available yet" />,
    settings: () => <ProfileSection />,
  };
  const render = sections[section];
  if (!render) notFound();
  return <div className="embedded space-y-4">{render()}</div>;
}
