'use client';

import { AlertTriangle, CheckCircle2, ClipboardList, Clock, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Query, useApi } from '@/components/query';
import { Button, Card, CardLink, cx, EmptyState, StatCard, Unavailable } from '@/components/ui';
import {
  countAssignments,
  gradeText,
  inGroup,
  selectParentAssignments,
  STATUS,
  type DueFilter,
  type Group,
  type ParentAssignment,
  type ParentAssignmentDetail,
  type ParentAssignments,
  type ParentAssignmentStatus,
} from '@/lib/parentAssignments';
import { formatDay, formatWhen, type Tone } from '@/lib/student';

export const ASSIGNMENTS_PATH = '/parents/me/children/assignments';

const TONE: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  info: 'bg-blue-50 text-blue-800',
  good: 'bg-green-50 text-green-800',
  bad: 'bg-red-50 text-red-800',
};

function StatusBadge({ status }: { status: ParentAssignmentStatus }) {
  const { label, tone } = STATUS[status];
  return <span className={cx('inline-block rounded-full px-2.5 py-1 text-xs font-semibold', TONE[tone])}>{label}</span>;
}

const chip = (on: boolean) =>
  cx('min-h-11 rounded-lg border px-4 text-sm font-semibold', on ? 'border-(--accent) bg-(--accent-soft) text-(--accent)' : 'border-slate-200 bg-white text-slate-700');

const select = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm';

const GROUPS: [Group, string][] = [['ALL', 'All'], ['PENDING', 'Pending'], ['SUBMITTED', 'Submitted'], ['GRADED', 'Graded'], ['OVERDUE', 'Overdue']];

const PAGE = 10;

export function ParentAssignmentsPage() {
  const query = useApi<ParentAssignments>(ASSIGNMENTS_PATH, { refetchOnMount: 'always' });
  return (
    <>
      <div>
        <h2 className="text-xl font-bold">Assignments</h2>
        <p className="text-sm text-slate-600">Follow your children’s assignments. Only your child can submit work.</p>
      </div>
      <Query query={query}>{(data) => <Assignments data={data} />}</Query>
    </>
  );
}

