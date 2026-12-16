'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { control, Labelled, Problem } from '@/components/admin-courses/shared';
import { Query, useApi } from '@/components/query';
import { Button, Card, cx, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import type { Contact, Conversation, ConversationList, Thread } from '@/lib/communications';
import { words } from '@/lib/discovery';
import { useSession } from '@/lib/session';
import { useDebounced } from '@/lib/useDebounced';
import { formatWhen } from '@/lib/student';

export type InboxView = 'all' | 'course' | 'queries';
/** There is no live connection: an open screen asks again at this interval. */
export const REFRESH_MS = 20_000;

const sendPath = (portal: 'student' | 'tutor', enquiryId: string) =>
  portal === 'tutor' ? `/tutors/me/enquiries/${enquiryId}/messages` : `/students/me/tutor-enquiries/${enquiryId}/messages`;

function ThreadView({ portal, conversation, onBack }: { portal: 'student' | 'tutor'; conversation: Conversation; onBack: () => void }) {
  const { user } = useSession();
  const client = useQueryClient();
  const path = `/communications/conversations/${conversation.enquiryId}/messages`;
  const thread = useApi<Thread>(path, { refetchInterval: REFRESH_MS, refetchOnMount: 'always' });
  const [older, setOlder] = useState<Thread['messages']>([]);
  const [moreBefore, setMoreBefore] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  // Opening a conversation marks it read, so the list's counts are out of date.
  const loaded = !!thread.data;
  useEffect(() => {
    if (loaded) void client.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith('/communications/conversations?') });
  }, [loaded, client]);
  const send = useMutation({
    mutationFn: () => api(sendPath(portal, conversation.enquiryId), { method: 'POST', body: JSON.stringify({ messageText: text.trim() }) }),
    onSuccess: async () => {
      setText('');
      await client.invalidateQueries({ queryKey: [user?.id, path] });
    },
  });
  const earlier = useMutation({
    mutationFn: (before: string) => api<Thread>(`${path}?before=${encodeURIComponent(before)}`),
    onSuccess: (data) => { setOlder((list) => [...data.messages, ...list]); setMoreBefore(data.hasEarlier); },
  });

  return (
    <Card title={conversation.withName} action={<Button variant="outline" onClick={onBack}>All conversations</Button>}>
      <p className="mb-3 text-xs text-slate-600">
        {conversation.courseId && conversation.courseTitle
          ? <Link href={`/${portal}/courses/${conversation.courseId}`} className="font-semibold text-(--accent) underline">{conversation.courseTitle}</Link>
          : 'General enquiry'} · {words(conversation.status)}
      </p>
      <Query query={thread}>
        {(data) => {
          const messages = [...older, ...data.messages.filter((m) => !older.some((o) => o.id === m.id))];
          return (
            <>
              {(moreBefore ?? data.hasEarlier) && <Button variant="outline" busy={earlier.isPending} onClick={() => earlier.mutate(messages[0].sentAt)}>Load earlier messages</Button>}
              <ol aria-label="Messages" className="my-3 space-y-2">
                {messages.map((m) => (
                  <li key={m.id} className={cx('max-w-[85%] rounded-2xl border p-3 text-sm', m.mine ? 'ml-auto border-(--accent) bg-(--accent-soft)' : 'border-slate-200 bg-slate-50')}>
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p className="mt-1 text-xs text-slate-500">{m.mine ? 'You' : m.senderName} · <time dateTime={m.sentAt}>{formatWhen(m.sentAt)}</time></p>
                  </li>
                ))}
              </ol>
            </>
          );
        }}
      </Query>
      {conversation.closed ? (
        <p className="text-sm text-slate-600">This conversation is closed. No more messages can be sent.</p>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }}>
          <Labelled label="Your message"><textarea className={cx(control, 'min-h-24')} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} /></Labelled>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" busy={send.isPending} disabled={!text.trim()}>Send</Button>
            <span className="text-xs text-slate-500">New replies appear within 20 seconds. Attachments are not supported.</span>
          </div>
          <Problem error={send.error} />
        </form>
      )}
    </Card>
  );
}

