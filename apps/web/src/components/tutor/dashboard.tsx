'use client';

import Link from 'next/link';
import { Bell, BookOpen, CalendarCheck, CalendarClock, ClipboardCheck, FileCheck, FilePen, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Query, useApi } from '@/components/query';
import { Card, CardLink, EmptyState, ErrorState, LoadingState, StatCard, Unavailable } from '@/components/ui';
import { useTutorCourses, useTutorLearners, useTutorProfile, useTutorStudentRecords, useTutorSubmissions } from '@/hooks/tutor';
import {
  activityEvents, categoryName, isVerified, pendingRows, studentLabel, verificationLabel,
} from '@/lib/tutor';
import { useSession } from '@/lib/session';
import { TutorAvatar } from './profile';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded');
const num = (loading: boolean, failed: boolean, value: number) => (loading ? '…' : failed ? '—' : value);

export function TutorWelcome() {
  const { name } = useSession();
  const profile = useTutorProfile();
  const unread = useApi<{ unreadCount: number }>('/students/me/notifications');
  const p = profile.data?.profile;
  const category = (profile.data?.categories ?? []).map(categoryName).find(Boolean) ?? p?.headline ?? null;
  const count = unread.data?.unreadCount ?? 0;
  return (
    <section aria-label="Welcome" className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <TutorAvatar name={name} />
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-bold">Welcome, {name}!</h2>
        <p className="text-sm text-slate-600">{category ?? 'Your specialisation is not set yet'}</p>
        <p className="mt-1 text-xs font-semibold">
          {profile.isError ? <span className="text-slate-500">Verification status unavailable</span>
            : p ? <span className={isVerified(p.verificationStatus) ? 'text-emerald-700' : 'text-amber-700'}>{verificationLabel(p.verificationStatus)}</span>
            : <span className="text-slate-500">Checking verification…</span>}
        </p>
      </div>
      <Link href="/tutor/notifications" className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">
        <Bell className="size-4" aria-hidden />{unread.isError ? 'Notifications' : count ? `${count} unread` : 'Notifications'}
      </Link>
    </section>
  );
}

export function TutorStatistics() {
  const courses = useTutorCourses();
  const learners = useTutorLearners();
  const subs = useTutorSubmissions();
  const pending = pendingRows(subs.rows).length;
  const count = (status?: string) => num(courses.list.isPending, courses.list.isError, (courses.list.data ?? []).filter((c) => !status || c.status === status).length);
  return (
    <section aria-label="Statistics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard icon={BookOpen} label="Assigned Courses" href="/tutor/courses" value={count()} note="Courses you are assigned to teach" />
      <StatCard icon={FileCheck} label="Published Courses" href="/tutor/courses" value={count('PUBLISHED')} />
      <StatCard icon={FilePen} label="Draft Courses" href="/tutor/courses" value={count('DRAFT')} />
      <StatCard icon={Users} label="Total Students" href="/tutor/students" value={learners.isError ? '—' : learners.data ? learners.data.length : '…'} note="Includes students who finished a course" />
      <StatCard icon={CalendarClock} label="Upcoming Classes" href="/tutor/classes" value="—" note="Class scheduling is not available yet" />
      <StatCard icon={ClipboardCheck} label="Pending Evaluations" href="/tutor/assignments" value={num(subs.loading, !!subs.failed && subs.rows.length === 0, pending)} note={subs.failed && subs.rows.length ? 'Some assignments could not be read' : undefined} />
      <StatCard icon={CalendarCheck} label="Completed Classes" href="/tutor/classes" value="—" note="Class records are not available yet" />
    </section>
  );
}

export function TutorSchedulePreview() {
  return (
    <Card title="Today’s schedule" action={<CardLink href="/tutor/classes">Class schedule</CardLink>}>
      <Unavailable title="Class scheduling is not connected yet">The platform stores no scheduled or completed classes, so nothing can be shown for today. Your open availability is on the class schedule page.</Unavailable>
    </Card>
  );
}

