'use client';

import { statusLabel } from '@/lib/classes';
import { isUnavailable, type ParentClass } from '@/lib/parentClasses';
import { Button, cx, ErrorState, Unavailable } from '@/components/ui';

/** A failed read says so; it never becomes an empty schedule or a zero. */
export function ClassFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isUnavailable(error)) {
    return (
      <Unavailable title="Class schedules are not available right now">
        <p>The platform cannot read class records at the moment. This does not mean there are no classes.</p>
        <Button variant="outline" className="mt-2" onClick={onRetry}>Try again</Button>
      </Unavailable>
    );
  }
  return <ErrorState message={(error as Error).message} onRetry={onRetry} />;
}

export function ClassStatus({ item }: { item: ParentClass }) {
  const tone =
    item.status === 'CANCELLED' ? 'bg-red-50 text-red-800'
      : item.status === 'COMPLETED' ? 'bg-green-50 text-green-800'
        : item.inProgress ? 'bg-blue-50 text-blue-800'
          : 'bg-slate-100 text-slate-700';
  return <span className={cx('inline-block rounded-full px-2.5 py-1 text-xs font-semibold', tone)}>{statusLabel(item)}</span>;
}
