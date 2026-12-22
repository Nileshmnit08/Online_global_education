'use client';

import { useMutation, useQueryClient, type Query as CachedQuery } from '@tanstack/react-query';
import { Clock, Download, ShieldAlert, UserCheck, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { control, ConfirmButton, Labelled, Problem } from '@/components/admin-courses/shared';
import { figure, Query, useApi } from '@/components/query';
import { QueueBody, useDebounced } from './queue-parts';
import { Button, Card, cx, EmptyState, StatCard, Table } from '@/components/ui';
import {
  assignableRoles, deliveryMessage, fullName, GROUPS, mayManage, PAGE_SIZE, roleLabel,
  type Account, type AccountEvent, type AccountRow, type AccountSummary, type Delivery,
} from '@/lib/accounts';
import { friendlyError } from '@/lib/adminQueues';
import { api, apiFile } from '@/lib/api';
import { words } from '@/lib/discovery';
import { ACCOUNT_STATUSES, day } from '@/lib/oversight';
import { useSession } from '@/lib/session';

const send = <T,>(method: string, path: string, body?: unknown) =>
  api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/** Only the account lists and summary refresh after a change here, not every query on the page. */
const isUsersQuery = (q: CachedQuery) => typeof q.queryKey[1] === 'string' && q.queryKey[1].startsWith('/admin/users');

const Notice = ({ notice }: { notice: { ok: boolean; text: string } | null }) =>
  notice ? (
    <p role="status" className={cx('rounded-lg px-3 py-2 text-sm', notice.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>{notice.text}</p>
  ) : null;

export function Accounts() {
  const { user } = useSession();
  const [group, setGroup] = useState('');
  const [text, setText] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [bulkReason, setBulkReason] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const client = useQueryClient();

  const search = useDebounced(text.trim());
  useEffect(() => { setPage(1); }, [search]);

  // One row more than a page, so we know whether there is a next page.
  const params = new URLSearchParams({ limit: String(pageSize + 1), offset: String((page - 1) * pageSize) });
  if (group) params.set('group', group);
  if (search) params.set('query', search);
  if (role) params.set('role', role);
  if (status) params.set('status', status);
  const summary = useApi<AccountSummary>('/admin/users/summary');
  const list = useApi<AccountRow[]>(`/admin/users?${params}`, { keepPrevious: true });
  const actorRoles = user?.roles ?? [];

  const bulk = useMutation({
    mutationFn: (body: { userIds: string[]; status: 'ACTIVE' | 'SUSPENDED'; reason?: string }) =>
      send<{ updatedCount: number; status: string }>('POST', '/admin/users/bulk-status', body),
    onSuccess: (res) => {
      setSelected([]);
      setBulkReason('');
      setNotice({ ok: true, text: `Updated ${res.updatedCount} account(s) to ${words(res.status)}.` });
      void client.invalidateQueries({ predicate: isUsersQuery });
    },
    onError: (err: unknown) => {
      setNotice({ ok: false, text: friendlyError(err) });
    },
  });

  if (viewing) return <AccountDetail id={viewing} onBack={() => setViewing(null)} />;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const exportParams = new URLSearchParams();
      if (group) exportParams.set('group', group);
      if (search) exportParams.set('query', search);
      if (role) exportParams.set('role', role);
      if (status) exportParams.set('status', status);
      const blob = await apiFile(`/admin/users/export?${exportParams}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'users-export.csv';
      a.click();
      // The browser starts the download after this click returns; releasing the file at once can cancel it.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setNotice({ ok: false, text: friendlyError(err) });
    } finally {
      setExporting(false);
    }
  };

  const toggleRow = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const reset = (apply: () => void) => { apply(); setPage(1); setSelected([]); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">User and credential management</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" busy={exporting} onClick={() => void exportCsv()}>
            <Download className="size-4" aria-hidden /> Export CSV
          </Button>
          {!creating && <Button variant="accent" onClick={() => { setCreating(true); setNotice(null); }}>Create user</Button>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label="Total Users" value={figure(summary, (s) => s.totalUsers)} />
        <StatCard icon={UserCheck} label="Active Users" value={figure(summary, (s) => s.activeUsers)} />
        <StatCard icon={Clock} label="Pending Users" value={figure(summary, (s) => s.pendingUsers)} />
        <StatCard icon={ShieldAlert} label="Suspended Users" value={figure(summary, (s) => s.suspendedUsers)} />
      </div>
      <Notice notice={notice} />
      {creating && <CreateAccount roles={assignableRoles(actorRoles)} onClose={() => setCreating(false)} onCreated={(n) => { setCreating(false); setNotice(n); }} />}
      <div role="group" aria-label="Account groups" className="flex flex-wrap gap-2">
        {GROUPS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={group === id} onClick={() => reset(() => setGroup(id))} className={cx('min-h-11 rounded-lg px-3 text-sm font-semibold', group === id ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white')}>
            {label}
          </button>
        ))}
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm">
          <span className="font-semibold">{selected.length} selected</span>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              label="Activate selected"
              question={`Activate ${selected.length} selected account(s)?`}
              busy={bulk.isPending}
              onConfirm={() => bulk.mutate({ userIds: selected, status: 'ACTIVE' })}
            />
            <Labelled label="Reason for suspending" className="w-64">
              <input className={control} value={bulkReason} maxLength={500} onChange={(e) => setBulkReason(e.target.value)} />
            </Labelled>
            {bulkReason.trim() ? (
              <ConfirmButton
                label="Suspend selected"
                question={`Suspend ${selected.length} selected account(s) and revoke their active sessions?`}
                busy={bulk.isPending}
                onConfirm={() => bulk.mutate({ userIds: selected, status: 'SUSPENDED', reason: bulkReason.trim() })}
              />
            ) : <span className="self-end pb-3 text-xs text-slate-600">Give a reason to suspend.</span>}
            <Button variant="outline" onClick={() => setSelected([])}>Clear</Button>
          </div>
        </div>
      )}
      <Card>
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <Labelled label="Search by name, email or phone">
            <input type="search" className={control} value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
          </Labelled>
          <Labelled label="Role">
            <select className={control} value={role} onChange={(e) => reset(() => setRole(e.target.value))}>
              <option value="">Any role</option>
              {['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN', 'TUTOR', 'STUDENT', 'PARENT'].map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </select>
          </Labelled>
          <Labelled label="Account status">
            <select className={control} value={status} onChange={(e) => reset(() => setStatus(e.target.value))}>
              <option value="">Any status</option>
              {ACCOUNT_STATUSES.map((s) => <option key={s} value={s}>{words(s)}</option>)}
            </select>
          </Labelled>
        </div>
        <QueueBody query={list}>
          {(rows) => (
            <>
              {rows.length ? (
                <Table
                  head={['', 'Name', 'Email', 'Role', 'Status', 'Registered', 'Last sign-in', 'Actions']}
                  rows={rows.slice(0, pageSize).map((a) => [
                    <input
                      key="sel"
                      type="checkbox"
                      aria-label={`Select ${fullName(a)}`}
                      checked={selected.includes(a.id)}
                      onChange={() => toggleRow(a.id)}
                      className="size-4 rounded border-slate-300"
                    />,
                    fullName(a),
                    <span key="e" className="break-all">{a.email ?? '—'}</span>,
                    a.roles.map(roleLabel).join(', ') || 'No role',
                    words(a.accountStatus),
                    day(a.createdAt),
                    a.lastLoginAt ? day(a.lastLoginAt) : 'Never',
                    <button key="v" type="button" className="min-h-11 font-semibold text-(--accent) underline" onClick={() => setViewing(a.id)}>
                      View<span className="sr-only"> {fullName(a)}</span>
                    </button>,
                  ])}
                />
              ) : <EmptyState title="No accounts match">Try another search or clear the filters.</EmptyState>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Button variant="outline" disabled={page === 1 || list.isFetching} onClick={() => { setPage(page - 1); setSelected([]); }}>Previous</Button>
                  <span className="text-sm" aria-live="polite">Page {page}</span>
                  <Button variant="outline" disabled={rows.length <= pageSize || list.isFetching} onClick={() => { setPage(page + 1); setSelected([]); }}>Next</Button>
                </div>
                <Labelled label="Rows per page" className="w-28">
                  <select className={control} value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); setSelected([]); }}>
                    {[25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Labelled>
              </div>
            </>
          )}
        </QueueBody>
      </Card>
    </div>
  );
}

function CreateAccount({ roles, onClose, onCreated }: {
  roles: string[]; onClose: () => void; onCreated: (notice: { ok: boolean; text: string }) => void;
}) {
  const client = useQueryClient();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', role: 'STUDENT', mobileNumber: '' });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const create = useMutation({
    mutationFn: () => send<{ delivery: Delivery }>('POST', '/admin/users', {
      firstName: form.firstName.trim(), email: form.email.trim(), role: form.role,
      lastName: form.lastName.trim() || undefined, mobileNumber: form.mobileNumber.trim() || undefined,
    }),
    onSuccess: ({ delivery }) => {
      void client.invalidateQueries({ predicate: isUsersQuery });
      const mail = deliveryMessage(delivery, 'invitation');
      onCreated({ ok: mail.ok, text: `Account created and waiting for the person to set a password. ${mail.text}` });
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  return (
    <Card title="Create user">
      <form aria-label="Create user" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Labelled label="First name"><input className={control} required maxLength={100} value={form.firstName} onChange={set('firstName')} /></Labelled>
        <Labelled label="Last name"><input className={control} maxLength={100} value={form.lastName} onChange={set('lastName')} /></Labelled>
        <Labelled label="Email address"><input type="email" className={control} required maxLength={255} value={form.email} onChange={set('email')} /></Labelled>
        <Labelled label="Phone (optional)"><input type="tel" className={control} value={form.mobileNumber} onChange={set('mobileNumber')} /></Labelled>
        <Labelled label="Role of the new account">
          <select className={control} value={form.role} onChange={set('role')}>
            {roles.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
          </select>
        </Labelled>
        <p className="self-end text-xs text-slate-600">You do not choose a password. The person sets their own from a single-use link, and the account becomes active then.</p>
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" variant="accent" busy={create.isPending}>Create and invite</Button>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        </div>
        <div className="sm:col-span-2"><Problem error={create.error} /></div>
      </form>
    </Card>
  );
}

function AccountDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const account = useApi<Account>(`/admin/users/${id}`, { refetchOnMount: 'always' });
  return (
    <div className="space-y-4">
      <button type="button" className="min-h-11 text-sm font-semibold text-(--accent) underline" onClick={onBack}>Back to all users</button>
      <Query query={account}>{(a) => <AccountCards account={a} />}</Query>
    </div>
  );
}

function AccountCards({ account: a }: { account: Account }) {
  const { user } = useSession();
  const client = useQueryClient();
  const actorRoles = user?.roles ?? [];
  const self = user?.id === a.id;
  const allowed = mayManage(actorRoles, a.roles);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState({ firstName: a.firstName ?? '', lastName: a.lastName ?? '', mobileNumber: a.mobileNumber ?? '', email: a.email ?? '' });
  const [role, setRole] = useState(a.roles[0] ?? 'STUDENT');
  const [reason, setReason] = useState('');
  const history = useApi<AccountEvent[]>(`/admin/users/${a.id}/audit-logs`, { refetchOnMount: 'always' });

  const act = useMutation({
    mutationFn: (run: () => Promise<{ ok: boolean; text: string }>) => run(),
    onMutate: () => setNotice(null),
    onSuccess: (result) => { setNotice(result); setReason(''); void client.invalidateQueries({ predicate: isUsersQuery }); },
  });
  const done = (text: string) => ({ ok: true, text });
  const path = `/admin/users/${a.id}`;
  const setStatus = (status: string, text: string) =>
    act.mutate(async () => { await send('PATCH', `${path}/status`, { status, reason: reason.trim() || undefined }); return done(text); });

  const saveProfile = (e: FormEvent) => {
    e.preventDefault();
    act.mutate(async () => {
      await send('PATCH', path, {
        ...(name.firstName.trim() ? { firstName: name.firstName.trim() } : {}),
        lastName: name.lastName.trim(),
        ...(name.mobileNumber.trim() !== (a.mobileNumber ?? '') ? { mobileNumber: name.mobileNumber.trim() || undefined } : {}),
        ...(a.invitationPending && name.email.trim() !== a.email ? { email: name.email.trim() } : {}),
      });
      return done('Profile saved.');
    });
  };

  return (
    <>
      <Card title={fullName(a)}>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          {[
            ['Email', a.email ?? '—'],
            ['Role', a.roles.map(roleLabel).join(', ') || 'No role'],
            ['Status', words(a.accountStatus)],
            ['Email verification', a.emailVerifiedAt ? `Verified (${day(a.emailVerifiedAt)})` : 'Unverified'],
            ['Mobile verification', a.mobileVerifiedAt ? `Verified (${day(a.mobileVerifiedAt)})` : 'Unverified'],
            ['Registered', day(a.createdAt)],
            ['Last sign-in', a.lastLoginAt ? day(a.lastLoginAt) : 'Never'],
            ['Signed-in devices', a.activeSessions],
            ...(a.relatedSummary && a.roles.includes('STUDENT') ? [['Active enrolments', a.relatedSummary.activeEnrolments]] : []),
            ...(a.relatedSummary?.tutorVerificationStatus ? [['Tutor verification', words(a.relatedSummary.tutorVerificationStatus)]] : []),
            ...(a.relatedSummary && a.roles.includes('PARENT') ? [['Linked students', a.relatedSummary.linkedStudents]] : []),
          ].map(([label, value]) => (
            <div key={String(label)}><dt className="text-xs uppercase text-slate-500">{label}</dt><dd className="break-all font-semibold">{value}</dd></div>
          ))}
        </dl>
        {a.invitationPending && <p className="mt-3 text-sm text-slate-600">No password has been set yet.</p>}
      </Card>
      <Notice notice={notice} />
      <Problem error={act.error} />
      {!allowed ? (
        <p className="text-sm text-slate-600">Only a super administrator can manage this account.</p>
      ) : (
        <>
          <Card title="Edit profile">
            <form aria-label="Edit profile" onSubmit={saveProfile} className="grid gap-3 sm:grid-cols-2">
              <Labelled label="First name"><input className={control} maxLength={100} value={name.firstName} onChange={(e) => setName({ ...name, firstName: e.target.value })} /></Labelled>
              <Labelled label="Last name"><input className={control} maxLength={100} value={name.lastName} onChange={(e) => setName({ ...name, lastName: e.target.value })} /></Labelled>
              <Labelled label="Phone"><input type="tel" className={control} value={name.mobileNumber} onChange={(e) => setName({ ...name, mobileNumber: e.target.value })} /></Labelled>
              {a.invitationPending && (
                <Labelled label="Email (can change until the invitation is accepted)"><input type="email" className={control} value={name.email} onChange={(e) => setName({ ...name, email: e.target.value })} /></Labelled>
              )}
              <div className="sm:col-span-2"><Button type="submit" variant="outline" busy={act.isPending}>Save profile</Button></div>
            </form>
          </Card>

          <Card title="Password and sign-in">
            <p className="mb-3 text-sm text-slate-600">Passwords cannot be viewed or set here. Links go to the account’s own email address.</p>
            <div className="flex flex-wrap gap-2">
              {a.invitationPending && a.accountStatus === 'PENDING' && (
                <ConfirmButton label="Resend invitation" question="Send a new link? The old one stops working." busy={act.isPending}
                  onConfirm={() => act.mutate(async () => deliveryMessage((await send<{ delivery: Delivery }>('POST', `${path}/invite`)).delivery, 'invitation'))} />
              )}
              {!a.invitationPending && a.accountStatus === 'ACTIVE' && (
                <ConfirmButton label="Reset password" question="Email this person a password reset link?" busy={act.isPending}
                  onConfirm={() => act.mutate(async () => deliveryMessage((await send<{ delivery: Delivery }>('POST', `${path}/reset-password`)).delivery, 'password reset'))} />
              )}
              <ConfirmButton label="Sign out everywhere" question="End every session on this account?" busy={act.isPending}
                onConfirm={() => act.mutate(async () => { await send('POST', `${path}/revoke-sessions`); return done('Signed out everywhere.'); })} />
            </div>
          </Card>

          {!self && (
            <Card title="Role and access">
              <div className="mb-4 flex flex-wrap items-end gap-2">
                <Labelled label="Change role to" className="w-56">
                  <select className={control} value={role} onChange={(e) => setRole(e.target.value)}>
                    {assignableRoles(actorRoles).map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                  </select>
                </Labelled>
                <ConfirmButton label="Change role" question={`Make this account ${roleLabel(role)}?`} busy={act.isPending}
                  onConfirm={() => act.mutate(async () => { await send('PUT', `${path}/role`, { role }); return done('Role changed.'); })} />
              </div>
              {a.accountStatus === 'ACTIVE' || a.accountStatus === 'PENDING' ? (
                <div className="space-y-2">
                  <Labelled label="Reason for deactivating" className="max-w-md">
                    <input className={control} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
                  </Labelled>
                  {reason.trim()
                    ? <ConfirmButton label="Deactivate account" question="They are signed out and cannot sign in. Their records are kept." busy={act.isPending}
                        onConfirm={() => setStatus('SUSPENDED', 'Account deactivated.')} />
                    : <p className="text-xs text-slate-500">Give a reason to deactivate this account.</p>}
                </div>
              ) : (
                <ConfirmButton label="Activate account" question="Let this person use the account again?" busy={act.isPending}
                  onConfirm={() => setStatus(a.invitationPending ? 'PENDING' : 'ACTIVE', a.invitationPending ? 'Restored. Resend the invitation so they can set a password.' : 'Account activated.')} />
              )}
            </Card>
          )}
        </>
      )}
      <Card title="Account history">
        <Query query={history}>
          {(rows) => rows.length
            ? <Table head={['When', 'What', 'By']} rows={rows.map((e) => [new Date(e.createdAt).toLocaleString(), words(e.action), e.actorEmail ?? 'System'])} />
            : <EmptyState title="No administrative changes recorded" />}
        </Query>
      </Card>
    </>
  );
}
