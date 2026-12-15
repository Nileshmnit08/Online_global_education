'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Problem } from '@/components/admin-courses/shared';
import { Query, useApi } from '@/components/query';
import { Button, Card, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { categoryLabel } from '@/lib/account';
import { words } from '@/lib/discovery';
import { formatWhen } from '@/lib/student';

interface Stats {
  days: number; total: number; read: number; emailAvailable: boolean;
  delivery: { channel: string; status: string; count: number }[];
  types: { type: string; count: number }[];
}
interface Failures {
  attempts: { id: string; notificationType: string; channel: string; status: string; attempt: number; at: string; reason: string | null; retry: string }[];
  unsent: { eventId: string; eventType: string; classTitle: string; at: string; missing: number }[];
}
interface Events { events: { id: string; type: string; classTitle: string; at: string; notices: number }[] }

const RETRY: Record<string, string> = { SENT_LATER: 'Sent on a later try', GAVE_UP: 'Gave up', WILL_RETRY: 'Will be retried', NOT_RETRIED: 'Not retried' };
const BASE = '/admin/notifications';

const Table = ({ label, head, rows }: { label: string; head: string[]; rows: (string | number)[][] }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[26rem] text-left text-sm">
      <caption className="sr-only">{label}</caption>
      <thead className="text-xs uppercase text-slate-500">
        <tr>{head.map((h) => <th key={h} scope="col" className="border-b border-slate-200 py-2 pr-3">{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className="border-b border-slate-100">{row.map((cell, j) => <td key={j} className="py-2 pr-3 align-top">{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Delivery figures and failures for platform administrators. It shows no message text and no addresses. */
export function NotificationMonitoring() {
  const stats = useApi<Stats>(`${BASE}/stats`);
  const failures = useApi<Failures>(`${BASE}/failures`);
  const events = useApi<Events>(`${BASE}/events`);
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: () => api<{ reminders: number | null; recovered: number | null; retried: number | null }>(`${BASE}/retry`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith(BASE) }),
  });

  return (
    <>
      <Card title="Notification delivery">
        <Query query={stats}>
          {(s) => (
            <div className="space-y-3">
              <p className="text-sm">{s.total} notifications in the last {s.days} days, {s.read} read.</p>
              {s.delivery.length
                ? <Table label="Delivery attempts by channel and result" head={['Channel', 'Result', 'Count']} rows={s.delivery.map((d) => [words(d.channel), words(d.status), d.count])} />
                : <EmptyState title="Nothing has been delivered yet" />}
              {!s.emailAvailable && <p className="text-xs text-slate-600">No email or push service is connected, so none is attempted.</p>}
            </div>
          )}
        </Query>
      </Card>

      <Card
        title="Failed and unsent notifications"
        action={<Button variant="outline" busy={retry.isPending} onClick={() => retry.mutate()}>Send due and unsent now</Button>}
      >
        <div className="space-y-3">
          <div aria-live="polite">
            {retry.data && <p className="text-sm font-semibold text-emerald-800">Run finished: {retry.data.reminders ?? 0} reminders, {retry.data.recovered ?? 0} notices recovered, {retry.data.retried ?? 0} emails retried.</p>}
          </div>
          <Problem error={retry.error} />
          <Query query={failures}>
            {({ attempts, unsent }) => (!attempts.length && !unsent.length ? <EmptyState title="No failures recorded" /> : (
              <div className="space-y-4">
                {unsent.length > 0 && <Table label="Class changes not yet told to everyone" head={['Class', 'Change', 'When', 'People not told']} rows={unsent.map((u) => [u.classTitle, words(u.eventType), formatWhen(u.at), u.missing])} />}
                {attempts.length > 0 && <Table label="Failed delivery attempts" head={['Type', 'Channel', 'Attempt', 'When', 'Reason', 'Retry']} rows={attempts.map((a) => [words(a.notificationType), words(a.channel), a.attempt, formatWhen(a.at), a.reason ?? 'Not given', RETRY[a.retry] ?? categoryLabel(a.retry)])} />}
              </div>
            ))}
          </Query>
        </div>
      </Card>

      <Card title="Class event history">
        <Query query={events}>
          {({ events: list }) => (list.length
            ? <Table label="Latest class changes and the notices made for them" head={['Class', 'Change', 'When', 'Notices']} rows={list.map((e) => [e.classTitle, words(e.type), formatWhen(e.at), e.notices])} />
            : <EmptyState title="No class events yet" />)}
        </Query>
      </Card>
    </>
  );
}
