'use client';

import { CalendarCheck, CalendarClock, CalendarDays, CalendarX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Query, useApi } from '@/components/query';
import { Button, Card, CardLink, cx, EmptyState, LoadingState, StatCard, Unavailable } from '@/components/ui';
import { dateTimeRange, durationOf, viewerZone } from '@/lib/classes';
import {
  CLASS_TAB_LABELS,
  detailPath,
  listPath,
  PAGE_SIZE,
  summaryPath,
  toggleChild,
  totalsFor,
  type ClassTab,
  type ParentClass,
  type ParentClassDetail,
  type ParentClassPage,
  type ParentClassSummary,
} from '@/lib/parentClasses';
import { formatWhen } from '@/lib/student';
import { ClassFailure, ClassStatus } from './class-states';

const chip = (on: boolean) =>
  cx('min-h-11 rounded-lg border px-4 text-sm font-semibold', on ? 'border-(--accent) bg-(--accent-soft) text-(--accent)' : 'border-slate-200 bg-white text-slate-700');

const EMPTY: Record<ClassTab, string> = {
  today: 'No classes today',
  upcoming: 'No upcoming classes',
  completed: 'No completed classes',
  cancelled: 'No cancelled classes',
  all: 'No classes scheduled yet',
};

const HISTORY: Record<string, string> = { CREATED: 'Scheduled', RESCHEDULED: 'Moved to a new time', CANCELLED: 'Cancelled', COMPLETED: 'Marked completed' };

