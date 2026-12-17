'use client';

import Link from 'next/link';
import { Query, useApi } from '@/components/query';
import { Card, CardLink, EmptyState } from '@/components/ui';
import { words } from '@/lib/discovery';
import { moment, OVERSIGHT, type CourseTutors, type Summary } from '@/lib/oversight';
import { AdminEnrolmentsWorkspace } from './AdminEnrolmentsWorkspace';
import { AdminPerformanceDashboard } from './AdminPerformanceDashboard';

const link = (href: string, text: string) => <Link href={href} className="font-semibold text-(--accent) underline">{text}</Link>;

export function AdminEnrolments() {
  return <AdminEnrolmentsWorkspace />;
}

export function AdminPerformance() {
  return <AdminPerformanceDashboard />;
}

/** Recent records and pending work, under the dashboard totals. */
export function AcademicActivity({ summary }: { summary: Summary }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Recent student registrations" action={<CardLink href="/admin/students" />}>
        {summary.recentRegistrations.length
          ? <ul className="space-y-1 text-sm">{summary.recentRegistrations.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-2">{link(`/admin/students/${s.id}`, s.name ?? s.email ?? 'Unnamed student')}<span className="text-xs text-slate-500">{moment(s.registeredAt)}</span></li>)}</ul>
          : <EmptyState title="No students have registered" />}
      </Card>
      <Card title="Recent course enrolments" action={<CardLink href="/admin/enrolments" />}>
        {summary.recentEnrolments.length
          ? <ul className="space-y-1 text-sm">{summary.recentEnrolments.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-2"><span>{e.studentName ?? 'Unnamed student'} · {e.courseTitle}</span><span className="text-xs text-slate-500">{moment(e.enrolledAt)}</span></li>)}</ul>
          : <EmptyState title="No course enrolments yet" />}
      </Card>
      <Card title="Academic activity" className="xl:col-span-2">
        {summary.activity.length
          ? <ul className="space-y-1 text-sm">{summary.activity.map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-2"><span>{words(a.action)} · {a.actorName ?? 'Unknown'}</span><span className="text-xs text-slate-500">{moment(a.at)}</span></li>)}</ul>
          : <EmptyState title="No recorded course activity yet" />}
      </Card>
    </div>
  );
}

/** On a course's admin page: everyone who can teach it, and whether a version is waiting for a decision. */
export function CourseOwnership({ courseId }: { courseId: string }) {
  const q = useApi<CourseTutors>(`${OVERSIGHT}/courses/${courseId}/tutors`);
  return (
    <Card title="Tutors with access">
      <Query query={q}>
        {(d) => (
          <div className="space-y-2 text-sm">
            {d.tutors.length
              ? <ul className="space-y-1">{d.tutors.map((t) => <li key={t.userId}>{link(`/admin/tutors/${t.userId}`, t.name)} · {t.assignedThrough === 'DIRECT' ? 'assigned in the course editor' : 'assigned through an academic group'}</li>)}</ul>
              : <p>No tutor can currently teach this course.</p>}
            {d.pendingReviews > 0 && <p className="font-semibold">A version is waiting for review. {link('/admin/content', 'Approve or reject it')}</p>}
          </div>
        )}
      </Query>
    </Card>
  );
}
