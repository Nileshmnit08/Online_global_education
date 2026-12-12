'use client';

import { BookOpen, GraduationCap, UserCheck, Users } from 'lucide-react';
import Link from 'next/link';
import { figure, useApi } from '@/components/query';
import { Card, CardLink, ComingSoon, ErrorState, LoadingState, StatCard, Unavailable } from '@/components/ui';

// GET /admin/users returns at most 50 rows and no total, so a full page is shown as "50+".
const PAGE = 50;
const count = (rows: unknown[]) => (rows.length >= PAGE ? `${PAGE}+` : rows.length);

function Queue({ label, href, path, pick }: { label: string; href: string; path: string; pick: (data: never) => unknown[] }) {
  const q = useApi<never>(path);
  return (
    <li>
      <Link href={href} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 hover:bg-slate-50">
        <span className="text-sm">{label}</span>
        <strong>{figure(q, (d) => pick(d).length)}</strong>
      </Link>
    </li>
  );
}

export default function AdminDashboard() {
  const users = useApi<unknown[]>('/admin/users');
  const students = useApi<unknown[]>('/admin/users?role=STUDENT&status=ACTIVE');
  const tutors = useApi<unknown[]>('/admin/users?role=TUTOR&status=ACTIVE');
  const courses = useApi<{ total: number }>('/courses/catalogue?limit=1');
  const health = useApi<{ database: { connected: boolean } }>('/health');

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} label="Total Users" href="/admin/users" value={figure(users, count)} />
        <StatCard icon={GraduationCap} label="Active Students" href="/admin/users" value={figure(students, count)} />
        <StatCard icon={UserCheck} label="Active Tutors" href="/admin/users" value={figure(tutors, count)} />
        <StatCard icon={BookOpen} label="Published Courses" href="/admin/content" value={figure(courses, (c) => c.total)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="User Growth">
          <Unavailable>No endpoint reports sign-ups over time, so no chart is drawn.</Unavailable>
        </Card>
        <Card title="System Overview">
          <div className="space-y-2">
            {health.isError ? <ErrorState message={health.error.message} onRetry={() => void health.refetch()} /> : !health.data ? <LoadingState /> : (
              <p className="flex justify-between rounded-lg border border-slate-200 p-3 text-sm"><span>API and database</span>{health.data.database.connected ? <strong className="text-green-700">Connected</strong> : <strong className="text-red-700">Database not connected</strong>}</p>
            )}
            <ComingSoon title="Live classes, uptime and assessment totals">No monitoring or totals endpoint exists yet.</ComingSoon>
          </div>
        </Card>
        <Card title="Pending Administrative Activities" action={<CardLink href="/admin/users">Open queues</CardLink>} className="xl:col-span-2">
          <ul className="grid gap-2 sm:grid-cols-2">
            <Queue label="Tutor verification applications" href="/admin/users?tab=verification" path="/admin/tutors/applications?status=SUBMITTED" pick={(d: { applications: unknown[] }) => d.applications} />
            <Queue label="Tutor service approvals" href="/admin/users?tab=services" path="/admin/tutor-services?status=PENDING_APPROVAL" pick={(d: { services: unknown[] }) => d.services} />
            <Queue label="Content awaiting review" href="/admin/content" path="/content/reviews?decision=PENDING" pick={(d: unknown[]) => d} />
            <Queue label="Tutor leave requests" href="/admin/users?tab=leave" path="/admin/tutors/leave-requests?status=PENDING" pick={(d: { leaveRequests: unknown[] }) => d.leaveRequests} />
          </ul>
        </Card>
      </div>
    </>
  );
}
