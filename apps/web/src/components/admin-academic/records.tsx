'use client';

import Link from 'next/link';
import { useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { Query, useApi } from '@/components/query';
import { Button, Card, CardLink, EmptyState, Progress, Table } from '@/components/ui';
import { words } from '@/lib/discovery';
import { day, ENROLMENT_STATUSES, moment, OVERSIGHT, percent, type CoursePerformance, type CourseTutors, type EnrolmentRow, type History, type Summary } from '@/lib/oversight';
import { PagedList, Select, State } from './shared';

const link = (href: string, text: string) => <Link href={href} className="font-semibold text-(--accent) underline">{text}</Link>;

function EnrolmentHistory({ enrolment, close }: { enrolment: EnrolmentRow; close: () => void }) {
  const q = useApi<History>(`${OVERSIGHT}/enrolments/${enrolment.id}/history`);
  return (
    <Card title={`History: ${enrolment.studentName ?? 'student'} on ${enrolment.courseTitle}`} action={<Button variant="outline" onClick={close}>Close</Button>}>
      <Query query={q}>
        {(h) => (
          <div className="space-y-3">
            <Table head={['Enrolled', 'Status', 'How', 'Ended']} rows={h.enrolments.map((e) => [day(e.enrolledAt), <State key="s" value={e.status} />, words(e.source), day(e.endedAt)])} />
            {h.events.length
              ? <ul className="space-y-1 text-sm">{h.events.map((e) => <li key={e.id}>{moment(e.at)} · {words(e.action)} · {e.actorName ?? 'Unknown'}</li>)}</ul>
              : <p className="text-sm text-slate-600">No audit entries were recorded for these enrolments.</p>}
          </div>
        )}
      </Query>
    </Card>
  );
}

export function AdminEnrolments() {
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<EnrolmentRow | null>(null);
  return (
    <div className="space-y-4">
      {selected && <EnrolmentHistory enrolment={selected} close={() => setSelected(null)} />}
      <Card>
        <PagedList<EnrolmentRow>
          path={`${OVERSIGHT}/enrolments`} noun="enrolments" searchLabel="Search by student or course" filters={{ status }}
          controls={<Select label="Enrolment status" value={status} onChange={setStatus} options={ENROLMENT_STATUSES} all="Any status" />}
          head={['Student', 'Course', 'Status', 'Enrolled', 'Progress', 'Completion', 'History']}
          row={(e) => [
            link(`/admin/students/${e.studentId}`, e.studentName ?? 'Unnamed student'),
            e.courseTitle, <State key="s" value={e.status} />, day(e.enrolledAt),
            <div key="p" className="min-w-28"><Progress value={e.progressPercentage} label={`${e.studentName} progress on ${e.courseTitle}`} /></div>,
            <State key="c" value={e.completionStatus} />,
            <button key="h" type="button" className="min-h-11 font-semibold text-(--accent) underline" onClick={() => setSelected(e)}>History<span className="sr-only"> of {e.studentName} on {e.courseTitle}</span></button>,
          ]}
        />
        <p className="mt-3 text-xs text-slate-500">This page is read-only. Students enrol and withdraw themselves under the existing enrolment rules.</p>
      </Card>
    </div>
  );
}

export function AdminPerformance() {
  const q = useApi<{ items: CoursePerformance[] }>(`${OVERSIGHT}/performance`);
  const [text, setText] = useState('');
  return (
    <Query query={q}>
      {({ items }) => {
        const shown = items.filter((c) => c.title.toLowerCase().includes(text.trim().toLowerCase()));
        return (
          <div className="space-y-4">
            <Labelled label="Search by course" className="max-w-sm"><input type="search" className={control} value={text} onChange={(e) => setText(e.target.value)} /></Labelled>
            <Card title="Completion and progress">
              {shown.length
                ? <Table head={['Course', 'Publication', 'Enrolled', 'Completed', 'Completion rate', 'Average progress']} rows={shown.map((c) => [c.title, <State key="s" value={c.status} />, c.enrolled, c.completed, percent(c.completionRate), percent(c.averageProgress)])} />
                : <EmptyState title="No courses found" />}
            </Card>
            <Card title="Assignment submissions">
              <Table head={['Course', 'Submitted', 'Awaiting evaluation', 'Evaluated, not released', 'Released']} rows={shown.map((c) => [c.title, c.assignments.submitted, c.assignments.awaitingEvaluation, c.assignments.evaluatedNotReleased, c.assignments.released])} />
            </Card>
            <Card title="Examinations">
              <Table head={['Course', 'Students who sat', 'Awaiting evaluation', 'Evaluated, not released', 'Released', 'Pass rate of released']} rows={shown.map((c) => [c.title, c.examinations.participants, c.examinations.awaitingEvaluation, c.examinations.evaluatedNotReleased, c.examinations.released, percent(c.examinations.passRate)])} />
              <p className="mt-2 text-xs text-slate-500">These are totals. A dash means there is nothing to measure yet.</p>
            </Card>
          </div>
        );
      }}
    </Query>
  );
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
