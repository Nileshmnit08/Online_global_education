'use client';

import { CalendarCheck, CalendarClock, CalendarRange, CalendarX, CheckCircle2 } from 'lucide-react';
import { figure, useApi } from '@/components/query';
import { Card, CardLink, EmptyState, ErrorState, LoadingState, StatCard } from '@/components/ui';
import { API_BASE, type Audience, type ClassPage, type ClassSummary, viewerZone } from '@/lib/classes';
import { ClassCard } from './shared';

/** Every figure comes from the class records. Loading shows …, a failure shows —, and neither is ever shown as zero. */
export const useClassSummary = (audience: Audience) =>
  useApi<ClassSummary>(`${API_BASE[audience]}/summary?timezone=${encodeURIComponent(viewerZone())}`, { refetchOnMount: 'always' });

export function ClassStatCards({ audience }: { audience: Audience }) {
  const s = useClassSummary(audience);
  const href = `/${audience}/classes`;
  return (
    <>
      {audience === 'admin' && <StatCard icon={CalendarRange} label="Scheduled Sessions" href={href} value={figure(s, (d) => d.scheduled)} />}
      <StatCard icon={CalendarClock} label="Today’s Classes" href={href} value={figure(s, (d) => d.today)} />
      {audience !== 'admin' && <StatCard icon={CalendarCheck} label="Upcoming Classes" href={`${href}?tab=upcoming`} value={figure(s, (d) => d.upcoming)} note="After today" />}
      <StatCard icon={CheckCircle2} label="Completed Classes" href={`${href}?tab=completed`} value={figure(s, (d) => d.completed)} />
      {audience !== 'student' && <StatCard icon={CalendarX} label="Cancelled Classes" href={`${href}?tab=cancelled`} value={figure(s, (d) => d.cancelled)} />}
    </>
  );
}

/** Today's classes, the next one, and for students the last completed ones. */
export function ClassOverviewCard({ audience }: { audience: 'student' | 'tutor' }) {
  const s = useClassSummary(audience);
  const today = useApi<ClassPage>(`${API_BASE[audience]}?tab=today&limit=5&timezone=${encodeURIComponent(viewerZone())}`, { refetchOnMount: 'always' });
  const failed = s.isError ? s : today.isError ? today : null;
  const next = s.data?.next;
  const later = next && !today.data?.items.some((c) => c.id === next.id) ? next : null;

  return (
    <Card title="My classes" action={<CardLink href={`/${audience}/classes`}>All classes</CardLink>}>
      {failed ? <ErrorState message={failed.error!.message} onRetry={() => { void s.refetch(); void today.refetch(); }} />
        : !s.data || !today.data ? <LoadingState />
        : (
          <div className="space-y-3">
            <section aria-label="Today’s classes">
              <h3 className="mb-1 text-xs font-bold uppercase text-slate-500">Today</h3>
              {today.data.items.length ? <ul className="space-y-2">{today.data.items.map((c) => <ClassCard key={c.id} audience={audience} item={c} compact />)}</ul> : <EmptyState title="No classes today" />}
            </section>
            {later && (
              <section aria-label="Next scheduled class">
                <h3 className="mb-1 text-xs font-bold uppercase text-slate-500">Next scheduled class</h3>
                <ul><ClassCard audience={audience} item={later} compact /></ul>
              </section>
            )}
            {!today.data.items.length && !later && <p className="text-sm text-slate-600">Nothing is scheduled.</p>}
            {audience === 'student' && s.data.recentCompleted.length > 0 && (
              <section aria-label="Recently completed classes">
                <h3 className="mb-1 text-xs font-bold uppercase text-slate-500">Recently completed</h3>
                <ul className="space-y-2">{s.data.recentCompleted.map((c) => <ClassCard key={c.id} audience={audience} item={c} compact />)}</ul>
              </section>
            )}
          </div>
        )}
    </Card>
  );
}
