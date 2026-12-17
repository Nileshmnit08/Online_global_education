'use client';

import { notFound, usePathname, useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AdminAnalyticsDashboard } from '@admin/analytics/AdminAnalyticsDashboard';
import { AdminLearningContentConsole } from '@admin/learning/AdminLearningContentConsole';
import { AdminAcademicManagementConsole } from '@/components/admin-academic/AdminAcademicManagementConsole';
import { Accounts } from '@/components/admin-users/accounts';
import { ModerationQueue } from '@/components/admin-users/moderation-queues';
import { TutorVerification } from '@/components/admin-users/verification';
import { ADMIN_TABS, parseTab, type AdminTab } from '@/lib/adminQueues';
import { ProfileSection } from '@/components/sections/profile';
import { Button, ComingSoon, cx, Field, Unavailable } from '@/components/ui';
import { useSession } from '@/lib/session';

const TAB_LABELS: Record<AdminTab, string> = {
  users: 'Users',
  verification: 'Tutor verification',
  services: 'Services',
  publications: 'Publications',
  reviews: 'Reviews',
  leave: 'Leave',
  moderation: 'Message reports',
};

function Users() {
  // The address bar is the one place the current tab lives, so a reload, a shared link and the back button all agree.
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = parseTab(params.get('tab'));
  const choose = (id: AdminTab) => router.replace(`${pathname}?tab=${id}`, { scroll: false });
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = ADMIN_TABS[(ADMIN_TABS.indexOf(tab) + step + ADMIN_TABS.length) % ADMIN_TABS.length];
    choose(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label="Users and moderation" className="flex flex-wrap gap-2">
        {ADMIN_TABS.map((id) => (
          <button
            key={id}
            id={`tab-${id}`}
            role="tab"
            aria-selected={tab === id}
            aria-controls="admin-users-panel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => choose(id)}
            onKeyDown={onKey}
            className={cx('min-h-11 rounded-lg px-3 text-sm font-semibold', tab === id ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white')}
          >
            {TAB_LABELS[id]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="admin-users-panel" aria-labelledby={`tab-${tab}`} className="embedded">
        {tab === 'users' ? <Accounts />
          : tab === 'verification' ? <TutorVerification />
          : <ModerationQueue key={tab} queue={tab} />}
      </div>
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
    users: () => <Suspense><Users /></Suspense>,
    'academic-management': () => <AdminAcademicManagementConsole />,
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