/** Students start a conversation with a tutor of one of their courses. Tutors only reply. */
function NewConversation({ onStarted }: { onStarted: () => void }) {
  const contacts = useApi<{ contacts: Contact[] }>('/communications/contacts');
  const client = useQueryClient();
  const [choice, setChoice] = useState('');
  const [text, setText] = useState('');
  const picked = contacts.data?.contacts.find((c) => `${c.tutorId}:${c.courseId}` === choice);
  const start = useMutation({
    mutationFn: () => api('/students/me/tutor-enquiries', { method: 'POST', body: JSON.stringify({ tutorId: picked!.tutorId, courseId: picked!.courseId, enquiryCategory: 'GENERAL_ENQUIRY', message: text.trim() }) }),
    onSuccess: async () => {
      setText(''); setChoice('');
      await client.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith('/communications/') });
      onStarted();
    },
  });
  return (
    <Card title="New message">
      <Query query={contacts}>
        {({ contacts: list }) => (list.length ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (picked && text.trim()) start.mutate(); }}>
            <Labelled label="Tutor">
              <select className={control} value={choice} onChange={(e) => setChoice(e.target.value)}>
                <option value="">Choose a tutor</option>
                {list.map((c) => <option key={`${c.tutorId}:${c.courseId}`} value={`${c.tutorId}:${c.courseId}`}>{c.tutorName} — {c.courseTitle}</option>)}
              </select>
            </Labelled>
            <Labelled label="Message"><textarea className={cx(control, 'min-h-24')} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Labelled>
            <Button type="submit" busy={start.isPending} disabled={!picked || !text.trim()}>Start conversation</Button>
            <Problem error={start.error} />
          </form>
        ) : <p className="text-sm text-slate-600">None of your course tutors accepts messages yet.</p>)}
      </Query>
    </Card>
  );
}

export function Inbox({ portal, view = 'all' }: { portal: 'student' | 'tutor'; view?: InboxView }) {
  const asked = useSearchParams().get('c');
  const [selected, setSelected] = useState<string | null>(asked);
  const [composing, setComposing] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const typed = useDebounced(search.trim());
  const list = useApi<ConversationList>(`/communications/conversations?page=${page}${typed ? `&search=${encodeURIComponent(typed)}` : ''}`, { refetchInterval: REFRESH_MS, refetchOnMount: 'always' });
  const [held, setHeld] = useState<Conversation | null>(null);
  const current = list.data?.items.find((c) => c.enquiryId === selected);
  // Keep the open conversation on screen while the list is searched or paged.
  useEffect(() => { if (current) setHeld(current); }, [current]);
  const open = selected ? current ?? (held?.enquiryId === selected ? held : null) : null;

  if (open) return <ThreadView key={open.enquiryId} portal={portal} conversation={open} onBack={() => setSelected(null)} />;
  const shown = (list.data?.items ?? []).filter((c) => view === 'all' || (view === 'course' ? !!c.courseId : !c.courseId));
  return (
    <div className="space-y-4">
      {portal === 'student' && (composing
        ? <NewConversation onStarted={() => setComposing(false)} />
        : <Button onClick={() => setComposing(true)}>New message</Button>)}
      <Card title={list.data?.unreadTotal ? `Conversations (${list.data.unreadTotal} unread)` : 'Conversations'}>
        <div className="space-y-3">
          <Labelled label="Search conversations" className="max-w-sm"><input type="search" className={control} maxLength={100} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Labelled>
          <Query query={list}>
            {(data) => (shown.length ? (
              <>
                <ul className="space-y-2">
                  {shown.map((c) => (
                    <li key={c.enquiryId}>
                      <button type="button" onClick={() => setSelected(c.enquiryId)} className={cx('block w-full rounded-xl border p-3 text-left', c.unread ? 'border-(--accent) bg-(--accent-soft)/40' : 'border-slate-200 hover:bg-slate-50')}>
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold">{c.withName}{c.courseTitle ? <span className="font-normal text-slate-600"> · {c.courseTitle}</span> : null}</span>
                          <span className="text-xs text-slate-500">{formatWhen(c.lastActivityAt)}</span>
                        </span>
                        <span className="mt-1 flex items-center justify-between gap-2">
                          <span className="line-clamp-1 text-sm text-slate-700">{c.lastMessage}</span>
                          {c.unread > 0 && <span className="shrink-0 rounded-full bg-(--accent) px-2 py-0.5 text-xs font-bold text-white">{c.unread}<span className="sr-only"> unread</span></span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {data.total > data.limit && (
                  <div className="flex items-center gap-2 text-sm">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                    <Button variant="outline" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
                  </div>
                )}
              </>
            ) : <EmptyState title={search.trim() ? 'No conversations match your search' : 'No conversations yet'}>{portal === 'tutor' ? 'Messages from students appear here when they write to you.' : 'Use New message to write to a course tutor.'}</EmptyState>)}
          </Query>
        </div>
      </Card>
    </div>
  );
}
