'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Video } from 'lucide-react';
import { buttonClass, cx } from '@/components/ui';
import { type Audience, classBasePath, type ClassItem, dateTimeRange, durationOf, statusLabel } from '@/lib/classes';

const TONE: Record<string, string> = {
  Scheduled: 'bg-blue-50 text-blue-800', 'In progress': 'bg-emerald-50 text-emerald-800', Completed: 'bg-slate-100 text-slate-700',
  Cancelled: 'bg-red-50 text-red-800', 'Not yet marked': 'bg-amber-50 text-amber-900',
};

export function ClassStatus({ item }: { item: ClassItem }) {
  const label = statusLabel(item);
  return <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', TONE[label])}>{label}</span>;
}

/** Shown only when the server says the class can be joined and has sent the link. */
export function JoinLink({ item }: { item: ClassItem }) {
  if (!item.canJoin || !item.meetingUrl) return null;
  return (
    <a href={item.meetingUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('accent')} aria-label={`Join class: ${item.title}`}>
      <Video className="size-4" aria-hidden /> Join class
    </a>
  );
}

export const withWho = (audience: Audience, c: ClassItem) =>
  audience === 'student' ? `Tutor: ${c.tutor.name}` : audience === 'tutor' ? `Student: ${c.student.name}` : `${c.student.name} with ${c.tutor.name}`;

export function ClassCard({ audience, item, compact }: { audience: Audience; item: ClassItem; compact?: boolean }) {
  const pathname = usePathname();
  const href = `${classBasePath(audience, pathname)}/${item.id}`;
  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words text-sm font-bold">{item.title}</h3>
        <ClassStatus item={item} />
      </div>
      <p className="text-sm">{dateTimeRange(item.startAt, item.endAt)} · {durationOf(item)} minutes</p>
      <p className="text-xs text-slate-600">{[withWho(audience, item), item.courseTitle].filter(Boolean).join(' · ')}</p>
      {!compact && item.status === 'SCHEDULED' && !item.awaitingReview && (
        <p className="text-xs text-slate-500">
          {item.joinBlocked ? 'Joining is not available' : item.hasMeetingLink ? (item.canJoin || audience !== 'student' ? 'Meeting link added' : 'The meeting link appears 15 minutes before the start') : 'No meeting link yet'}
        </p>
      )}
      {item.cancellationReason && <p className="text-xs text-slate-600">Reason: {item.cancellationReason}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <JoinLink item={item} />
        <Link href={href} className={buttonClass('outline')} aria-label={`View details: ${item.title}`}>View details</Link>
        {!compact && item.canReschedule && <Link href={`${href}?do=reschedule`} className={buttonClass('outline')} aria-label={`Reschedule: ${item.title}`}>Reschedule</Link>}
        {!compact && item.canCancel && <Link href={`${href}?do=cancel`} className={buttonClass('outline')} aria-label={`Cancel: ${item.title}`}>Cancel</Link>}
      </div>
    </li>
  );
}
