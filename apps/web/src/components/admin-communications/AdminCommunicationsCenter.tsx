'use client';

import {
  Bell,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  Megaphone,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, StatCard, cx } from '@/components/ui';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/useDebounced';

export type CommSection =
  | 'overview'
  | 'notifications'
  | 'messages'
  | 'templates'
  | 'delivery-reports'
  | 'scheduled'
  | 'history';

interface SummaryData {
  totalMessagesSent: number;
  deliveredMessages: number;
  failedMessages: number;
  pendingMessages: number;
  unreadNotifications: number;
  activeAnnouncements: number;
  scheduledMessages: number;
  channelsAvailable: {
    inApp: boolean;
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
  };
}

interface NotificationListData {
  items: Array<{
    id: string;
    recipientUserId: string;
    notificationType: string;
    category: string;
    title: string;
    priority: string;
    readAt: string | null;
    createdAt: string;
    latestDelivery: { deliveryChannel: string; deliveryStatus: string } | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

interface MessageListData {
  items: Array<{
    id: string;
    subject: string;
    audience: string;
    channel: string;
    createdBy: string;
    createdAt: string;
    publishAt: string | null;
    recipientCount: number;
    deliveredCount: number;
    failedCount: number;
    status: string;
  }>;
  total: number;
  page?: number;
  pageSize?: number;
}

interface TemplateListData {
  items: Array<{
    key: string;
    name: string;
    category: string;
    subject: string;
    body: string;
    placeholders: string[];
    version: number;
  }>;
}

interface DeliveryFailureData {
  attempts: Array<{
    id: string;
    notificationType: string;
    channel: string;
    provider: string;
    status: string;
    attempt: number;
    at: string;
    reason: string | null;
    retry: string;
  }>;
  unsent: Array<{ eventId: string; title?: string }>;
}

const LINKS: Array<{ id: CommSection; label: string; href: string }> = [
  { id: 'overview', label: 'Overview', href: '/admin/communications' },
  { id: 'notifications', label: 'Notifications', href: '/admin/communications/notifications' },
  { id: 'messages', label: 'Messages', href: '/admin/communications/messages' },
  { id: 'templates', label: 'Templates', href: '/admin/communications/templates' },
  { id: 'delivery-reports', label: 'Delivery Reports', href: '/admin/communications/delivery-reports' },
  { id: 'scheduled', label: 'Scheduled', href: '/admin/communications/scheduled' },
  { id: 'history', label: 'History', href: '/admin/communications/history' },
];

export function AdminCommunicationsCenter({ section = 'overview' }: { section?: CommSection }) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 350);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const summary = useApi<SummaryData>(
    section === 'overview' ? '/admin/communications/summary' : null,
    { staleTime: 30_000 },
  );

  const notifPath = useMemo(() => {
    if (section !== 'notifications') return null;
    const p = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    return `/admin/communications/notifications?${p.toString()}`;
  }, [section, page, debouncedSearch]);
  const notifications = useApi<NotificationListData>(notifPath, { keepPrevious: true });

  const msgPath = useMemo(() => {
    if (section !== 'messages' && section !== 'history' && section !== 'scheduled') return null;
    if (section === 'scheduled') return '/admin/communications/scheduled';
    const p = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    return `/admin/communications/${section === 'history' ? 'history' : 'messages'}?${p.toString()}`;
  }, [section, page, debouncedSearch]);
  const messages = useApi<MessageListData>(msgPath, { keepPrevious: true });

  const templates = useApi<TemplateListData>(
    section === 'templates' ? '/admin/communications/templates' : null,
    { staleTime: 60_000 },
  );
  const failures = useApi<DeliveryFailureData>(
    section === 'delivery-reports' ? '/admin/communications/delivery-reports' : null,
    { staleTime: 15_000 },
  );

  async function retryFailed() {
    if (busy) return;
    setBusy('retry');
    setActionMessage(null);
    try {
      const res = await api<{ retried: number }>('/admin/communications/delivery-reports/retry', {
        method: 'POST',
      });
      setActionMessage(`Retried ${res.retried} eligible failed deliveries.`);
      await failures.refetch();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setBusy(null);
    }
  }

