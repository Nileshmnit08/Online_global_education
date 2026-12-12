'use client';

import { useQueryClient } from '@tanstack/react-query';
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
import { AdminUserManagementPage, type AdminUserRow } from '@admin/users/AdminUserManagementPage';
import { Query, useApi } from '@/components/query';
import { ProfileSection } from '@/components/sections/profile';
import { Button, ComingSoon, cx, Field, Unavailable } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

function UserList() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const users = useApi<AdminUserRow[]>(`/admin/users${filter}`);
  return (
    <>
      <Query query={users}>
        {(rows) => (
          <AdminUserManagementPage
            users={rows}
            onSearch={async (f) => {
              const q = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => !!e[1])).toString();
              setFilter(q ? `?${q}` : '');
            }}
            onUpdateStatus={async (userId, status) => {
              await api(`/admin/users/${userId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
              await queryClient.invalidateQueries();
            }}
          />
        )}
      </Query>
      <p className="text-xs text-slate-500">The list shows at most 50 accounts; use search to find others. Role assignment screens are not connected yet.</p>
    </>
  );
}

function Users({ token }: { token: string }) {
  const initial = useSearchParams().get('tab') ?? 'users';
  const [tab, setTab] = useState(initial);
  const props = { apiBaseUrl: '', accessToken: token };
  const tabs: [string, string, () => ReactNode][] = [
    ['users', 'Users', () => <UserList />],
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
    content: () => <AdminLearningContentConsole authToken={token} />,
    'live-classes': () => <ComingSoon title="Live classes are not available yet" />,
    assessments: () => <ComingSoon title="Assessment administration is not available yet" />,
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
