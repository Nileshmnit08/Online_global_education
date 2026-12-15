'use client';

import { useApi } from '@/components/query';
import { Card, CardLink, EmptyState, LoadingState, Unavailable } from '@/components/ui';
import { dateTimeRange, viewerZone } from '@/lib/classes';
import { summaryPath, type ParentClass, type ParentClassSummary } from '@/lib/parentClasses';
import { ClassFailure } from './class-states';

/** The dashboard's view of the same class data as the Live Classes page. */
export function ClassOverview() {
  const query = useApi<ParentClassSummary>(summaryPath(viewerZone()), { refetchOnMount: 'always' });
  return (
    <Card title="Classes" action={<CardLink href="/parent/live-classes">View schedule</CardLink>}>
      {query.isError ? (
        <ClassFailure error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data === undefined ? (
        <LoadingState label="Loading classes" />
      ) : (
        <Overview summary={query.data} />
      )}
    </Card>
  );
}

function Overview({ summary }: { summary: ParentClassSummary }) {
  if (!summary.children.length) return <EmptyState title="No child linked yet" />;
  if (!summary.children.some((c) => c.shared)) return <Unavailable title="Class schedules are not shared with you" />;
  return (
    <div className="space-y-3">
      <ul aria-label="Next class for each child" className="divide-y divide-slate-100">
        {summary.children.map((c) => (
          <li key={c.studentId} className="py-2 text-sm">
            <p className="font-semibold">
              {c.studentName}
              {c.counts && <span className="ml-2 text-xs font-normal text-slate-600">{c.counts.upcoming} upcoming</span>}
            </p>
            <p className="text-slate-700">
              {!c.shared ? 'Not shared with you' : c.next ? `${c.next.title} · ${dateTimeRange(c.next.startAt, c.next.endAt)}` : 'No upcoming classes'}
            </p>
          </li>
        ))}
      </ul>
      <Recent title="Recently cancelled" items={summary.recentCancelled} />
      <Recent title="Recently completed" items={summary.recentCompleted} />
    </div>
  );
}

function Recent({ title, items }: { title: string; items: ParentClass[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="text-xs font-bold uppercase text-slate-500">{title}</h3>
      <ul>
        {items.map((c) => (
          <li key={`${c.studentId}-${c.id}`} className="text-sm text-slate-700">
            {c.title} · {c.studentName} · {dateTimeRange(c.startAt, c.endAt)}
          </li>
        ))}
      </ul>
    </section>
  );
}