function Assignments({ data }: { data: ParentAssignments }) {
  const [childId, setChildId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [group, setGroup] = useState<Group>('ALL');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ParentAssignmentStatus | 'ANY'>('ANY');
  const [due, setDue] = useState<DueFilter>('ANY');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<ParentAssignment | null>(null);

  if (!data.children.length) {
    return (
      <Card>
        <EmptyState title="No child linked yet">
          <p>Assignments appear here once a child is linked to your account.</p>
          <CardLink href="/parent/children">Link a child</CardLink>
        </EmptyState>
      </Card>
    );
  }

  const child = data.children.find((c) => c.studentId === childId);
  const unshared = data.children.filter((c) => !c.shared);
  if (unshared.length === data.children.length) return <NotShared names={unshared.map((c) => c.studentName)} />;

  // Cards and tabs follow the child and course chosen; search, status and date narrow the list below them.
  const scoped = data.items.filter((a) => (!childId || a.studentId === childId) && (!courseId || a.courseId === courseId));
  const counts = countAssignments(scoped);
  const shown = selectParentAssignments(scoped.filter((a) => inGroup(a, group)), { search, status, due });
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages - 1);
  const rows = shown.slice(current * PAGE, current * PAGE + PAGE);

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(0);
  };
  const countOf: Record<Group, number> = { ALL: counts.total, PENDING: counts.pending, SUBMITTED: counts.submitted, GRADED: counts.graded, OVERDUE: counts.overdue };

  return (
    <>
      <div role="group" aria-label="Choose a child" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!childId} onClick={() => change(setChildId)('')} className={chip(!childId)}>All children</button>
        {data.children.map((c) => (
          <button key={c.studentId} type="button" aria-pressed={childId === c.studentId} onClick={() => change(setChildId)(c.studentId)} className={chip(childId === c.studentId)}>
            {c.studentName}
          </button>
        ))}
      </div>

      {child && !child.shared ? (
        <NotShared names={[child.studentName]} />
      ) : (
        <>
          {!childId && unshared.length > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Not included: {unshared.map((c) => c.studentName).join(', ')}. Assignment access has not been turned on for that link.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard icon={ClipboardList} label="Total assignments" value={counts.total} />
            <StatCard icon={Clock} label="Pending" value={counts.pending} />
            <StatCard icon={Send} label="Submitted" value={counts.submitted} />
            <StatCard icon={CheckCircle2} label="Graded" value={counts.graded} />
            <StatCard icon={AlertTriangle} label="Overdue" value={counts.overdue} note="Included in pending" />
          </div>

          <Card>
            <div role="group" aria-label="Show" className="mb-3 flex flex-wrap gap-2">
              {GROUPS.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={group === value} onClick={() => change(setGroup)(value)} className={chip(group === value)}>
                  {label} ({countOf[value]})
                </button>
              ))}
            </div>
            <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <input type="search" aria-label="Search by title or course" placeholder="Search by title or course" value={search} onChange={(e) => change(setSearch)(e.target.value)} className={select} />
              <select aria-label="Course" value={courseId} onChange={(e) => change(setCourseId)(e.target.value)} className={select}>
                <option value="">All courses</option>
                {data.courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.courseName}</option>)}
              </select>
              <select aria-label="Status" value={status} onChange={(e) => change(setStatus)(e.target.value as ParentAssignmentStatus | 'ANY')} className={select}>
                <option value="ANY">All statuses</option>
                {Object.entries(STATUS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
              </select>
              <select aria-label="Due date" value={due} onChange={(e) => change(setDue)(e.target.value as DueFilter)} className={select}>
                <option value="ANY">Any due date</option>
                <option value="NEXT_7_DAYS">Due in the next 7 days</option>
                <option value="PAST">Past the due date</option>
              </select>
            </div>

            {rows.length ? (
              <ul aria-label="Assignments" className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <li key={`${a.studentId}-${a.assignmentId}`} className="grid gap-2 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_8rem_9rem_auto] md:items-center">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{a.title}</p>
                      <p className="text-xs text-slate-600">{a.studentName}</p>
                    </div>
                    <p className="truncate text-sm text-slate-700">{a.courseName}</p>
                    <p className="text-sm text-slate-700"><span className="text-xs text-slate-500 md:sr-only">Due </span>{formatDay(a.dueAt)}</p>
                    <div className="flex flex-wrap items-center gap-2 md:block">
                      <StatusBadge status={a.status} />
                      {a.grade && <p className="text-xs font-semibold md:mt-1">{gradeText(a)}</p>}
                    </div>
                    <Button variant="outline" onClick={() => setOpen(a)} aria-label={`View details of ${a.title} for ${a.studentName}`}>View details</Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={scoped.length ? 'No assignments match' : child ? 'No assignments available for this child.' : 'No assignments yet'} />
            )}

            {pages > 1 && (
              <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-2">
                <Button variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
                <span className="text-xs text-slate-600">Page {current + 1} of {pages}</span>
                <Button variant="outline" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
              </nav>
            )}
          </Card>
        </>
      )}
      {open && <Details item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function NotShared({ names }: { names: string[] }) {
  return (
    <Card>
      <Unavailable title="Assignments are not shared with you yet">
        Assignment access has not been turned on for your link to {names.join(', ')}. Ask the platform administrator to turn it on.
      </Unavailable>
    </Card>
  );
}

function Details({ item, onClose }: { item: ParentAssignment; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = useApi<ParentAssignmentDetail>(`/parents/me/children/${item.studentId}/assignments/${item.assignmentId}`, { refetchOnMount: 'always' });
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} onClose={onClose} aria-label={item.title} className="m-auto max-h-[90vh] w-[min(40rem,94vw)] overflow-y-auto rounded-2xl p-4 backdrop:bg-slate-900/40 sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold">{item.title}</h3>
          <p className="text-sm text-slate-600">For {item.studentName} · {item.courseName}</p>
        </div>
        <Button variant="outline" onClick={() => dialog.current?.close()}>Close</Button>
      </div>
      <Query query={detail}>
        {(a) => (
          <div className="space-y-4 text-sm">
            <StatusBadge status={a.status} />
            <dl className="grid gap-2 sm:grid-cols-2">
              <Fact term="Due">{formatWhen(a.dueAt)}</Fact>
              <Fact term="Submitted">{a.submittedAt ? `${formatWhen(a.submittedAt)}${a.isLate ? ' (late)' : ''}` : 'Not submitted'}</Fact>
              {a.moduleTitle && <Fact term="Module">{a.moduleTitle}</Fact>}
              {a.lessonTitle && <Fact term="Lesson">{a.lessonTitle}</Fact>}
              <Fact term="Marks">{gradeText(a) ?? `Not released yet (out of ${a.maximumMarks})`}</Fact>
            </dl>
            <Section title="Instructions">
              <p className="whitespace-pre-wrap break-words">{a.instructions || a.description || 'No instructions were given.'}</p>
            </Section>
            {a.grade && (
              <Section title="Tutor feedback">
                <p className="whitespace-pre-wrap break-words">{a.feedback || 'No written feedback.'}</p>
              </Section>
            )}
            {a.resources.length > 0 && (
              <Section title="Attachments from the tutor">
                <ul className="list-disc pl-5">{a.resources.map((r, i) => <li key={i}>{r.title}</li>)}</ul>
                <p className="mt-1 text-xs text-slate-500">Your child can see these in their own account. Downloads are not available here.</p>
              </Section>
            )}
            {a.submittedFiles.length > 0 && (
              <Section title="Files your child submitted">
                <ul className="list-disc pl-5">{a.submittedFiles.map((f, i) => <li key={i}>{f.name}</li>)}</ul>
              </Section>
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

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h4 className="mb-1 font-bold">{title}</h4>
    {children}
  </section>
);
