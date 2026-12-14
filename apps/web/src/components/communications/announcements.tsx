'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { control, ConfirmButton, Labelled, Problem } from '@/components/admin-courses/shared';
import { Query, useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { Button, Card, cx, EmptyState, StatCard, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { announcementState, AUDIENCE_LABEL, type Announcement } from '@/lib/communications';
import { useSession } from '@/lib/session';
import { formatWhen } from '@/lib/student';
import { CalendarClock, FilePen, Inbox, Megaphone } from 'lucide-react';

const PATH = '/admin/announcements';
export interface CourseChoice { id: string; title: string }

const post = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });

function useRefresh() {
  const client = useQueryClient();
  const { user } = useSession();
  return () => client.invalidateQueries({ queryKey: [user?.id, PATH] });
}

/** Write, preview, then publish or schedule. The number of recipients is read from the server before confirming. */
function Composer({ audiences, courses }: { audiences: string[]; courses: CourseChoice[] }) {
  const refresh = useRefresh();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetType, setTarget] = useState(audiences[0]);
  const [courseId, setCourse] = useState('');
  const [later, setLater] = useState(false);
  const [publishAt, setPublishAt] = useState('');
  const [expiresAt, setExpires] = useState('');
  const [preview, setPreview] = useState<{ recipients: number | null } | null>(null);
  const [done, setDone] = useState('');

  const iso = (v: string) => (v ? new Date(v).toISOString() : undefined);
  const needsCourse = targetType === 'COURSE';
  const problem = !title.trim() ? 'Enter a title.' : !message.trim() ? 'Enter a message.' : needsCourse && !courseId ? 'Choose a course.'
    : later && !publishAt ? 'Choose when to publish.' : later && new Date(publishAt) <= new Date() ? 'The publishing time must be in the future.'
      : expiresAt && new Date(expiresAt) <= (later && publishAt ? new Date(publishAt) : new Date()) ? 'The expiry must be after the publishing time.' : '';
  const body = () => ({ title: title.trim(), message: message.trim(), targetType, courseId: needsCourse ? courseId : undefined, expiresAt: iso(expiresAt) });
  const reset = () => { setTitle(''); setMessage(''); setCourse(''); setLater(false); setPublishAt(''); setExpires(''); setPreview(null); };
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPreview(null); setDone(''); };

  const look = useMutation({
    mutationFn: () => api<{ recipients: number | null }>(`${PATH}/audience?targetType=${targetType}${needsCourse ? `&courseId=${courseId}` : ''}`),
    onSuccess: setPreview,
  });
  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const draft = await post<{ id: string }>(PATH, body());
      if (publish) await post(`${PATH}/${draft.id}/publish`, later ? { publishAt: iso(publishAt) } : {});
      return publish;
    },
    onSuccess: async (publish) => { setDone(publish ? (later ? 'Announcement scheduled.' : 'Announcement published.') : 'Draft saved.'); reset(); await refresh(); },
    onError: () => void refresh(),
  });
  const audienceText = `${AUDIENCE_LABEL[targetType]}${needsCourse ? `: ${courses.find((c) => c.id === courseId)?.title ?? ''}` : ''}`;

  return (
    <Card title="Create announcement">
      <form className="space-y-3" aria-label="Create announcement" onSubmit={(e) => { e.preventDefault(); if (!problem) look.mutate(); }}>
        <Labelled label="Announcement title"><input className={control} maxLength={200} value={title} onChange={(e) => edit(setTitle)(e.target.value)} /></Labelled>
        <Labelled label="Message"><textarea className={cx(control, 'min-h-32')} maxLength={5000} value={message} onChange={(e) => edit(setMessage)(e.target.value)} /></Labelled>
        <div className="grid gap-3 sm:grid-cols-2">
          <Labelled label="Audience">
            <select className={control} value={targetType} onChange={(e) => edit(setTarget)(e.target.value)}>
              {audiences.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </select>
          </Labelled>
          {needsCourse && (
            <Labelled label="Course">
              <select className={control} value={courseId} onChange={(e) => edit(setCourse)(e.target.value)}>
                <option value="">Choose a course</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </Labelled>
          )}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={later} onChange={(e) => edit(setLater)(e.target.checked)} />Schedule for later</label>
        <div className="grid gap-3 sm:grid-cols-2">
          {later && <Labelled label="Publish on (your local time)"><input type="datetime-local" className={control} value={publishAt} onChange={(e) => edit(setPublishAt)(e.target.value)} /></Labelled>}
          <Labelled label="Expires on (optional)"><input type="datetime-local" className={control} value={expiresAt} onChange={(e) => edit(setExpires)(e.target.value)} /></Labelled>
        </div>
        <Button type="submit" variant="outline" disabled={!!problem} busy={look.isPending}>Preview</Button>
        {problem && (title || message) && <p className="text-xs text-slate-600">{problem}</p>}
        <Problem error={look.error} />
      </form>

      {preview && !problem && (
        <section aria-label="Preview" className="mt-4 space-y-3 rounded-xl border border-(--accent) p-4">
          <h3 className="text-base font-bold">{title.trim()}</h3>
          <p className="whitespace-pre-wrap break-words text-sm">{message.trim()}</p>
          <p className="text-xs text-slate-600">
            To {audienceText}{preview.recipients !== null ? ` (${preview.recipients} ${preview.recipients === 1 ? 'account' : 'accounts'} today)` : ''} · {later ? `publishes ${formatWhen(iso(publishAt)!)}` : 'publishes now'}
          </p>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              label={later ? 'Schedule announcement' : 'Publish announcement'} variant="accent"
              question={`Send this to ${audienceText}${preview.recipients !== null ? `, ${preview.recipients} ${preview.recipients === 1 ? 'account' : 'accounts'}` : ''}?`}
              busy={save.isPending} onConfirm={() => save.mutate(true)}
            />
            <Button variant="outline" busy={save.isPending} onClick={() => save.mutate(false)}>Save draft</Button>
          </div>
        </section>
      )}
      <Problem error={save.error} />
      {done && <p role="status" className="mt-2 text-sm font-semibold text-green-700">{done}</p>}
    </Card>
  );
}

