'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Clock, GraduationCap, ShieldAlert, ShieldCheck, UserCheck, Users, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { control, ConfirmButton, Labelled, Problem } from '@/components/admin-courses/shared';
import { figure, Query, useApi } from '@/components/query';
import { Card, EmptyState, Progress, StatCard, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { words } from '@/lib/discovery';
import { ACCOUNT_STATUSES, day, ENROLMENT_STATUSES, OVERSIGHT, percent, type StudentDetail, type StudentRow, type TutorDetail, type TutorRow } from '@/lib/oversight';
import { useSession } from '@/lib/session';
import { AdminStudentControlPanel } from './AdminStudentControlPanel';
import { AdminTutorVerificationPanel } from './AdminTutorVerificationPanel';
import { Fact, PagedList, Select, State } from './shared';

const back = (href: string, label: string) => <Link href={href} className="text-sm font-semibold text-(--accent) underline">{label}</Link>;
const open = (href: string, name: string) => (
  <Link href={href} className="font-semibold text-(--accent) underline">View<span className="sr-only"> {name}</span></Link>
);

interface StudentSummary {
  totalStudents: number;
  activeStudents: number;
  enrolledStudents: number;
  pendingEnrollments: number;
}

export function AdminStudents() {
  const [enrolmentStatus, setStatus] = useState('');
  const summary = useApi<StudentSummary>('/admin/students/summary');
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={GraduationCap} label="Total Students" value={figure(summary, (s) => s.totalStudents)} />
        <StatCard icon={Users} label="Active Students" value={figure(summary, (s) => s.activeStudents)} />
        <StatCard icon={BookOpen} label="Enrolled Students" value={figure(summary, (s) => s.enrolledStudents)} />
        <StatCard icon={Clock} label="Pending Enrollments" value={figure(summary, (s) => s.pendingEnrollments)} />
      </div>
      <Card>
        <PagedList<StudentRow>
          path={`${OVERSIGHT}/students`} noun="students" searchLabel="Search by name or email" filters={{ enrolmentStatus }}
          controls={<Select label="Enrolment status" value={enrolmentStatus} onChange={setStatus} options={ENROLMENT_STATUSES} all="Any enrolment" />}
          head={['Student', 'Email', 'Account', 'Courses', 'Completed', 'Registered', 'Details']}
          row={(s) => [s.name ?? 'No name', <span key="e" className="break-all">{s.email ?? '—'}</span>, <State key="s" value={s.accountStatus} />, s.enrolledCourses, s.completedCourses, day(s.registeredAt), <span key="v">{open(`/admin/students/${s.id}`, s.name ?? s.email ?? 'student')}</span>]}
        />
      </Card>
    </div>
  );
}

