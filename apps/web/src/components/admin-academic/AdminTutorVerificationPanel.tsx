'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { control, ConfirmButton, Labelled, Problem } from '@/components/admin-courses/shared';
import { Button, Card, EmptyState, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { day, type TutorPerformance, type TutorVerification } from '@/lib/oversight';
import { State } from './shared';

interface DocumentAccessDescriptor {
  documentId: string;
  documentName: string;
  mimeType: string | null;
  fileSize: number | null;
  accessMode: string;
  expiresAt: string;
}

/**
 * Teaching counts, verification records and the decisions on them. The data arrives with the tutor's page in one
 * answer (it used to be two more requests, made one after the other); after a decision, the page is asked again.
 */
export function AdminTutorVerificationPanel({ profileId, status, performance: p, verification: d }: {
  profileId: string; status: string; performance: TutorPerformance; verification: TutorVerification;
}) {
  const client = useQueryClient();
  const [notes, setNotes] = useState('');
  const [docReason, setDocReason] = useState<Record<string, string>>({});
  const [docAccess, setDocAccess] = useState<DocumentAccessDescriptor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const decision = useMutation({
    mutationFn: ({ action, body }: { action: string; body?: unknown }) =>
      api(`/admin/tutors/${profileId}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      }),
    onSuccess: (_res, vars) => {
      setNotes('');
      setNotice(`Application action "${vars.action}" recorded.`);
      void client.invalidateQueries();
    },
  });

  const docReview = useMutation({
    mutationFn: ({ docId, decisionValue, reason }: { docId: string; decisionValue: string; reason?: string }) =>
      api(`/admin/tutors/${profileId}/documents/${docId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision: decisionValue, reason }),
      }),
    onSuccess: () => {
      setNotice('Document verification decision saved.');
      void client.invalidateQueries();
    },
  });

  // A read that writes an audit row: never retried on its own, and a failure is shown, not thrown away.
  const access = useMutation({
    mutationFn: (docId: string) => api<DocumentAccessDescriptor>(`/admin/tutors/${profileId}/documents/${docId}/access`),
    onSuccess: setDocAccess,
  });
  const canReopen = status === 'REJECTED' || status === 'SUSPENDED';

  return (
    <div className="space-y-4">
      <Card title="Teaching Performance Overview">
            <dl className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
              <div><dt className="text-xs uppercase text-slate-500">Conducted</dt><dd className="text-lg font-bold">{p.classes.conducted}</dd></div>
              <div><dt className="text-xs uppercase text-slate-500">Upcoming</dt><dd className="text-lg font-bold">{p.classes.upcoming}</dd></div>
              <div><dt className="text-xs uppercase text-slate-500">Cancelled</dt><dd className="text-lg font-bold">{p.classes.cancelled}</dd></div>
              <div><dt className="text-xs uppercase text-slate-500">Evaluations</dt><dd className="text-lg font-bold">{p.evaluationsCompleted}</dd></div>
              <div>
                <dt className="text-xs uppercase text-slate-500">Student Rating</dt>
                <dd className="text-lg font-bold">
                  {p.reviews.averageRating !== null ? `${p.reviews.averageRating.toFixed(1)} (${p.reviews.reviewCount})` : 'No reviews'}
                </dd>
              </div>
              <div><dt className="text-xs uppercase text-slate-500">Availability Rules</dt><dd className="text-lg font-bold">{p.availabilityRulesCount}</dd></div>
            </dl>
      </Card>

              <>
                <Card title="Qualifications, Experience & Languages">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <h3 className="mb-2 text-xs font-bold uppercase text-slate-500">Qualifications</h3>
                      {d.qualifications.length ? (
                        <ul className="space-y-1 text-sm">
                          {d.qualifications.map((q) => (
                            <li key={q.id}>{q.qualificationName} — {q.institutionName} {q.completionYear ? `(${q.completionYear})` : ''}</li>
                          ))}
                        </ul>
                      ) : <p className="text-sm text-slate-500">No qualifications recorded.</p>}
                    </div>
                    <div>
                      <h3 className="mb-2 text-xs font-bold uppercase text-slate-500">Languages & Experience</h3>
                      <p className="text-sm text-slate-700">
                        Languages: {d.languages.length ? d.languages.map((l) => (l.proficiencyLevel ? `${l.languageCode} (${l.proficiencyLevel})` : l.languageCode)).join(', ') : 'None listed'}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        Experience entries: {d.experienceCount} · Subject mappings: {d.expertiseCount}
                      </p>
                    </div>
                  </div>
                </Card>

                <Card title="Verification Workflow">
                  {notice && <p role="status" className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>}
                  <Problem error={decision.error} />
                  <div className="space-y-3">
                    <Labelled label="Reviewer notes / rejection reason" className="max-w-xl">
                      <input
                        className={control}
                        value={notes}
                        maxLength={1000}
                        placeholder="Required when rejecting or requesting additional information"
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </Labelled>
                    <div className="flex flex-wrap gap-2">
                      {status !== 'APPROVED' && (
                        <ConfirmButton
                          label="Approve application"
                          question="Approve this tutor profile for platform teaching?"
                          busy={decision.isPending}
                          onConfirm={() => decision.mutate({ action: 'approve', body: { reviewNotes: notes.trim() || undefined } })}
                        />
                      )}
                      {notes.trim() ? (
                        <>
                          <ConfirmButton
                            label="Reject application"
                            question="Reject this tutor application with the provided reason?"
                            busy={decision.isPending}
                            onConfirm={() =>
                              decision.mutate({
                                action: 'reject',
                                body: { reviewNotes: notes.trim(), additionalInformationRequested: notes.trim() },
                              })
                            }
                          />
                          <ConfirmButton
                            label="Request information"
                            question="Request additional verification information from this tutor?"
                            busy={decision.isPending}
                            onConfirm={() =>
                              decision.mutate({
                                action: 'request-information',
                                body: { reviewNotes: notes.trim(), additionalInformationRequested: notes.trim() },
                              })
                            }
                          />
                        </>
                      ) : (
                        <span className="self-center text-xs text-slate-500">Enter a reason above to reject or request info.</span>
                      )}
                      {canReopen && (
                        <ConfirmButton
                          label="Reopen application"
                          question="Move this application back to Under Review?"
                          busy={decision.isPending}
                          onConfirm={() => decision.mutate({ action: 'reopen', body: { reviewNotes: notes.trim() || 'Reopened by admin' } })}
                        />
                      )}
                    </div>
                  </div>
                </Card>

                <Card title="Document Verification">
                  <Problem error={docReview.error} />
                  <Problem error={access.error} />
                  {docAccess && (
                    <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
                      Private signed access verified for <strong>{docAccess.documentName}</strong> ({docAccess.mimeType ?? 'unknown'}, {docAccess.fileSize ?? 0} bytes). Expires at {new Date(docAccess.expiresAt).toLocaleTimeString()}.
                    </div>
                  )}
                  {d.documents.length ? (
                    <div className="space-y-3">
                      {d.documents.map((doc) => {
                        const r = docReason[doc.id] ?? '';
                        return (
                          <div key={doc.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold">{doc.documentName}</div>
                                <div className="text-xs text-slate-500">
                                  {doc.documentType} · {doc.mimeType ?? 'unknown'} · Uploaded {day(doc.uploadedAt)}
                                </div>
                                {doc.rejectionReason && (
                                  <div className="mt-1 text-xs text-red-700">Reason: {doc.rejectionReason}</div>
                                )}
                              </div>
                              <State value={doc.verificationStatus} />
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Button type="button" variant="outline" disabled={access.isPending} onClick={() => access.mutate(doc.id)}>
                                Verify private access
                              </Button>
                              <ConfirmButton
                                label="Approve doc"
                                question={`Approve "${doc.documentName}"?`}
                                busy={docReview.isPending}
                                onConfirm={() => docReview.mutate({ docId: doc.id, decisionValue: 'APPROVED' })}
                              />
                              <input
                                className="min-h-9 rounded-lg border border-slate-300 px-2 text-xs"
                                placeholder="Reason for reject / replacement"
                                value={r}
                                onChange={(e) => setDocReason({ ...docReason, [doc.id]: e.target.value })}
                              />
                              {r.trim() && (
                                <>
                                  <ConfirmButton
                                    label="Reject doc"
                                    question={`Reject "${doc.documentName}"?`}
                                    busy={docReview.isPending}
                                    onConfirm={() => docReview.mutate({ docId: doc.id, decisionValue: 'REJECTED', reason: r.trim() })}
                                  />
                                  <ConfirmButton
                                    label="Request replacement"
                                    question={`Request replacement for "${doc.documentName}"?`}
                                    busy={docReview.isPending}
                                    onConfirm={() => docReview.mutate({ docId: doc.id, decisionValue: 'REPLACEMENT_REQUESTED', reason: r.trim() })}
                                  />
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : <EmptyState title="No verification documents uploaded" />}
                </Card>

                <Card title="Verification Decision History">
                  {d.reviews.length ? (
                    <Table
                      head={['Date', 'Decision', 'Notes', 'Requested Info']}
                      rows={d.reviews.map((rev) => [
                        new Date(rev.reviewedAt).toLocaleString(),
                        <State key="s" value={rev.reviewStatus} />,
                        rev.reviewNotes ?? '—',
                        rev.additionalInformationRequested ?? '—',
                      ])}
                    />
                  ) : <EmptyState title="No verification decisions recorded yet" />}
                </Card>
              </>
    </div>
  );
}