function History({ list, courses }: { list: Announcement[]; courses: CourseChoice[] }) {
  const refresh = useRefresh();
  const act = useMutation({ mutationFn: ({ id, action }: { id: string; action: 'publish' | 'cancel' }) => post(`${PATH}/${id}/${action}`), onSuccess: refresh });
  if (!list.length) return <Card title="Announcement history"><EmptyState title="No announcements yet" /></Card>;
  return (
    <Card title="Announcement history">
      <Table
        head={['Announcement', 'Audience', 'Status', 'Publishes', 'Delivered / read', 'Actions']}
        rows={list.map((a) => {
          const state = announcementState(a);
          return [
            <span key="t" className="font-semibold">{a.title}</span>,
            a.courseId ? courses.find((c) => c.id === a.courseId)?.title ?? AUDIENCE_LABEL[a.targetType] : AUDIENCE_LABEL[a.targetType] ?? a.targetType,
            <Badge key="s" label={state} tone={state === 'Published' ? 'good' : state === 'Scheduled' || state === 'Draft' ? 'info' : 'neutral'} />,
            a.publishAt ? formatWhen(a.publishAt) : '—',
            `${a.delivered} / ${a.read}`,
            <span key="a" className="flex flex-wrap gap-2">
              {state === 'Draft' && <ConfirmButton label="Publish" question={`Publish "${a.title}" now?`} busy={act.isPending} onConfirm={() => act.mutate({ id: a.id, action: 'publish' })} />}
              {(state === 'Draft' || state === 'Scheduled' || state === 'Published') && <ConfirmButton label="Cancel announcement" question={`Cancel "${a.title}"? It is removed from inboxes.`} variant="outline" busy={act.isPending} onConfirm={() => act.mutate({ id: a.id, action: 'cancel' })} />}
            </span>,
          ];
        })}
      />
      <p className="mt-2 text-xs text-slate-500">An announcement is delivered to a person’s inbox the next time they open the platform. Nothing is sent by email or push.</p>
      <Problem error={act.error} />
    </Card>
  );
}

export function Announcements({ audiences, courses, stats = false }: { audiences: string[]; courses: CourseChoice[]; stats?: boolean }) {
  const list = useApi<{ announcements: Announcement[] }>(PATH, { refetchOnMount: 'always' });
  return (
    <div className="space-y-4">
      <Query query={list}>
        {({ announcements }) => {
          const count = (state: string) => announcements.filter((a) => announcementState(a) === state).length;
          return (
            <>
              {stats && (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard icon={Megaphone} label="Active Announcements" value={count('Published')} />
                  <StatCard icon={CalendarClock} label="Scheduled" value={count('Scheduled')} />
                  <StatCard icon={FilePen} label="Drafts" value={count('Draft')} />
                  <StatCard icon={Inbox} label="Inbox Deliveries" value={announcements.reduce((sum, a) => sum + a.delivered, 0)} note="Announcements that have reached an inbox" />
                </div>
              )}
              <Composer audiences={audiences} courses={courses} />
              <History list={announcements} courses={courses} />
            </>
          );
        }}
      </Query>
    </div>
  );
}