export function AdminStudent({ studentId }: { studentId: string }) {
  const q = useApi<StudentDetail>(`${OVERSIGHT}/students/${studentId}`);
  return (
    <div className="space-y-4">
      {back('/admin/students', 'Back to students')}
      <Query query={q}>
        {(s) => (
          <>
            <Card title={s.name ?? 'Unnamed student'}>
              <dl className="grid gap-3 sm:grid-cols-3">
                <Fact label="Email">{s.email ?? '—'}</Fact>
                <Fact label="Account"><State value={s.accountStatus} /></Fact>
                <Fact label="Registered">{day(s.registeredAt)}</Fact>
              </dl>
            </Card>
            <Card title="Courses and progress">
              {s.enrolments.length ? (
                <Table
                  head={['Course', 'Enrolment', 'Enrolled', 'Progress', 'Lessons', 'Completion']}
                  rows={s.enrolments.map((e) => [e.courseTitle, <State key="s" value={e.status} />, day(e.enrolledAt), <div key="p" className="min-w-28"><Progress value={e.progressPercentage} label={`${e.courseTitle} progress`} /></div>, `${e.completedLessons} of ${e.totalLessons}`, <State key="c" value={e.completionStatus} />])}
                />
              ) : <EmptyState title="This student has not enrolled in a course" />}
            </Card>
            <Card title="Assignments">
              {s.assignments.length ? (
                <Table
                  head={['Assignment', 'Course', 'Attempt', 'Submitted', 'Status', 'Released marks']}
                  rows={s.assignments.map((a) => [a.title, a.courseTitle, a.attemptNumber, `${day(a.submittedAt)}${a.isLate ? ' · late' : ''}`, <State key="s" value={a.state} />, a.marks === null ? '—' : `${a.marks} of ${a.maximumMarks}`])}
                />
              ) : <EmptyState title="No assignment work yet" />}
            </Card>
            <Card title="Examinations">
              {s.examinations.length ? (
                <Table
                  head={['Examination', 'Course', 'Attempt', 'Submitted', 'Status', 'Released result']}
                  rows={s.examinations.map((e) => [e.title, e.courseTitle ?? '—', e.attemptNumber, day(e.submittedAt), <State key="s" value={e.state} />, e.marks === null ? '—' : `${e.marks} of ${e.maximumMarks} (${percent(e.percentage)}) · ${words(e.passStatus!)}`])}
                />
              ) : <EmptyState title="No examination attempts yet" />}
              <p className="mt-2 text-xs text-slate-500">Marks appear only after release. Questions and answers are never shown here.</p>
            </Card>
            <Card title="Certificates">
              {s.certificates.length ? (
                <Table
                  head={['Number', 'Course', 'Issued', 'Status']}
                  rows={s.certificates.map((c) => [c.certificateNumber, c.courseTitle, day(c.issuedAt), <State key="s" value={c.status} />])}
                />
              ) : <EmptyState title="No certificates issued" />}
              <p className="mt-2 text-xs text-slate-500">Revocation and history are on the <Link href="/admin/certificates" className="underline">Certificates</Link> page.</p>
            </Card>
            <AdminStudentControlPanel studentId={studentId} enrolments={s.enrolments} />
          </>
        )}
      </Query>
    </div>
  );
}

interface TutorSummary {
  totalTutors: number;
  pendingVerification: number;
  approvedTutors: number;
  rejectedApplications: number;
  suspendedTutors: number;
}