export function TutorCoursePreview() {
  const c = useTutorCourses();
  return (
    <Card title="My courses" action={<CardLink href="/tutor/courses" />}>
      {c.loading ? <LoadingState /> : c.failed && !c.rows.length ? <ErrorState message={c.failed} onRetry={c.retry} />
        : c.rows.length ? (
          <ul className="space-y-2">
            {c.rows.slice(0, 4).map((r) => (
              <li key={r.courseId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{r.detail?.courseName ?? 'Course details unavailable'}</span>
                  <span className="text-xs text-slate-500">{[r.detail?.subjectName, r.detail?.educationLevelName, r.detail?.status].filter(Boolean).join(' · ') || 'No subject or level on record'}</span>
                  {r.updatedAt && <span className="block text-xs text-slate-500">Course record updated {when(r.updatedAt)}</span>}
                </span>
                <span className="text-xs text-slate-600">{r.learnerCount === null ? 'Students unavailable' : `${r.learnerCount} student${r.learnerCount === 1 ? '' : 's'}`}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No courses are linked to you yet">An administrator assigns courses to tutors.</EmptyState>}
    </Card>
  );
}

export function TutorPendingEvaluations() {
  const s = useTutorSubmissions();
  const rows = pendingRows(s.rows);
  return (
    <Card title="Pending evaluations" action={<CardLink href="/tutor/assignments" />}>
      {s.loading ? <LoadingState /> : s.failed && !s.rows.length ? <ErrorState message={s.failed} onRetry={s.retry} />
        : rows.length ? (
          <ul className="space-y-2">
            {rows.slice(0, 5).map(({ submission: x, assignment: a }) => (
              <li key={x.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <p className="font-semibold">{a.title}</p>
                <p className="text-xs text-slate-600">{studentLabel(x.studentId)} · submitted {when(x.submittedAt)}{x.isLate ? ' · late' : ''}</p>
                <p className="text-xs text-slate-500">Status: {x.submissionStatus.replace(/_/g, ' ').toLowerCase()}</p>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No submissions are waiting for evaluation" />}
    </Card>
  );
}

export function TutorActivityTimeline() {
  const s = useTutorSubmissions();
  const events = activityEvents(s.rows);
  return (
    <Card title="Recent teaching activity" className="xl:col-span-2">
      {s.loading ? <LoadingState /> : s.failed && !s.rows.length ? <ErrorState message={s.failed} onRetry={s.retry} />
        : events.length ? (
          <ol className="space-y-2">
            {events.map((e) => (
              <li key={e.key} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span><span className="font-semibold">{e.kind === 'SUBMITTED' ? 'Assignment submitted' : 'Assignment evaluated'}</span> · {e.title} · {studentLabel(e.studentId)}</span>
                <time dateTime={e.at} className="text-xs text-slate-500">{when(e.at)}</time>
              </li>
            ))}
          </ol>
        ) : <EmptyState title="No teaching activity yet" />}
      <p className="mt-3 text-xs text-slate-500">Taken from submissions and evaluations on your assignments. Completed classes are not recorded by the platform.</p>
    </Card>
  );
}

function StudentsPreview() {
  const learners = useTutorLearners();
  return (
    <Card title="Students" action={<CardLink href="/tutor/students" />}>
      <Query query={learners}>
        {(l) => l.length ? <p className="text-sm">{l.length} student{l.length === 1 ? ' is' : 's are'} linked to your courses.</p> : <EmptyState title="No students are enrolled in your courses yet" />}
      </Query>
    </Card>
  );
}

export function TutorRecentEnrolments() {
  const records = useTutorStudentRecords();
  return (
    <Card title="Recent student enrolments" action={<CardLink href="/tutor/students" />}>
      <Query query={records}>
        {(list) => list.length ? (
          <ul className="space-y-2">
            {[...list].sort((a, b) => Date.parse(b.enrolledAt) - Date.parse(a.enrolledAt)).slice(0, 5).map((r) => (
              <li key={`${r.studentId}:${r.courseId}`} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <span className="min-w-0"><span className="font-semibold">{r.name ?? studentLabel(r.studentId)}</span> · {r.courseTitle}</span>
                <time dateTime={r.enrolledAt} className="text-xs text-slate-500">{when(r.enrolledAt)}</time>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No enrolments on your courses yet" />}
      </Query>
    </Card>
  );
}

const QUICK: [string, string][] = [['/tutor/courses', 'Manage my courses'], ['/tutor/assignments', 'Review assignments'], ['/tutor/students', 'View students'], ['/tutor/availability', 'Set availability'], ['/tutor/profile', 'My profile']];

export function TutorQuickActions() {
  return (
    <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
      {QUICK.map(([href, label]) => <Link key={href} href={href} className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50">{label}</Link>)}
    </nav>
  );
}

export function TutorDashboardView(): ReactNode {
  return (
    <>
      <TutorWelcome />
      <TutorStatistics />
      <TutorQuickActions />
      <div className="grid gap-4 xl:grid-cols-2">
        <TutorSchedulePreview />
        <TutorPendingEvaluations />
        <TutorCoursePreview />
        <StudentsPreview />
        <TutorRecentEnrolments />
        <TutorActivityTimeline />
      </div>
    </>
  );
}
