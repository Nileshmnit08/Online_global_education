'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { control, ConfirmButton, Labelled, Problem } from '@/components/admin-courses/shared';
import { Query, useApi } from '@/components/query';
import { Button, Card, EmptyState, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { day } from '@/lib/oversight';
import { useSession } from '@/lib/session';
import { Fact, State } from './shared';

interface StudentOverviewData {
  student: {
    id: string;
    email: string | null;
    mobileNumber: string | null;
    accountStatus: string;
    emailVerifiedAt: string | null;
    mobileVerifiedAt: string | null;
    studentProfile: {
      studentCode: string;
      academicStatus: string;
      onboardingStatus: string;
      preferredLanguage: string | null;
      timezone: string | null;
    } | null;
  };
  guardians: Array<{
    id: string;
    guardianUserId: string;
    guardianEmail: string | null;
    guardianName: string | null;
    guardianStatus: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: string;
    revocationReason: string | null;
    createdAt: string;
  }>;
  classes: Array<{
    id: string;
    classId: string;
    title: string;
    startAt: string;
    status: string;
    attendanceStatus: string | null;
  }>;
  activity: Array<{
    id: string;
    action: string;
    resourceType: string;
    actorEmail: string;
    createdAt: string;
  }>;
}

interface PublishedCourseItem {
  id: string;
  title: string;
  status: string;
}

export function AdminStudentControlPanel({
  studentId,
  enrolments,
}: {
  studentId: string;
  enrolments: Array<{ id: string; courseTitle: string; status: string }>;
}) {
  const { user } = useSession();
  const client = useQueryClient();
  const [parentUserId, setParentUserId] = useState('');
  const [relationshipType, setRelationshipType] = useState('LEGAL_GUARDIAN');
  const [isPrimary, setIsPrimary] = useState(false);
  const [revokeReason, setRevokeReason] = useState<Record<string, string>>({});
  const [courseId, setCourseId] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const overview = useApi<StudentOverviewData>(`/admin/students/${studentId}/overview`);
  const coursesQuery = useApi<{ items?: PublishedCourseItem[]; courses?: PublishedCourseItem[] }>('/admin/courses?status=PUBLISHED&limit=50');
  const publishedCourses = (coursesQuery.data?.items ?? coursesQuery.data?.courses ?? []).filter(
    (c) => c.status === 'PUBLISHED',
  );

  const roles = user?.roles ?? [];
  const isSuperAdmin = roles.includes('SUPER_ADMIN');
  const canManageParents = isSuperAdmin || roles.includes('OPERATIONS_ADMIN') || roles.includes('PLATFORM_ADMIN');

  const act = useMutation({
    mutationFn: ({ path, method = 'POST', body }: { path: string; method?: string; body?: unknown }) =>
      api(path, { method, body: JSON.stringify(body ?? {}) }),
    onSuccess: (_res, vars) => {
      setNotice(`Updated: ${vars.path.split('/').pop()}`);
      setParentUserId('');
      setCourseId('');
      setSuspendReason('');
      void client.invalidateQueries();
    },
  });

  const submitLinkParent = (e: FormEvent) => {
    e.preventDefault();
    if (!parentUserId.trim()) return;
    act.mutate({
      path: `/admin/students/${studentId}/parents`,
      body: { parentUserId: parentUserId.trim(), relationshipType, isPrimaryGuardian: isPrimary },
    });
  };

  const submitEnroll = (e: FormEvent) => {
    e.preventDefault();
    if (!courseId) return;
    act.mutate({
      path: `/admin/students/${studentId}/enrolments`,
      body: { courseId },
    });
  };

  return (
    <div className="space-y-4">
      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>}
      <Problem error={act.error} />

      <Query query={overview}>
        {(data) => (
          <>
            <Card title="Academic & Verification Profile">
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <Fact label="Student Code">{data.student.studentProfile?.studentCode ?? '—'}</Fact>
                <Fact label="Academic Status">{data.student.studentProfile?.academicStatus ?? '—'}</Fact>
                <Fact label="Onboarding">{data.student.studentProfile?.onboardingStatus ?? '—'}</Fact>
                <Fact label="Email Verified">{data.student.emailVerifiedAt ? day(data.student.emailVerifiedAt) : 'Unverified'}</Fact>
                <Fact label="Mobile Verified">{data.student.mobileVerifiedAt ? day(data.student.mobileVerifiedAt) : 'Unverified'}</Fact>
                <Fact label="Language / Timezone">
                  {[data.student.studentProfile?.preferredLanguage, data.student.studentProfile?.timezone].filter(Boolean).join(' · ') || '—'}
                </Fact>
              </dl>
            </Card>

            <Card title="Parent & Guardian Relationships">
              {data.guardians.length ? (
                <div className="mb-4 space-y-2">
                  {data.guardians.map((g) => {
                    const reason = revokeReason[g.id] ?? '';
                    return (
                      <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                        <div>
                          <div className="font-semibold">
                            {g.guardianName ?? g.guardianEmail ?? g.guardianUserId}
                            {g.isPrimaryGuardian && <span className="ms-2 rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-900">PRIMARY</span>}
                          </div>
                          <div className="text-xs text-slate-500">
                            {g.relationshipType} · {g.guardianEmail ?? 'No email'} · Linked {day(g.createdAt)}
                          </div>
                          {g.revocationReason && <div className="text-xs text-red-700">Revoked: {g.revocationReason}</div>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <State value={g.accessStatus} />
                          {canManageParents && g.accessStatus !== 'REVOKED' && (
                            <>
                              <input
                                className="min-h-9 rounded-lg border border-slate-300 px-2 text-xs"
                                placeholder="Revocation reason"
                                value={reason}
                                onChange={(e) => setRevokeReason({ ...revokeReason, [g.id]: e.target.value })}
                              />
                              {reason.trim().length >= 3 && (
                                <ConfirmButton
                                  label="Revoke link"
                                  question="Revoke this parent-student relationship? Historical records are kept."
                                  busy={act.isPending}
                                  onConfirm={() =>
                                    act.mutate({
                                      path: `/admin/students/${studentId}/parents/${g.id}/revoke`,
                                      body: { reason: reason.trim() },
                                    })
                                  }
                                />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mb-4"><EmptyState title="No parent or guardian links" /></div>
              )}

              {canManageParents && (
                <form onSubmit={submitLinkParent} className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-4">
                  <Labelled label="Parent User ID (UUID)">
                    <input
                      className={control}
                      value={parentUserId}
                      placeholder="UUID of verified PARENT account"
                      onChange={(e) => setParentUserId(e.target.value)}
                    />
                  </Labelled>
                  <Labelled label="Relationship">
                    <select className={control} value={relationshipType} onChange={(e) => setRelationshipType(e.target.value)}>
                      <option value="LEGAL_GUARDIAN">Legal Guardian</option>
                      <option value="PARENT">Parent</option>
                      <option value="EMERGENCY_CONTACT">Emergency Contact</option>
                    </select>
                  </Labelled>
                  <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
                    <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
                    Primary guardian
                  </label>
                  <div className="self-end">
                    <Button type="submit" variant="accent" busy={act.isPending} disabled={!parentUserId.trim()}>
                      Link parent
                    </Button>
                  </div>
                </form>
              )}
            </Card>

            <Card title="Course Enrollment Control">
              <form onSubmit={submitEnroll} className="mb-4 flex flex-wrap items-end gap-2">
                <Labelled label="Enroll in published course" className="min-w-64 flex-1">
                  <select className={control} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                    <option value="">Select a published course…</option>
                    {publishedCourses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </Labelled>
                <Button type="submit" variant="accent" busy={act.isPending} disabled={!courseId}>
                  Enroll student
                </Button>
              </form>

              {enrolments.filter((e) => e.status !== 'WITHDRAWN').length ? (
                <div className="space-y-2">
                  {enrolments
                    .filter((e) => e.status !== 'WITHDRAWN')
                    .map((e) => (
                      <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                        <span>{e.courseTitle} <span className="text-xs text-slate-500">({e.status})</span></span>
                        <ConfirmButton
                          label="Withdraw"
                          question={`Withdraw student from "${e.courseTitle}"? Historical progress and grades are preserved.`}
                          busy={act.isPending}
                          onConfirm={() =>
                            act.mutate({
                              path: `/admin/students/${studentId}/enrolments/${e.id}/withdraw`,
                              body: { reason: 'Withdrawn by administrator' },
                            })
                          }
                        />
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No active enrollments available to withdraw.</p>
              )}
            </Card>

            <Card title="Recent Class History">
              {data.classes.length ? (
                <Table
                  head={['Class', 'Date', 'Class Status', 'Attendance']}
                  rows={data.classes.map((c) => [
                    c.title,
                    day(c.startAt),
                    <State key="s" value={c.status} />,
                    c.attendanceStatus ?? '—',
                  ])}
                />
              ) : <EmptyState title="No class sessions recorded" />}
            </Card>

            <Card title="Account Controls & Activity History">
              {isSuperAdmin ? (
                <div className="mb-4 flex flex-wrap items-end gap-2 border-b border-slate-100 pb-4">
                  {data.student.accountStatus === 'ACTIVE' ? (
                    <>
                      <Labelled label="Reason for suspension" className="min-w-60 flex-1">
                        <input className={control} value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} />
                      </Labelled>
                      {suspendReason.trim() && (
                        <ConfirmButton
                          label="Suspend student account"
                          question="Suspend this student account and revoke active sessions?"
                          busy={act.isPending}
                          onConfirm={() =>
                            act.mutate({
                              path: `/admin/users/${studentId}/status`,
                              method: 'PATCH',
                              body: { status: 'SUSPENDED', reason: suspendReason.trim() },
                            })
                          }
                        />
                      )}
                    </>
                  ) : (
                    <ConfirmButton
                      label="Reinstate student account"
                      question="Reactivate this student account?"
                      busy={act.isPending}
                      onConfirm={() =>
                        act.mutate({
                          path: `/admin/users/${studentId}/status`,
                          method: 'PATCH',
                          body: { status: 'ACTIVE', reason: 'Reinstated by Super Admin' },
                        })
                      }
                    />
                  )}
                  <ConfirmButton
                    label="Send password reset"
                    question="Email this student a password reset link?"
                    busy={act.isPending}
                    onConfirm={() => act.mutate({ path: `/admin/users/${studentId}/reset-password` })}
                  />
                </div>
              ) : (
                <p className="mb-3 text-xs text-slate-500">Account suspension and password reset controls are restricted to Super Admin.</p>
              )}

              {data.activity.length ? (
                <Table
                  head={['When', 'Action', 'Resource', 'Actor']}
                  rows={data.activity.map((a) => [
                    new Date(a.createdAt).toLocaleString(),
                    a.action,
                    a.resourceType,
                    a.actorEmail,
                  ])}
                />
              ) : <EmptyState title="No administrative activity recorded" />}
            </Card>
          </>
        )}
      </Query>
    </div>
  );
}