export function AdminTutors() {
  const [accountStatus, setStatus] = useState('');
  const [verificationStatus, setVerification] = useState('');
  const summary = useApi<TutorSummary>('/admin/tutors/summary');
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard icon={UserCheck} label="Total Tutors" value={figure(summary, (s) => s.totalTutors)} />
        <StatCard icon={Clock} label="Pending Verification" value={figure(summary, (s) => s.pendingVerification)} />
        <StatCard icon={ShieldCheck} label="Approved Tutors" value={figure(summary, (s) => s.approvedTutors)} />
        <StatCard icon={XCircle} label="Rejected Applications" value={figure(summary, (s) => s.rejectedApplications)} />
        <StatCard icon={ShieldAlert} label="Suspended Tutors" value={figure(summary, (s) => s.suspendedTutors)} />
      </div>
      <Card>
        <PagedList<TutorRow>
          path={`${OVERSIGHT}/tutors`} noun="tutors" searchLabel="Search by name or email" filters={{ accountStatus, verificationStatus }}
          controls={(
            <>
              <Select label="Account status" value={accountStatus} onChange={setStatus} options={ACCOUNT_STATUSES} all="Any account status" />
              <Select label="Verification" value={verificationStatus} onChange={setVerification} options={['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'SUSPENDED']} all="Any verification" />
            </>
          )}
          head={['Tutor', 'Email', 'Account', 'Verification', 'Courses', 'Students', 'Details']}
          row={(t) => [t.name ?? 'No name', <span key="e" className="break-all">{t.email ?? '—'}</span>, <State key="s" value={t.accountStatus} />, t.verificationStatus ? <State key="v" value={t.verificationStatus} /> : 'No profile', t.courses, t.students, <span key="o">{open(`/admin/tutors/${t.id}`, t.name ?? t.email ?? 'tutor')}</span>]}
        />
      </Card>
    </div>
  );
}

/** Suspending an account signs the person out everywhere. Only a super administrator holds the permission. */
function AccountAccess({ tutor }: { tutor: TutorDetail }) {
  const { user } = useSession();
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const change = useMutation({
    mutationFn: (status: string) => api(`/admin/users/${tutor.id}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason: reason.trim() || undefined }) }),
    onSuccess: () => { setReason(''); void client.invalidateQueries(); },
  });
  if (!user?.roles.includes('SUPER_ADMIN')) return <p className="text-sm text-slate-600">Only a super administrator can suspend or reactivate an account.</p>;
  const suspended = tutor.accountStatus !== 'ACTIVE';
  return (
    <div className="space-y-2">
      {!suspended && (
        <Labelled label="Reason for suspending" className="max-w-md">
          <input className={control} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </Labelled>
      )}
      {suspended
        ? <ConfirmButton label="Reactivate account" question="Let this tutor sign in again?" busy={change.isPending} onConfirm={() => change.mutate('ACTIVE')} />
        : reason.trim()
          ? <ConfirmButton label="Suspend account" question="The tutor is signed out and cannot sign in until reactivated." busy={change.isPending} onConfirm={() => change.mutate('SUSPENDED')} />
          : <p className="text-xs text-slate-500">Give a reason to suspend this account.</p>}
      <Problem error={change.error} />
    </div>
  );
}

export function AdminTutor({ tutorId }: { tutorId: string }) {
  const q = useApi<TutorDetail>(`${OVERSIGHT}/tutors/${tutorId}`);
  return (
    <div className="space-y-4">
      {back('/admin/tutors', 'Back to tutors')}
      <Query query={q}>
        {(t) => (
          <>
            <Card title={t.name ?? 'Unnamed tutor'}>
              <dl className="grid gap-3 sm:grid-cols-3">
                <Fact label="Email">{t.email ?? '—'}</Fact>
                <Fact label="Account"><State value={t.accountStatus} /></Fact>
                <Fact label="Registered">{day(t.registeredAt)}</Fact>
                {t.profile ? (
                  <>
                    <Fact label="Verification"><State value={t.profile.verificationStatus} /></Fact>
                    <Fact label="Experience">{t.profile.experienceYears} years</Fact>
                    <Fact label="Headline">{t.profile.headline ?? '—'}</Fact>
                  </>
                ) : <Fact label="Tutor profile">Not created yet</Fact>}
              </dl>
              {t.profile?.bio && <p className="mt-3 text-sm text-slate-700">{t.profile.bio}</p>}
            </Card>
            <Card title="Assigned courses">
              {t.courses.length ? (
                <Table
                  head={['Course', 'Publication', 'Students', 'Assigned through', 'Manage']}
                  rows={t.courses.map((c) => [c.title, <State key="s" value={c.status} />, c.enrolled, c.assignedThrough === 'DIRECT' ? 'Course editor' : 'Academic group', <Link key="m" href={`/admin/courses/${c.courseId}`} className="font-semibold text-(--accent) underline">Open course<span className="sr-only"> {c.title}</span></Link>])}
                />
              ) : <EmptyState title="No courses are assigned to this tutor" />}
              <p className="mt-2 text-xs text-slate-500">To assign or change a tutor, edit a draft course in <Link href="/admin/courses" className="underline">Course Management</Link>. A published course must be unpublished first. Group assignments are managed with the academic group.</p>
            </Card>
            <Card title="Account access"><AccountAccess tutor={t} /></Card>
            {t.profile && t.performance && t.verification && (
              <AdminTutorVerificationPanel profileId={t.profile.id} status={t.profile.verificationStatus} performance={t.performance} verification={t.verification} />
            )}
          </>
        )}
      </Query>
    </div>
  );
}
