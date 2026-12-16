'use client';

import { Award, BookOpen, CheckCircle2, ClipboardCheck, ClipboardList, FilePen, GraduationCap, ListChecks, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { AcademicActivity } from '@/components/admin-academic/records';
import { SuperAdminDashboard } from '@/components/admin-dashboard/SuperAdminDashboard';
import { ClassStatCards } from '@/components/classes/dashboard';
import { StatusBadge } from '@/components/admin-courses/shared';
import { figure, useApi } from '@/components/query';
import { Card, CardLink, ComingSoon, EmptyState, ErrorState, LoadingState, StatCard, Unavailable } from '@/components/ui';
import { useCourseSummary } from '@/hooks/courseAdmin';
import { OVERSIGHT, type Summary } from '@/lib/oversight';
import { useSession } from '@/lib/session';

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
  const { user } = useSession();
  if (user?.roles.includes('SUPER_ADMIN')) {
    return <SuperAdminDashboard />;
  }
  return <OperationalAdminDashboard />;
}

function OperationalAdminDashboard() {
  const summary = useCourseSummary();
  const academic = useApi<Summary>(`${OVERSIGHT}/summary`);
  const health = useApi<{ database: { connected: boolean } }>('/health');

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard icon={BookOpen} label="Total Courses" href="/admin/courses" value={figure(summary, (s) => s.courses.total)} />
        <StatCard icon={CheckCircle2} label="Published Courses" href="/admin/courses" value={figure(summary, (s) => s.courses.published)} />
        <StatCard icon={FilePen} label="Draft Courses" href="/admin/courses" value={figure(summary, (s) => s.courses.draft)} />
        <StatCard icon={ClipboardCheck} label="Pending Course Approvals" href="/admin/content" value={figure(summary, (s) => s.pendingReview)} />
        <StatCard icon={GraduationCap} label="Total Students" href="/admin/students" value={figure(summary, (s) => s.students)} />
        <StatCard icon={UserCheck} label="Total Tutors" href="/admin/tutors" value={figure(summary, (s) => s.tutors)} />
        <StatCard icon={ListChecks} label="Active Enrollments" href="/admin/enrolments" value={figure(academic, (s) => s.activeEnrolments)} />
        <StatCard icon={Award} label="Completed Courses" href="/admin/performance" value={figure(academic, (s) => s.completedCourses)} note="One per student and course" />
        <StatCard icon={ClipboardList} label="Pending Assignment Reviews" href="/admin/performance" value={figure(academic, (s) => s.pendingAssignmentReviews)} />
      </div>
      <section aria-label="Class sessions" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ClassStatCards audience="admin" />
      </section>
      <Card title="Recent course activity" action={<CardLink href="/admin/courses">Manage courses</CardLink>}>
        {summary.isError ? <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
          : !summary.data ? <LoadingState />
          : !summary.data.recent.length ? <EmptyState title="No courses yet" />
          : (
            <ul className="divide-y divide-slate-100">
              {summary.data.recent.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <Link href={`/admin/courses/${c.id}`} className="min-w-0 break-words font-semibold hover:underline">{c.title}</Link>
                  <span className="flex items-center gap-3 text-xs text-slate-500">
                    Updated {new Date(c.updatedAt).toLocaleDateString()} <StatusBadge status={c.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
      </Card>
      {academic.isError ? <ErrorState message={academic.error.message} onRetry={() => void academic.refetch()} />
        : !academic.data ? <LoadingState />
        : <AcademicActivity summary={academic.data} />}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="User Growth">
          <Unavailable>No endpoint reports sign-ups over time, so no chart is drawn.</Unavailable>
        </Card>
        <Card title="System Overview">
          <div className="space-y-2">
            {health.isError ? <ErrorState message={health.error.message} onRetry={() => void health.refetch()} /> : !health.data ? <LoadingState /> : (
              <p className="flex justify-between rounded-lg border border-slate-200 p-3 text-sm"><span>API and database</span>{health.data.database.connected ? <strong className="text-green-700">Connected</strong> : <strong className="text-red-700">Database not connected</strong>}</p>
            )}
            <ComingSoon title="Uptime and assessment totals">No monitoring or totals endpoint exists yet.</ComingSoon>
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