  async function cancelScheduled(id: string) {
    if (busy) return;
    setBusy(id);
    setActionMessage(null);
    try {
      await api(`/admin/announcements/${id}/cancel`, { method: 'POST' });
      setActionMessage('Scheduled announcement cancelled.');
      await messages.refetch();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Communication Center</h1>
          <p className="text-sm text-slate-600">
            Manage notifications, announcements, templates, schedules, and verified delivery tracking.
          </p>
        </div>
        <Link
          href="/admin/communications/announcements/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Megaphone className="size-4" aria-hidden />
          New Announcement
        </Link>
      </div>

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" aria-label="Communication Center sections">
        {LINKS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              section === item.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {actionMessage && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          {actionMessage}
        </div>
      )}

      {section === 'overview' && (
        summary.isLoading ? (
          <LoadingState label="Loading communication summary..." />
        ) : summary.error ? (
          <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
        ) : summary.data ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total Messages Sent" value={summary.data.totalMessagesSent} icon={Send} />
              <StatCard label="Delivered" value={summary.data.deliveredMessages} icon={CheckCircle2} />
              <StatCard label="Failed" value={summary.data.failedMessages} icon={XCircle} />
              <StatCard label="Pending" value={summary.data.pendingMessages} icon={Clock} />
              <StatCard label="Unread Notifications" value={summary.data.unreadNotifications} icon={Bell} />
              <StatCard label="Active Announcements" value={summary.data.activeAnnouncements} icon={Megaphone} />
              <StatCard label="Scheduled Messages" value={summary.data.scheduledMessages} icon={Clock} />
            </div>

            <Card title="Verified Delivery Channels">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">In-App</div>
                  <div className="font-bold text-emerald-700">Available</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Email</div>
                  <div className={cx('font-bold', summary.data.channelsAvailable.email ? 'text-emerald-700' : 'text-amber-700')}>
                    {summary.data.channelsAvailable.email ? 'Configured' : 'Unconfigured'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">SMS</div>
                  <div className="font-bold text-slate-500">Not Integrated</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">WhatsApp</div>
                  <div className="font-bold text-slate-500">Not Integrated</div>
                </div>
              </div>
            </Card>
          </div>
        ) : null
      )}

      {section === 'notifications' && (
        <Card title="Notification Center">
          <div className="mb-4">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search notifications by title or message..."
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
          </div>
          {notifications.isLoading ? (
            <LoadingState label="Loading notifications..." />
          ) : notifications.error ? (
            <ErrorState message={notifications.error.message} onRetry={() => void notifications.refetch()} />
          ) : !notifications.data || notifications.data.items.length === 0 ? (
            <EmptyState title="No notifications found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Title</th>
                    <th className="py-2 pr-4">Category</th>
                    <th className="py-2 pr-4">Priority</th>
                    <th className="py-2 pr-4">Read State</th>
                    <th className="py-2">Delivery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {notifications.data.items.map((n) => (
                    <tr key={n.id}>
                      <td className="py-2.5 pr-4 font-semibold">{n.title}</td>
                      <td className="py-2.5 pr-4 text-xs">{n.category}</td>
                      <td className="py-2.5 pr-4 text-xs">{n.priority}</td>
                      <td className="py-2.5 pr-4 text-xs">{n.readAt ? 'Read' : 'Unread'}</td>
                      <td className="py-2.5 text-xs">
                        {n.latestDelivery
                          ? `${n.latestDelivery.deliveryChannel}: ${n.latestDelivery.deliveryStatus}`
                          : 'IN_APP'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {notifications.data.total > notifications.data.pageSize && (
                <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {notifications.data.page} of {Math.ceil(notifications.data.total / notifications.data.pageSize)} ({notifications.data.total} total)
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      disabled={page >= Math.ceil(notifications.data.total / notifications.data.pageSize)}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {(section === 'messages' || section === 'scheduled' || section === 'history') && (
        <Card
          title={
            section === 'scheduled'
              ? 'Scheduled Announcements'
              : section === 'history'
                ? 'Communication History'
                : 'Message Directory'
          }
        >
          {messages.isLoading ? (
            <LoadingState label="Loading messages..." />
          ) : messages.error ? (
            <ErrorState message={messages.error.message} onRetry={() => void messages.refetch()} />
          ) : !messages.data || messages.data.items.length === 0 ? (
            <EmptyState title="No messages found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Subject</th>
                    <th className="py-2 pr-4">Audience</th>
                    <th className="py-2 pr-4">Channel</th>
                    <th className="py-2 pr-4">Created By</th>
                    <th className="py-2 pr-4">Recipients</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {messages.data.items.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-semibold">{m.subject}</td>
                      <td className="py-2.5 pr-4 text-xs">{m.audience}</td>
                      <td className="py-2.5 pr-4 text-xs">{m.channel}</td>
                      <td className="py-2.5 pr-4 text-xs">{m.createdBy}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {m.recipientCount} (Delivered: {m.deliveredCount}, Failed: {m.failedCount})
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-semibold">{m.status}</td>
                      <td className="py-2.5 text-right">
                        {m.status === 'SCHEDULED' && (
                          <Button
                            variant="outline"
                            busy={busy === m.id}
                            onClick={() => void cancelScheduled(m.id)}
                          >
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {section !== 'scheduled' && messages.data.total > (messages.data.pageSize ?? 20) && (
                <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {messages.data.page ?? page} of {Math.ceil(messages.data.total / (messages.data.pageSize ?? 20))} ({messages.data.total} total)
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      disabled={page >= Math.ceil(messages.data.total / (messages.data.pageSize ?? 20))}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {section === 'templates' && (
        <Card title="Reusable Message Templates">
          {templates.isLoading ? (
            <LoadingState label="Loading templates..." />
          ) : templates.error ? (
            <ErrorState message={templates.error.message} onRetry={() => void templates.refetch()} />
          ) : !templates.data || templates.data.items.length === 0 ? (
            <EmptyState title="No templates found" />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {templates.data.items.map((t) => (
                <div key={t.key} className="rounded-xl border border-slate-200 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                      <FileText className="size-4 text-blue-600" aria-hidden />
                      {t.name}
                    </span>
                    <span className="text-xs text-slate-500">v{t.version} · {t.category}</span>
                  </div>
                  <div className="mt-2 text-xs font-semibold text-slate-700">Subject: {t.subject}</div>
                  <p className="mt-1 text-xs text-slate-600">{t.body}</p>
                  <div className="mt-2 text-[11px] text-slate-500">
                    Placeholders: {t.placeholders.map((p) => `{{${p}}}`).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {section === 'delivery-reports' && (
        <Card
          title="Delivery Monitoring & Failures"
          action={
            <Button variant="outline" busy={busy === 'retry'} onClick={() => void retryFailed()}>
              <RefreshCw className="size-4" aria-hidden />
              Retry Eligible Failures
            </Button>
          }
        >
          {failures.isLoading ? (
            <LoadingState label="Loading delivery reports..." />
          ) : failures.error ? (
            <ErrorState message={failures.error.message} onRetry={() => void failures.refetch()} />
          ) : !failures.data || (failures.data.attempts?.length ?? 0) === 0 ? (
            <EmptyState title="No failed deliveries recorded" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Channel</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Attempt</th>
                    <th className="py-2 pr-4">Failure Reason</th>
                    <th className="py-2">Attempted At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {failures.data.attempts.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 pr-4 text-xs font-semibold">{f.channel}</td>
                      <td className="py-2 pr-4 text-xs">{f.status}</td>
                      <td className="py-2 pr-4 text-xs">#{f.attempt}</td>
                      <td className="py-2 pr-4 text-xs text-rose-700">{f.reason ?? '-'}</td>
                      <td className="py-2 text-xs text-slate-600">
                        {new Date(f.at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
