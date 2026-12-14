'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { CertificateStatus, Facts } from '@/components/certificates/parts';
import { Query, useApi } from '@/components/query';
import { Button, Card, EmptyState, Field } from '@/components/ui';
import { api } from '@/lib/api';
import { certificateDate, type Certificate, type CertificateDetail, type CertificateRule, verifyPath } from '@/lib/certificates';

function Details({ id }: { id: string }) {
  return (
    <Query query={useApi<CertificateDetail>(`/admin/certificates/${id}`, { refetchOnMount: 'always' })}>
      {(detail) => (
        <div className="space-y-3 rounded-lg border border-slate-200 p-3">
          <Facts rows={[
            ['Awarded to', detail.recipientName],
            ['Course', detail.courseTitle],
            ['Completed', certificateDate(detail.completedAt)],
            ['Issued', certificateDate(detail.issuedAt)],
            ['Issued by', detail.issuerName],
            ['Verification', <Link key="v" href={verifyPath(detail.certificateNumber)} className="inline-flex min-h-11 items-center text-(--accent) underline">Public page</Link>],
          ]} />
          <ul className="space-y-1 text-xs text-slate-600" aria-label="History">
            {detail.events.map((e) => (
              <li key={e.eventType} className="break-words">
                {e.eventType === 'ISSUED' ? 'Issued to the student' : `Revoked by ${e.actorName ?? 'an administrator'}`} on{' '}
                {new Date(e.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                {e.reason ? `: ${e.reason}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Query>
  );
}

function Row({ certificate: c }: { certificate: Certificate }) {
  const client = useQueryClient();
  const [open, setOpen] = useState<'details' | 'revoke' | null>(null);
  const [reason, setReason] = useState('');
  const revoke = useMutation({
    mutationFn: () => api(`/admin/certificates/${c.id}/revoke`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => setOpen(null),
    onSettled: () => client.invalidateQueries(),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    revoke.mutate();
  };
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-words font-bold">{c.recipientName}</span>
        <CertificateStatus status={c.status} />
      </div>
      <p className="break-words text-sm text-slate-600">{c.courseTitle} · issued {certificateDate(c.issuedAt)}</p>
      <p className="break-all font-mono text-xs text-slate-500">{c.certificateNumber}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" aria-expanded={open === 'details'} aria-label={`Details of ${c.certificateNumber}`} onClick={() => setOpen(open === 'details' ? null : 'details')}>Details</Button>
        {c.status === 'ISSUED' && (
          <Button variant="outline" aria-expanded={open === 'revoke'} aria-label={`Revoke ${c.certificateNumber}`} onClick={() => setOpen(open === 'revoke' ? null : 'revoke')}>Revoke</Button>
        )}
      </div>
      {open === 'details' && <Details id={c.id} />}
      {open === 'revoke' && (
        <form onSubmit={submit} className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
          <Field label="Reason for revoking" name={`reason-${c.id}`} value={reason} minLength={5} maxLength={500} required onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-slate-600">The holder sees this reason. Revoking cannot be undone, and no new certificate can be issued to them for this course.</p>
          <Button type="submit" busy={revoke.isPending} disabled={reason.trim().length < 5}>Confirm revocation</Button>
          {revoke.isError && <p role="alert" className="text-xs text-red-600">{revoke.error.message}</p>}
        </form>
      )}
    </li>
  );
}

function Issued() {
  const [text, setText] = useState('');
  const [filter, setFilter] = useState({ search: '', status: '', courseId: '' });
  const courses = useApi<CertificateRule[]>('/admin/certificates/rules');
  const params = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const query = useApi<Certificate[]>(`/admin/certificates${params ? `?${params}` : ''}`, { refetchOnMount: 'always' });
  const search = (event: FormEvent) => {
    event.preventDefault();
    setFilter((f) => ({ ...f, search: text.trim() }));
  };
  return (
    <Card title="Issued certificates">
      <form onSubmit={search} className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Search by number, name, email or course" name="search" type="search" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <label className="min-w-0 text-sm font-semibold sm:max-w-52">
          <span className="mb-1 block">Course</span>
          <select aria-label="Course" value={filter.courseId} onChange={(e) => setFilter((f) => ({ ...f, courseId: e.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal">
            <option value="">All courses</option>
            {courses.data?.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">
          <span className="mb-1 block">Status</span>
          <select aria-label="Status" value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal">
            <option value="">All</option>
            <option value="ISSUED">Valid</option>
            <option value="REVOKED">Revoked</option>
          </select>
        </label>
        <Button type="submit">Search</Button>
      </form>
      <Query query={query}>
        {(list) =>
          list.length ? (
            <ul className="divide-y divide-slate-100">{list.map((c) => <Row key={c.id} certificate={c} />)}</ul>
          ) : (
            <EmptyState title="No certificates found" />
          )
        }
      </Query>
    </Card>
  );
}

function RuleForm({ rule }: { rule: CertificateRule }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState({
    isEnabled: rule.isEnabled,
    requiredExaminationIds: rule.requiredExaminationIds,
    requiredAssignmentIds: rule.requiredAssignmentIds,
  });
  const save = useMutation({
    mutationFn: () => api(`/admin/certificates/rules/${rule.courseId}`, { method: 'PUT', body: JSON.stringify(draft) }),
    onSuccess: () => client.invalidateQueries(),
  });
  const change = (next: Partial<typeof draft>) => {
    save.reset();
    setDraft((d) => ({ ...d, ...next }));
  };
  const picker = (legend: string, key: 'requiredExaminationIds' | 'requiredAssignmentIds', items: { id: string; title: string }[]) => (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      {items.length ? (
        items.map((item) => (
          <label key={item.id} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={draft[key].includes(item.id)}
              onChange={(e) => change({ [key]: e.target.checked ? [...draft[key], item.id] : draft[key].filter((id) => id !== item.id) })} />
            <span className="min-w-0 break-words">{item.title}</span>
          </label>
        ))
      ) : (
        <p className="text-xs text-slate-500">None available on this course.</p>
      )}
    </fieldset>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="space-y-3 pt-2"
      aria-label={`Certificate rule for ${rule.title}`}
    >
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" className="size-4" checked={draft.isEnabled} onChange={(e) => change({ isEnabled: e.target.checked })} />
        Award a certificate for this course
      </label>
      {picker('Examinations the student must pass (at least one)', 'requiredExaminationIds', rule.examinations)}
      {picker('Assignments the student must pass', 'requiredAssignmentIds', rule.assignments)}
      <p className="text-xs text-slate-500">All required lessons must also be complete.</p>
      <Button type="submit" busy={save.isPending} disabled={draft.isEnabled && !draft.requiredExaminationIds.length}>Save rule</Button>
      {save.isSuccess && <p role="status" className="text-xs text-green-700">Saved.</p>}
      {save.isError && <p role="alert" className="text-xs text-red-600">{save.error.message}</p>}
    </form>
  );
}

function Rules() {
  return (
    <Card title="Which courses award a certificate">
      <Query query={useApi<CertificateRule[]>('/admin/certificates/rules', { refetchOnMount: 'always' })}>
        {(rules) =>
          rules.length ? (
            <div className="divide-y divide-slate-100">
              {rules.map((rule) => (
                <details key={rule.courseId} className="py-1">
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 text-sm font-semibold">
                    <span className="min-w-0 break-words">{rule.title}</span>
                    <span className="text-xs font-normal text-slate-500">{rule.isEnabled ? 'Awards a certificate' : 'No certificate'}</span>
                  </summary>
                  <RuleForm rule={rule} />
                </details>
              ))}
            </div>
          ) : (
            <EmptyState title="No courses yet" />
          )
        }
      </Query>
    </Card>
  );
}

export default function AdminCertificatesPage() {
  return (
    <>
      <Issued />
      <Rules />
    </>
  );
}
