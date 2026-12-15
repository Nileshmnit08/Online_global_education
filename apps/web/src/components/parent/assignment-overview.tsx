'use client';

import { Card, CardLink, EmptyState } from '@/components/ui';
import {
  countAssignments,
  gradeText,
  recentlyGraded,
  recentlySubmitted,
  upcomingDeadlines,
  type ParentAssignment,
  type ParentAssignments,
} from '@/lib/parentAssignments';
import { formatDay } from '@/lib/student';

/** The dashboard's assignment panel, from the same answer the Assignments page shows. */
export function AssignmentOverview({ data }: { data: ParentAssignments }) {
  const shared = data.children.filter((c) => c.shared);
  return (
    <Card title="Children’s assignments" action={<CardLink href="/parent/assignments" />}>
      {!shared.length ? (
        <EmptyState title="Assignments are not shared with you yet" />
      ) : !data.items.length ? (
        <EmptyState title="No assignments yet" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <List title="Upcoming deadlines" items={upcomingDeadlines(data.items)} note={(a) => `Due ${formatDay(a.dueAt)}`} />
          <List title="Recently submitted" items={recentlySubmitted(data.items)} note={(a) => `Submitted ${formatDay(a.submittedAt!)}`} />
          <List title="Recently released grades" items={recentlyGraded(data.items)} note={(a) => gradeText(a)!} />
          <section>
            <h3 className="mb-1 text-sm font-bold">Progress by child</h3>
            <ul className="space-y-1 text-sm">
              {shared.map((c) => {
                const n = countAssignments(data.items.filter((a) => a.studentId === c.studentId));
                return (
                  <li key={c.studentId} className="flex justify-between gap-2">
                    <span className="truncate">{c.studentName}</span>
                    <span className="shrink-0 text-xs text-slate-600">
                      {n.total ? `${n.submitted + n.graded} of ${n.total} handed in` : 'No assignments'}
                      {n.overdue > 0 && ` · ${n.overdue} overdue`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </Card>
  );
}

function List({ title, items, note }: { title: string; items: ParentAssignment[]; note: (a: ParentAssignment) => string }) {
  return (
    <section>
      <h3 className="mb-1 text-sm font-bold">{title}</h3>
      {items.length ? (
        <ul className="space-y-1 text-sm">
          {items.map((a) => (
            <li key={`${a.studentId}-${a.assignmentId}`} className="flex justify-between gap-2">
              <span className="truncate">{a.title} · {a.studentName}</span>
              <span className="shrink-0 text-xs text-slate-600">{note(a)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-500">None.</p>
      )}
    </section>
  );
}
