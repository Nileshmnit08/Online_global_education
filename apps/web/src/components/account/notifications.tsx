'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Query } from '@/components/query';
import { Button, Card, cx, EmptyState } from '@/components/ui';
import { markAllRead, markRead, NOTIFICATIONS_PATH, UNREAD_COUNT_PATH, useNotifications } from '@/hooks/account';
import { CATEGORIES, categoryLabel, filterNotifications, unreadCount, type AppNotification, type ReadFilter } from '@/lib/account';
import { useSession } from '@/lib/session';
import { api } from '@/lib/api';
import { inTab, TABS, type Tab } from '@/lib/communications';
import { formatWhen } from '@/lib/student';

const PAGE = 15;
type Inbox = { notifications: AppNotification[]; unreadCount: number; total?: number; limit?: number };

export function NotificationFilters({ category, read, onCategory, onRead, categories, shown, total }: {
  category: string; read: ReadFilter; onCategory: (c: string) => void; onRead: (r: ReadFilter) => void; categories: string[]; shown: number; total: number;
}) {
  const sel = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm';
  return (
    <form aria-label="Notification filters" className="flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
      <div>
        <label htmlFor="n-category" className="mb-1 block text-xs font-semibold">Category</label>
        <select id="n-category" className={sel} value={category} onChange={(e) => onCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="n-read" className="mb-1 block text-xs font-semibold">Status</label>
        <select id="n-read" className={sel} value={read} onChange={(e) => onRead(e.target.value as ReadFilter)}>
          <option value="all">All</option>
          <option value="unread">Unread</option>
          <option value="read">Read</option>
        </select>
      </div>
      <p className="pb-3 text-xs text-slate-500" role="status">Showing {shown} of {total}</p>
    </form>
  );
}

export function NotificationCard({ n, open, busy, onToggle, onRead, href }: { n: AppNotification; open: boolean; busy: boolean; onToggle: () => void; onRead: (read: boolean) => void; href?: string | null }) {
  const unread = !n.readAt;
  return (
    <li className={cx('rounded-xl border p-3 sm:p-4', unread ? 'border-(--accent) bg-(--accent-soft)/40' : 'border-slate-200 bg-white')}>
      <div className="flex items-start gap-3">
        <span aria-hidden className={cx('mt-1.5 size-2.5 shrink-0 rounded-full', unread ? 'bg-(--accent)' : 'bg-transparent')} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className={cx('text-sm', unread ? 'font-bold' : 'font-semibold')}>{n.title}{unread && <span className="sr-only"> (unread)</span>}</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{categoryLabel(n.category)}</span>
            {(n.priority === 'HIGH' || n.priority === 'CRITICAL') && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{n.priority === 'CRITICAL' ? 'Critical' : 'Important'}</span>}
          </div>
          <p className={cx('mt-1 text-sm text-slate-700', !open && 'line-clamp-2')}>{n.message}</p>
          <p className="mt-1 text-xs text-slate-500"><time dateTime={n.createdAt}>{formatWhen(n.createdAt)}</time></p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onToggle} aria-expanded={open} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-white">{open ? 'Close' : 'Open'}</button>
            <button type="button" disabled={busy} onClick={() => onRead(unread)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-white disabled:opacity-60">{unread ? 'Mark as read' : 'Mark as unread'}</button>
            {href && <Link href={href} className="inline-flex min-h-11 items-center rounded-lg border border-(--accent) px-3 text-sm font-semibold text-(--accent) hover:bg-white">Go to page<span className="sr-only"> for {n.title}</span></Link>}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Reads and read-state changes always go to the API; the list changes only after it confirms. */
export function NotificationCenter({ emptyMessage = 'Messages from your tutors and the platform will appear here.', hrefFor }: { emptyMessage?: string; hrefFor?: (n: AppNotification) => string | null } = {}) {
  const query = useNotifications();
  const client = useQueryClient();
  const { user } = useSession();
  const [category, setCategory] = useState('');
  const [read, setRead] = useState<ReadFilter>('all');
  const [visible, setVisible] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  const [tab, setTab] = useState<Tab>('All');
  const [older, setOlder] = useState<AppNotification[]>([]);
  const [nextPage, setNextPage] = useState(2);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // The header badge shows what this list was last told, without asking again.
  const serverCount = query.data?.unreadCount;
  useEffect(() => {
    if (serverCount !== undefined) client.setQueryData([user?.id, UNREAD_COUNT_PATH], { unreadCount: serverCount });
  }, [client, user?.id, serverCount]);

  // The server's count covers notifications that are not loaded here, so it is moved by what changed, not recounted.
  const patch = (apply: (list: AppNotification[]) => AppNotification[]) => {
    setOlder(apply);
    client.setQueryData<Inbox>([user?.id, NOTIFICATIONS_PATH], (old) =>
      old ? { ...old, notifications: apply(old.notifications), unreadCount: Math.max(0, old.unreadCount + unreadCount(apply(old.notifications)) - unreadCount(old.notifications)) } : old);
  };
  const loadOlder = async () => {
    setFailure('');
    setLoadingOlder(true);
    try {
      const data = await api<Inbox>(`${NOTIFICATIONS_PATH}?page=${nextPage}`);
      setOlder((list) => [...list, ...data.notifications]);
      setNextPage((p) => p + 1);
    } catch (e) {
      setFailure(e instanceof Error ? `Older notifications could not be loaded. ${e.message}` : 'Older notifications could not be loaded.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const change = async (n: AppNotification, makeRead: boolean) => {
    setFailure('');
    setBusy(n.id);
    try {
      const saved = await markRead(n.id, makeRead);
      patch((list) => list.map((x) => (x.id === n.id ? { ...x, readAt: saved.readAt } : x)));
    } catch (e) {
      setFailure(e instanceof Error ? `That notification could not be updated. ${e.message}` : 'That notification could not be updated.');
    } finally {
      setBusy(null);
    }
  };
  const all = async () => {
    setFailure('');
    setBusy('all');
    try {
      await markAllRead();
      const now = new Date().toISOString();
      patch((list) => list.map((x) => ({ ...x, readAt: x.readAt ?? now })));
      client.setQueryData<Inbox>([user?.id, NOTIFICATIONS_PATH], (old) => (old ? { ...old, unreadCount: 0 } : old));
    } catch (e) {
      setFailure(e instanceof Error ? `The notifications could not be updated. ${e.message}` : 'The notifications could not be updated.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Query query={query}>
      {({ notifications: latest, total, unreadCount: serverUnread }) => {
        const notifications = [...latest, ...older.filter((o) => !latest.some((n) => n.id === o.id))];
        const categories = [...new Set([...CATEGORIES.filter((c) => notifications.some((n) => n.category === c)), ...notifications.map((n) => n.category)])];
        const filtered = filterNotifications(notifications, category, read).filter((n) => inTab(n, tab));
        const unread = serverUnread;
        return (
          <Card
            title={unread ? `Notifications (${unread} unread)` : 'Notifications'}
            action={<Button variant="outline" onClick={() => void all()} busy={busy === 'all'} disabled={!unread}><CheckCheck className="size-4" aria-hidden />Mark all as read</Button>}
          >
            {!notifications.length ? (
              <EmptyState title="No notifications yet">{emptyMessage}</EmptyState>
            ) : (
              <div className="space-y-4">
                <div role="group" aria-label="Notification types" className="flex flex-wrap gap-2">
                  {TABS.map((t) => (
                    <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setVisible(PAGE); }}
                      className={cx('min-h-11 rounded-full border px-4 text-sm font-semibold', tab === t ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 hover:bg-slate-50')}>
                      {t}
                    </button>
                  ))}
                </div>
                <NotificationFilters category={category} read={read} categories={categories} shown={Math.min(filtered.length, visible)} total={filtered.length}
                  onCategory={(c) => { setCategory(c); setVisible(PAGE); }} onRead={(r) => { setRead(r); setVisible(PAGE); }} />
                <div aria-live="polite">{failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}</div>
                {filtered.length ? (
                  <ul className="space-y-2">
                    {filtered.slice(0, visible).map((n) => (
                      <NotificationCard key={n.id} n={n} open={openId === n.id} busy={busy === n.id}
                        onToggle={() => { setOpenId(openId === n.id ? null : n.id); if (openId !== n.id && !n.readAt) void change(n, true); }}
                        onRead={(r) => void change(n, r)} href={hrefFor?.(n) ?? null} />
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No notifications match these filters"><button type="button" onClick={() => { setCategory(''); setRead('all'); setTab('All'); }} className="min-h-11 font-semibold text-(--accent) underline">Clear filters</button></EmptyState>
                )}
                {total !== undefined && total > notifications.length && <Button variant="outline" busy={loadingOlder} onClick={() => void loadOlder()}>Load older notifications</Button>}
                {filtered.length > visible && <Button variant="outline" onClick={() => setVisible((v) => v + PAGE)}><Bell className="size-4" aria-hidden />Load more ({filtered.length - visible} more)</Button>}
              </div>
            )}
          </Card>
        );
      }}
    </Query>
  );
}

