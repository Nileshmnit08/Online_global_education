'use client';

import { useState } from 'react';
import { useCourseEnrolmentRecords } from '@/hooks/courseAdmin';
import { enrolmentLabel, formatDay } from '@/lib/student';
import { Badge } from '../student/badge';
import { Button, Card, EmptyState, ErrorState, LoadingState, Table } from '../ui';

const PAGE = 20;

function Records({ courseId }: { courseId: string }) {
  const [page, setPage] = useState(1);
  const records = useCourseEnrolmentRecords(courseId, page, PAGE);
  if (records.isError) return <ErrorState message={records.error.message} onRetry={() => void records.refetch()} />;
  if (!records.data) return <LoadingState label="Loading enrolment records" />;
  const { items, total } = records.data;
  if (!total) return <EmptyState title="No one has enrolled yet" />;
  const pages = Math.ceil(total / PAGE);
  return (
    <div className="space-y-3">
      <Table head={['Student', 'Email', 'Status', 'Enrolled', 'Ended']} rows={items.map((r) => [
        r.studentName,
        r.studentEmail ?? '—',
        <Badge key={r.id} {...enrolmentLabel(r.status)} />,
        formatDay(r.enrolledAt),
        r.endedAt ? formatDay(r.endedAt) : '—',
      ])} />
      {pages > 1 && (
        <nav aria-label="Enrolment pages" className="flex items-center justify-center gap-3">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm">{page} / {pages}</span>
          <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      )}
    </div>
  );
}

/** Student details are requested only when an administrator opens them. */
export function EnrolmentRecords({ courseId }: { courseId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card title="Enrolment records">
      {open
        ? <Records courseId={courseId} />
        : <Button variant="outline" onClick={() => setOpen(true)}>Show enrolment records</Button>}
    </Card>
  );
}
