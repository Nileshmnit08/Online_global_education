'use client';

import { useEffect, useState } from 'react';
import { Button, Card, EmptyState, ErrorState, LoadingState, Table } from '@/components/ui';
import { useApi } from '@/components/query';
import { failed, waiting } from '@/hooks/tutor';
import { PROGRESS_PAGE_SIZE, progressPath, progressRow, type ProgressPage } from '@/lib/tutor';

/**
 * /tutor/progress. One page of the tutor's students (category, performance, completion) from the API, which totals the
 * figures for that page only. The title is shown at once; the previous page stays on screen, dimmed, while the next one
 * loads, and a request for a page nobody is looking at any more is cancelled by the query layer.
 */
export function TutorStudentProgress() {
  const [page, setPage] = useState(1);
  // Pages nobody is looking at are dropped after half a minute rather than kept for the default five minutes.
  const q = useApi<ProgressPage>(progressPath(page), { keepPrevious: true, gcTime: 30_000 });
  const data = q.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PROGRESS_PAGE_SIZE)) : 1;
  // A refresh can leave fewer pages than the one being viewed (for example after the list shrinks).
  useEffect(() => { if (data && page > pages) setPage(pages); }, [data, page, pages]);
  const refreshing = q.isPlaceholderData;
  // While a retry is running the old failure is still counted but the error itself is cleared: that shows as loading.
  const error = failed(q) ? (q.error as Error | null) : null;

  return (
    <Card title="My students">
      {error ? <ErrorState message={error.message} onRetry={() => void q.refetch()} />
        : waiting(q) || !data ? <LoadingState />
        : data.total === 0 ? <EmptyState title="No students linked to you yet" />
        : (
          <div className="space-y-3" aria-busy={refreshing}>
            <div className={refreshing ? 'opacity-60 transition-opacity' : undefined}>
              <Table head={['Student', 'Category', 'Performance', 'Completion']} rows={data.items.map(progressRow)} />
            </div>
            {pages > 1 && (
              <nav aria-label="Student pages" className="flex flex-wrap items-center gap-2">
                <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span className="text-sm" aria-live="polite">Page {page} of {pages} · {data.total} students</span>
                <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
              </nav>
            )}
          </div>
        )}
    </Card>
  );
}
