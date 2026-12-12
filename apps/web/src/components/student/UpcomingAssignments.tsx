'use client';

import Link from 'next/link';
import { useAssignments, useCourseName } from '@/hooks/student';
import { useDeadline } from '@/hooks/assignment';
import { assignmentStatus, pendingAssignments } from '@/lib/student';
import { Query } from '../query';
import { Card, CardLink, EmptyState } from '../ui';
import { Badge } from './badge';

export function UpcomingAssignments() {
  const assignments = useAssignments();
  const courseName = useCourseName();
  const when = useDeadline();
  return (
    <Card title="Upcoming Assignments" action={<CardLink href="/student/assignments" />}>
      <Query query={assignments}>
        {(list) => {
          const pending = pendingAssignments(list);
          return pending.length ? (
            <ul className="divide-y divide-slate-100">
              {pending.slice(0, 5).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{a.title}</p>
                    <p className="text-xs text-slate-500">
                      {[courseName(a.courseId), `Due ${when(a.dueAt)}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Badge {...assignmentStatus(a)} />
                  <Link href={`/student/assignments/${a.id}`} aria-label={`View assignment ${a.title}`} className="flex min-h-11 items-center px-2 text-sm font-semibold text-(--accent)">
                    View
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No assignments pending" />;
        }}
      </Query>
    </Card>
  );
}
