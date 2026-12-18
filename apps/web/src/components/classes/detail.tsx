'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmButton, Problem } from '@/components/admin-courses/shared';
import { field } from '@/components/tutor/course/shared';
import { useApi } from '@/components/query';
import { Button, buttonClass, Card, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';
import { API_BASE, type Audience, calendarFile, classBasePath, type ClassDetailItem, dateTimeRange, durationOf } from '@/lib/classes';
import { AttendanceRegister } from './attendance-register';
import { ClassStatus, JoinLink, withWho } from './shared';
import { SlotPicker } from './slot-picker';

const EVENT: Record<string, string> = {
  CREATED: 'Scheduled',
  RESCHEDULED: 'Rescheduled',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Marked completed',
  MEETING_LINK_UPDATED: 'Meeting link changed',
  STUDENT_JOINED_GROUP: 'Student joined group',
  STUDENT_LEFT_GROUP: 'Student left group',
};

export function ClassDetail({ audience, id }: { audience: Audience; id: string }) {
  const pathname = usePathname();
  const basePath = classBasePath(audience, pathname);
  const base = API_BASE[audience];
  const item = useApi<ClassDetailItem>(`${base}/${id}`, { refetchOnMount: 'always', refetchInterval: 60_000 });
  const action = useSearchParams().get('do');
  const client = useQueryClient();
  const [open, setOpen] = useState<string | null>(action);
  const [startAt, setStartAt] = useState('');
  const [reason, setReason] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [done, setDone] = useState('');
  const router = useRouter();
  // A seat holder leaves a group class; the class itself stays for everyone else.
  const leave = useMutation({
    mutationFn: () => api(`${base}/group-sessions/${id}/leave`, { method: 'POST' }),
    onSuccess: () => { void client.invalidateQueries(); router.push(basePath); },
  });

  const save = useMutation({
    mutationFn: ({ path, method = 'POST', body }: { path: string; method?: string; body?: unknown; message: string }) =>
      api(`${base}/${id}/${path}`, { method, body: JSON.stringify(body ?? {}) }),
    onMutate: () => setDone(''),
    onSuccess: (_, { message }) => { setDone(message); setOpen(null); setStartAt(''); setReason(''); setLink(null); void client.invalidateQueries(); },
    onError: () => { setStartAt(''); void client.invalidateQueries(); },
  });

  const back = <Link href={basePath} className="inline-block font-semibold text-(--accent) underline">Back to classes</Link>;
  const heading = <h1 className="text-xl font-bold">Class details</h1>;
  if (item.isError) return <div className="space-y-3">{heading}<ErrorState message={item.error.message} onRetry={() => void item.refetch()} />{back}</div>;
  if (!item.data) return <div className="space-y-3">{heading}<LoadingState /></div>;
  const c = item.data;
  const duration = durationOf(c);
  const needsReason = audience === 'admin';

  return (
    <div className="space-y-4">
      {back}
      {heading}
      {done && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">{done}</p>}
      <Card title={c.title} action={<ClassStatus item={c} />}>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">When</dt><dd className="font-semibold">{dateTimeRange(c.startAt, c.endAt)}</dd></div>
          <div><dt className="text-xs text-slate-500">Who</dt><dd className="font-semibold">{withWho(audience, c)}</dd></div>
          <div><dt className="text-xs text-slate-500">Course</dt><dd>{c.courseTitle ?? 'Not linked to a course'}</dd></div>
          <div><dt className="text-xs text-slate-500">Length</dt><dd>{duration} minutes</dd></div>
          <div>
            <dt className="text-xs text-slate-500">Format</dt>
            <dd>
              {c.bookingType === 'GROUP' ? `Group (${c.seatsTaken ?? 0}/${c.maxCapacity ?? 1} seats)` : 'Private One-to-One'}
              {' · '}
              {c.deliveryFormat === 'OFFLINE' ? 'Offline (In-person)' : 'Online'}
            </dd>
          </div>
          {c.deliveryFormat === 'OFFLINE' && c.venueName && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Teaching Venue</dt>
              <dd>
                <p className="font-semibold">{c.venueName}</p>
                {c.venueAddress && <p className="text-slate-700">{c.venueAddress}</p>}
                {c.venueInstructions && <p className="text-xs text-slate-600">{c.venueInstructions}</p>}
              </dd>
            </div>
          )}
          {c.description && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Description</dt><dd className="whitespace-pre-wrap break-words">{c.description}</dd></div>}
          {c.cancellationReason && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Cancellation reason</dt><dd className="break-words">{c.cancellationReason}</dd></div>}
          {c.status === 'SCHEDULED' && c.deliveryFormat !== 'OFFLINE' && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Meeting</dt>
              <dd className="break-all">
                {c.joinBlocked ? 'Joining is not available for this class.' : c.meetingUrl ?? (!c.hasMeetingLink ? 'No meeting link has been added.' : audience === 'student' ? 'The link appears here 15 minutes before the start.' : 'A meeting link has been added.')}
              </dd>
            </div>
          )}
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <JoinLink item={c} />
          {audience === 'admin' && c.status === 'SCHEDULED' && (
            <Link href={`/admin/classes/${c.id}/edit`} className={buttonClass('outline')}>Edit class</Link>
          )}
          {c.status === 'SCHEDULED' && Date.parse(c.endAt) > Date.now() && (
            <a className={buttonClass('outline')} download="class.ics" href={`data:text/calendar;charset=utf-8,${encodeURIComponent(calendarFile(c))}`}>Add to calendar</a>
          )}
          {c.canReschedule && <Button variant="outline" aria-expanded={open === 'reschedule'} onClick={() => setOpen(open === 'reschedule' ? null : 'reschedule')}>Reschedule</Button>}
          {c.canCancel && <Button variant="outline" aria-expanded={open === 'cancel'} onClick={() => setOpen(open === 'cancel' ? null : 'cancel')}>Cancel class</Button>}
          {c.canLeave && <ConfirmButton label="Leave group class" question="Give up your seat? Someone else can take it." keep="Keep my seat" busy={leave.isPending} onConfirm={() => leave.mutate()} />}
          {c.canComplete && <ConfirmButton label="Mark completed" question="Did this class take place?" keep="Not yet" busy={save.isPending} onConfirm={() => save.mutate({ path: 'complete', message: 'Class marked completed.' })} />}
        </div>
        <div className="mt-3"><Problem error={save.error ?? leave.error} /></div>
      </Card>

      {audience === 'tutor' && c.status !== 'CANCELLED' && Date.parse(c.startAt) <= Date.now() && <AttendanceRegister classId={c.id} />}

      {c.canEditLink && (
        <Card title="Meeting link">
          <form className="flex max-w-2xl flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ path: 'meeting-link', method: 'PUT', body: { meetingUrl: (link ?? c.meetingUrl ?? '').trim() }, message: 'Meeting link saved.' }); }}>
            <label className="min-w-0 flex-1 text-sm font-semibold">Link from your meeting tool
              <input className={field} type="url" inputMode="url" maxLength={500} placeholder="https://" value={link ?? c.meetingUrl ?? ''} onChange={(e) => setLink(e.target.value)} />
            </label>
            <Button type="submit" busy={save.isPending} disabled={link === null || link.trim() === (c.meetingUrl ?? '')}>Save link</Button>
          </form>
        </Card>
      )}

      {open === 'reschedule' && c.canReschedule && (
        <Card title="Reschedule">
          <div className="max-w-2xl space-y-3">
            <SlotPicker path={`${base}/${id}/slots?`} durationMinutes={duration} value={startAt} onChange={setStartAt} />
            <label className="block text-sm font-semibold">{needsReason ? 'Reason' : 'Reason (optional)'}
              <input className={field} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <Button busy={save.isPending} disabled={!startAt || (needsReason && !reason.trim())}
              onClick={() => save.mutate({ path: 'reschedule', body: { startAt, durationMinutes: duration, ...(reason.trim() ? { reason: reason.trim() } : {}) }, message: 'Class rescheduled.' })}>
              Confirm new time
            </Button>
          </div>
        </Card>
      )}

      {open === 'cancel' && c.canCancel && (
        <Card title="Cancel this class">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm">The record is kept, both people are told, and the time becomes free again.</p>
            <label className="block text-sm font-semibold">Reason for cancelling
              <textarea className={field} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {reason.trim()
              ? <ConfirmButton label="Cancel this class" question="This cannot be undone." keep="Keep class" busy={save.isPending} onConfirm={() => save.mutate({ path: 'cancel', body: { reason: reason.trim() }, message: 'Class cancelled.' })} />
              : <Button variant="outline" disabled>Cancel this class</Button>}
          </div>
        </Card>
      )}

      <Card title="Scheduling history">
        <ol className="space-y-2 text-sm">
          {c.history.map((h, i) => (
            <li key={i} className="rounded-lg border border-slate-200 p-2">
              <strong>{EVENT[h.type] ?? h.type}</strong> by {h.by} on {new Date(h.at).toLocaleString()}
              {h.type === 'RESCHEDULED' && h.previousStartAt && h.newStartAt && (
                <span className="block text-xs text-slate-600">From {new Date(h.previousStartAt).toLocaleString()} to {new Date(h.newStartAt).toLocaleString()}</span>
              )}
              {h.reason && <span className="block text-xs text-slate-600">Reason: {h.reason}</span>}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
