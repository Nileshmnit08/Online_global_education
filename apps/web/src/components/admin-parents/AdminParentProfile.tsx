'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { control, ConfirmButton, Labelled, Problem } from '@/components/admin-courses/shared';
import { Fact, State } from '@/components/admin-academic/shared';
import { Query, useApi } from '@/components/query';
import { Button, Card, cx, EmptyState, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { day } from '@/lib/oversight';

const PERMISSION_LABELS: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'VIEW_PROFILE', label: 'Student profile' },
  { code: 'VIEW_PROGRESS', label: 'Academic progress' },
  { code: 'VIEW_ASSIGNMENTS', label: 'Assignments' },
  { code: 'VIEW_RESULTS', label: 'Published examination results' },
  { code: 'VIEW_ATTENDANCE', label: 'Attendance' },
  { code: 'RECEIVE_NOTIFICATIONS', label: 'Permitted communication' },
];

interface ParentDetailResponse {
  parent: {
    id: string;
    email: string | null;
    mobileNumber: string | null;
    name: string | null;
    accountStatus: string;
    emailVerifiedAt: string | null;
    mobileVerifiedAt: string | null;
    guardianStatus: string;
    preferredLanguage: string | null;
    timezone: string | null;
    createdAt: string;
  };
  relationships: Array<{
    id: string;
    studentId: string;
    studentName: string | null;
    studentEmail: string | null;
    studentCode: string | null;
    studentStatus: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: string;
    verifiedAt: string | null;
    revokedAt: string | null;
    revocationReason: string | null;
    createdAt: string;
    permissions: Array<{
      id: string;
      permissionCode: string;
      permissionStatus: 'GRANTED' | 'REVOKED';
    }>;
  }>;
  consents: Array<{
    id: string;
    studentId: string;
    consentType: string;
    consentStatus: string;
    collectedAt: string;
  }>;
  communication: {
    tutorEnquiriesCount: number;
  };
  activity: Array<{
    id: string;
    action: string;
    resourceType: string;
    actorEmail: string;
    createdAt: string;
  }>;
}

const TABS = [
  ['overview', 'Overview'],
  ['personal', 'Personal Information'],
  ['students', 'Linked Students'],
  ['verification', 'Verification'],
  ['access', 'Academic Access'],
  ['communication', 'Communication'],
  ['activity', 'Activity History'],
] as const;

type TabId = (typeof TABS)[number][0];

