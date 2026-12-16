'use client';

import { notFound, useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState, type ReactNode } from 'react';
import { AdminAnalyticsDashboard } from '@admin/analytics/AdminAnalyticsDashboard';
import { AdminLearningContentConsole } from '@admin/learning/AdminLearningContentConsole';
import { AdminLeaveManagement } from '@admin/tutors/AdminLeaveManagement';
import { AdminModerationQueue } from '@admin/tutors/AdminModerationQueue';
import { AdminReviewModerationQueue } from '@admin/tutors/AdminReviewModerationQueue';
import { AdminTutorPublicationQueue } from '@admin/tutors/AdminTutorPublicationQueue';
import { AdminTutorServicesQueue } from '@admin/tutors/AdminTutorServicesQueue';
import { AdminTutorVerificationConsole } from '@admin/tutors/AdminTutorVerificationConsole';
import { Accounts } from '@/components/admin-users/accounts';
import { ProfileSection } from '@/components/sections/profile';
import { Button, ComingSoon, cx, Field, Unavailable } from '@/components/ui';
import { useSession } from '@/lib/session';

function Users({ token }: { token: string }) {
  const initial = useSearchParams().get('tab') ?? 'users';
  const [tab, setTab] = useState(initial);
  const props = { apiBaseUrl: '', accessToken: token };
  const tabs: [string, string, () => ReactNode][] = [
    ['users', 'Users', () => <Accounts />],
    ['verification', 'Tutor verification', () => <AdminTutorVerificationConsole {...props} />],
    ['services', 'Services', () => <AdminTutorServicesQueue {...props} />],
    ['publications', 'Publications', () => <AdminTutorPublicationQueue {...props} />],
    ['reviews', 'Reviews', () => <AdminReviewModerationQueue {...props} />],
    ['leave', 'Leave', () => <AdminLeaveManagement {...props} />],
    ['moderation', 'Message reports', () => <AdminModerationQueue {...props} />],
  ];
  const current = tabs.find((t) => t[0] === tab) ?? tabs[0];
  return (
    <>
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={current[0] === id} onClick={() => setTab(id)} className={cx('min-h-11 rounded-lg px-3 text-sm font-semibold', current[0] === id ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white')}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="embedded">{current[2]()}</div>
    </>
  );
}

function Reports({ token }: { token: string }) {
  const [draft, setDraft] = useState('');
  const [institutionId, setInstitutionId] = useState('');
  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); setInstitutionId(draft.trim()); }} className="flex flex-wrap items-end gap-2">
        <Field label="Institution ID" name="institutionId" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button type="submit" variant="accent">Show report</Button>
      </form>
      {institutionId
        ? <AdminAnalyticsDashboard key={institutionId} institutionId={institutionId} authToken={token} />
        : <Unavailable title="Choose an institution">Reports are per institution and the API has no institution list yet.</Unavailable>}
    </>
  );
}

export default function AdminSection() {
  const { section } = useParams<{ section: string }>();
  const { token } = useSession();
  const sections: Record<string, () => ReactNode> = {
    users: () => <Suspense><Users token={token} /></Suspense>,
    'academic-management': () => (
      <ComingSoon title="Academic management console is not implemented yet">
        Unified academic structure, curriculum governance, and term management will be connected here. Existing course, enrolment, and performance tools remain available from the sidebar.
      </ComingSoon>
    ),
    attendance: () => (
      <ComingSoon title="Attendance management is not implemented yet">
        Platform-wide class attendance tracking and reporting will be available here once the attendance module is built.
      </ComingSoon>
    ),
    support: () => (
      <ComingSoon title="Support desk is not implemented yet">
        Administrative support tickets, escalations, and helpdesk workflows will be implemented in a future sprint.
      </ComingSoon>
    ),
    content: () => <AdminLearningContentConsole authToken={token} />,
    institutions: () => <Unavailable title="Institutions are not connected yet">The API has no endpoint that lists or manages institutions.</Unavailable>,
    reports: () => <Reports token={token} />,
    settings: () => (
      <>
        <ComingSoon title="System settings are not available yet" />
        <ProfileSection />
      </>
    ),
  };
  const render = sections[section];
  if (!render) notFound();
  return <div className="embedded space-y-4">{render()}</div>;
}