export function ParentClassesPage() {
  const query = useApi<ParentClassSummary>(summaryPath(viewerZone()), { refetchOnMount: 'always' });
  return (
    <>
      <div>
        <h2 className="text-xl font-bold">Live Classes</h2>
        <p className="text-sm text-slate-600">View and track your children’s online class schedule.</p>
      </div>
      {query.isError ? (
        <ClassFailure error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data === undefined ? (
        <LoadingState label="Loading classes" />
      ) : (
        <Classes summary={query.data} />
      )}
    </>
  );
}

function Classes({ summary }: { summary: ParentClassSummary }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [tab, setTab] = useState<ClassTab>('today');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ParentClass | null>(null);

  if (!summary.children.length) {
    return (
      <Card>
        <EmptyState title="No child linked yet">
          <p>Classes appear here once a child is linked to your account and the link is verified.</p>
          <CardLink href="/parent/children">Link a child</CardLink>
        </EmptyState>
      </Card>
    );
  }

  const shared = summary.children.filter((c) => c.shared);
  const unshared = summary.children.filter((c) => !c.shared).map((c) => c.studentName);
  if (!shared.length) {
    return (
      <Card>
        <Unavailable title="Class schedules are not shared with you">
          Enrolment access is turned off for your link to {unshared.join(', ')}. Ask your child or the platform administrator to turn it on.
        </Unavailable>
      </Card>
    );
  }

  const totals = totalsFor(shared, chosen);
  const countOf: Record<ClassTab, number> = { today: totals.today, upcoming: totals.upcoming, completed: totals.completed, cancelled: totals.cancelled, all: totals.total };
  const choose = (next: string[]) => {
    setChosen(next);
    setPage(1);
  };

  return (
    <>
      <div role="group" aria-label="Choose children" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!chosen.length} onClick={() => choose([])} className={chip(!chosen.length)}>All children</button>
        {shared.map((c) => (
          <button key={c.studentId} type="button" aria-pressed={chosen.includes(c.studentId)} onClick={() => choose(toggleChild(chosen, c.studentId))} className={chip(chosen.includes(c.studentId))}>
            {c.studentName}
          </button>
        ))}
      </div>
      {unshared.length > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Not included: {unshared.join(', ')}. Enrolment access is turned off for that link.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={CalendarDays} label="Today’s classes" value={totals.today} />
        <StatCard icon={CalendarClock} label="Upcoming classes" value={totals.upcoming} />
        <StatCard icon={CalendarCheck} label="Completed classes" value={totals.completed} />
        <StatCard icon={CalendarX} label="Cancelled classes" value={totals.cancelled} />
      </div>

      <Card>
        <div role="group" aria-label="Show" className="mb-3 flex flex-wrap gap-2">
          {CLASS_TAB_LABELS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={tab === value} onClick={() => { setTab(value); setPage(1); }} className={chip(tab === value)}>
              {label} ({countOf[value]})
            </button>
          ))}
        </div>
        <ClassList tab={tab} chosen={chosen} page={page} onPage={setPage} onOpen={setOpen} nothingAtAll={totals.total === 0} />
      </Card>

      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
        <strong>For parents:</strong> your child joins class from their own account. Here you can see the schedule, status and class details.
      </p>
      {open && <Details item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ClassList({ tab, chosen, page, onPage, onOpen, nothingAtAll }: {
  tab: ClassTab; chosen: string[]; page: number; onPage: (page: number) => void; onOpen: (item: ParentClass) => void; nothingAtAll: boolean;
}) {
  const query = useApi<ParentClassPage>(listPath({ tab, childIds: chosen, timezone: viewerZone(), page }), { refetchOnMount: 'always' });

  if (query.isError) return <ClassFailure error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return <LoadingState label="Loading classes" />;
  const { items, total } = query.data;
  if (!items.length) return <EmptyState title={nothingAtAll ? EMPTY.all : EMPTY[tab]} />;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <ul aria-label="Classes" className="divide-y divide-slate-100">
        {items.map((c) => (
          <li key={`${c.studentId}-${c.id}`} className="grid gap-2 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_7rem_auto] md:items-center">
            <p className="text-sm text-slate-700">{dateTimeRange(c.startAt, c.endAt)}</p>
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{c.title}</p>
              <p className="text-xs text-slate-600">{[c.courseTitle, `Tutor: ${c.tutorName}`].filter(Boolean).join(' · ')}</p>
              <p className="text-xs font-semibold text-slate-700">{c.studentName}</p>
            </div>
            <div><ClassStatus item={c} /></div>
            <Button variant="outline" onClick={() => onOpen(c)} aria-label={`View details of ${c.title} for ${c.studentName}`}>View details</Button>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
          <span className="text-xs text-slate-600">Page {page} of {pages}</span>
          <Button variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
        </nav>
      )}
    </>
  );
}

function Details({ item, onClose }: { item: ParentClass; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = useApi<ParentClassDetail>(detailPath(item), { refetchOnMount: 'always' });
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} onClose={onClose} aria-label={item.title} className="m-auto max-h-[90vh] w-[min(36rem,94vw)] overflow-y-auto rounded-2xl p-4 backdrop:bg-slate-900/40 sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-base font-bold">{item.title}</h3>
          <p className="text-sm text-slate-600">For {item.studentName}</p>
        </div>
        <Button variant="outline" onClick={() => dialog.current?.close()}>Close</Button>
      </div>
      <Query query={detail}>
        {(c) => (
          <div className="space-y-4 text-sm">
            <ClassStatus item={c} />
            {c.awaitingReview && <p className="text-slate-600">The class time has passed. The tutor has not yet marked whether it took place.</p>}
            <dl className="grid gap-2 sm:grid-cols-2">
              <Fact term="Date and time">{dateTimeRange(c.startAt, c.endAt)}</Fact>
              <Fact term="Duration">{durationOf(c)} minutes</Fact>
              <Fact term="Course">{c.courseTitle ?? 'Not set'}</Fact>
              <Fact term="Tutor">{c.tutorName}</Fact>
              <Fact term="Student">{c.studentName}</Fact>
              <Fact term="Attendance">Not recorded for classes</Fact>
            </dl>
            {c.history.length > 0 && (
              <section>
                <h4 className="mb-1 font-bold">Class history</h4>
                <ul className="space-y-1">
                  {c.history.map((h, i) => (
                    <li key={i}>
                      <span className="font-semibold">{HISTORY[h.type] ?? h.type}</span>
                      <span className="text-slate-600"> · {formatWhen(h.at)}</span>
                      {h.type === 'RESCHEDULED' && h.previousStartAt && h.newStartAt && (
                        <p className="text-xs text-slate-600">From {formatWhen(h.previousStartAt)} to {formatWhen(h.newStartAt)}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Query>
    </dialog>
  );
}

const Fact = ({ term, children }: { term: string; children: React.ReactNode }) => (
  <div>
    <dt className="text-xs text-slate-500">{term}</dt>
    <dd className="font-semibold">{children}</dd>
  </div>
);