export function AdminParentProfile({ parentId }: { parentId: string }) {
  const client = useQueryClient();
  const [tab, setTab] = useState<TabId>('overview');
  const [studentId, setStudentId] = useState('');
  const [relationshipType, setRelationshipType] = useState('LEGAL_GUARDIAN');
  const [isPrimary, setIsPrimary] = useState(false);
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const query = useApi<ParentDetailResponse>(`/admin/parents/${parentId}`);

  const act = useMutation({
    mutationFn: ({ path, method = 'POST', body }: { path: string; method?: string; body?: unknown }) =>
      api(path, { method, body: JSON.stringify(body ?? {}) }),
    onSuccess: () => {
      setNotice('Updated parent/guardian record.');
      setStudentId('');
      void client.invalidateQueries();
    },
  });

  const handleLinkStudent = (e: FormEvent) => {
    e.preventDefault();
    if (!studentId.trim()) return;
    act.mutate({
      path: `/admin/parents/${parentId}/students`,
      body: { studentId: studentId.trim(), relationshipType, isPrimaryGuardian: isPrimary },
    });
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/parents" className="text-sm font-semibold text-(--accent) underline">
        Back to parents
      </Link>
      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>}
      <Problem error={act.error} />

      <Query query={query}>
        {(data) => (
          <>
            <Card title={data.parent.name ?? data.parent.email ?? 'Parent Profile'}>
              <div role="tablist" className="flex flex-wrap gap-2">
                {TABS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={cx(
                      'min-h-10 rounded-lg px-3 text-xs font-semibold sm:text-sm',
                      tab === id ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Card>

            {tab === 'overview' && (
              <Card title="Overview">
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <Fact label="Account Status"><State value={data.parent.accountStatus} /></Fact>
                  <Fact label="Guardian Status"><State value={data.parent.guardianStatus} /></Fact>
                  <Fact label="Active Linked Students">
                    {data.relationships.filter((r) => r.accessStatus === 'ACTIVE').length}
                  </Fact>
                  <Fact label="Pending Verification">
                    {data.relationships.filter((r) => r.accessStatus === 'PENDING_VERIFICATION').length}
                  </Fact>
                  <Fact label="Consents Recorded">{data.consents.length}</Fact>
                  <Fact label="Registered">{day(data.parent.createdAt)}</Fact>
                </dl>
              </Card>
            )}

            {tab === 'personal' && (
              <Card title="Personal Information">
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <Fact label="Full Name">{data.parent.name ?? '—'}</Fact>
                  <Fact label="Email">{data.parent.email ?? '—'}</Fact>
                  <Fact label="Mobile">{data.parent.mobileNumber ?? '—'}</Fact>
                  <Fact label="Email Verified">{data.parent.emailVerifiedAt ? day(data.parent.emailVerifiedAt) : 'Unverified'}</Fact>
                  <Fact label="Mobile Verified">{data.parent.mobileVerifiedAt ? day(data.parent.mobileVerifiedAt) : 'Unverified'}</Fact>
                  <Fact label="Language / Timezone">
                    {[data.parent.preferredLanguage, data.parent.timezone].filter(Boolean).join(' · ') || '—'}
                  </Fact>
                </dl>
              </Card>
            )}

            {tab === 'students' && (
              <Card title="Linked Students">
                {data.relationships.length ? (
                  <Table
                    head={['Student', 'Code', 'Relationship', 'Status', 'Linked', 'Action']}
                    rows={data.relationships.map((r) => [
                      r.studentName ?? r.studentEmail ?? r.studentId,
                      r.studentCode ?? '—',
                      `${r.relationshipType}${r.isPrimaryGuardian ? ' (Primary)' : ''}`,
                      <State key="s" value={r.accessStatus} />,
                      day(r.createdAt),
                      <Link key="v" href={`/admin/students/${r.studentId}`} className="font-semibold text-(--accent) underline">
                        Open student
                      </Link>,
                    ])}
                  />
                ) : <EmptyState title="No students linked to this parent yet" />}

                <form onSubmit={handleLinkStudent} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
                  <Labelled label="Student User ID (UUID)">
                    <input
                      className={control}
                      value={studentId}
                      placeholder="UUID of STUDENT account"
                      onChange={(e) => setStudentId(e.target.value)}
                    />
                  </Labelled>
                  <Labelled label="Relationship Type">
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
                    <Button type="submit" variant="accent" busy={act.isPending} disabled={!studentId.trim()}>
                      Link student
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {tab === 'verification' && (
              <Card title="Guardian Verification Queue & History">
                {data.relationships.length ? (
                  <div className="space-y-3">
                    {data.relationships.map((r) => {
                      const reason = reasonMap[r.id] ?? '';
                      return (
                        <div key={r.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold">{r.studentName ?? r.studentEmail ?? r.studentId}</div>
                              <div className="text-xs text-slate-500">
                                {r.relationshipType} · Created {day(r.createdAt)}
                                {r.verifiedAt ? ` · Verified ${day(r.verifiedAt)}` : ''}
                              </div>
                              {r.revocationReason && <div className="mt-1 text-xs text-red-700">Note: {r.revocationReason}</div>}
                            </div>
                            <State value={r.accessStatus} />
                          </div>
                          {r.accessStatus !== 'REVOKED' && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {r.accessStatus !== 'ACTIVE' && (
                                <ConfirmButton
                                  label="Approve"
                                  question="Verify this guardian relationship and grant default academic access?"
                                  busy={act.isPending}
                                  onConfirm={() =>
                                    act.mutate({
                                      path: `/admin/parents/${parentId}/relationships/${r.id}/verify`,
                                      body: { decision: 'APPROVE' },
                                    })
                                  }
                                />
                              )}
                              <input
                                className="min-h-9 rounded-lg border border-slate-300 px-2 text-xs"
                                placeholder="Reason for reject / request info / revoke"
                                value={reason}
                                onChange={(e) => setReasonMap({ ...reasonMap, [r.id]: e.target.value })}
                              />
                              {reason.trim().length >= 3 && (
                                <>
                                  {r.accessStatus !== 'ACTIVE' && (
                                    <>
                                      <ConfirmButton
                                        label="Reject"
                                        question="Reject this relationship?"
                                        busy={act.isPending}
                                        onConfirm={() =>
                                          act.mutate({
                                            path: `/admin/parents/${parentId}/relationships/${r.id}/verify`,
                                            body: { decision: 'REJECT', reason: reason.trim() },
                                          })
                                        }
                                      />
                                      <ConfirmButton
                                        label="Request info"
                                        question="Request additional verification evidence?"
                                        busy={act.isPending}
                                        onConfirm={() =>
                                          act.mutate({
                                            path: `/admin/parents/${parentId}/relationships/${r.id}/verify`,
                                            body: { decision: 'REQUEST_INFO', reason: reason.trim() },
                                          })
                                        }
                                      />
                                    </>
                                  )}
                                  <ConfirmButton
                                    label="Revoke"
                                    question="Revoke this relationship and immediately remove all student academic access?"
                                    busy={act.isPending}
                                    onConfirm={() =>
                                      act.mutate({
                                        path: `/admin/parents/${parentId}/relationships/${r.id}/revoke`,
                                        body: { reason: reason.trim() },
                                      })
                                    }
                                  />
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : <EmptyState title="No relationships to verify" />}
              </Card>
            )}

            {tab === 'access' && (
              <Card title="Student-Specific Academic Access Permissions">
                {data.relationships.filter((r) => r.accessStatus === 'ACTIVE').length ? (
                  <div className="space-y-4">
                    {data.relationships
                      .filter((r) => r.accessStatus === 'ACTIVE')
                      .map((r) => {
                        const statusOf = (code: string) =>
                          r.permissions.find((p) => p.permissionCode === code)?.permissionStatus === 'GRANTED';
                        return (
                          <div key={r.id} className="rounded-xl border border-slate-200 p-4">
                            <div className="mb-3 font-semibold text-slate-900">
                              {r.studentName ?? r.studentEmail ?? r.studentId}
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {PERMISSION_LABELS.map(({ code, label }) => {
                                const granted = statusOf(code);
                                return (
                                  <div key={code} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                                    <span className="font-medium text-slate-700">{label}</span>
                                    <Button
                                      type="button"
                                      variant={granted ? 'accent' : 'outline'}
                                      busy={act.isPending}
                                      onClick={() =>
                                        act.mutate({
                                          path: `/admin/parents/${parentId}/relationships/${r.id}/permissions`,
                                          method: 'PUT',
                                          body: {
                                            permissions: [
                                              {
                                                permissionCode: code,
                                                permissionStatus: granted ? 'REVOKED' : 'GRANTED',
                                              },
                                            ],
                                          },
                                        })
                                      }
                                    >
                                      {granted ? 'Granted' : 'Revoked'}
                                    </Button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <EmptyState title="No verified active relationships">
                    Unverified or revoked relationships cannot be granted academic access permissions.
                  </EmptyState>
                )}
              </Card>
            )}

            {tab === 'communication' && (
              <Card title="Communication & Consents">
                <p className="mb-3 text-sm text-slate-700">
                  Tutor enquiries submitted by this parent: <strong>{data.communication.tutorEnquiriesCount}</strong>
                </p>
                {data.consents.length ? (
                  <Table
                    head={['Consent Type', 'Status', 'Collected']}
                    rows={data.consents.map((c) => [c.consentType, <State key="s" value={c.consentStatus} />, day(c.collectedAt)])}
                  />
                ) : <EmptyState title="No guardian consents recorded" />}
              </Card>
            )}

            {tab === 'activity' && (
              <Card title="Activity & Audit History">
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
                ) : <EmptyState title="No activity recorded" />}
              </Card>
            )}
          </>
        )}
      </Query>
    </div>
  );
}
