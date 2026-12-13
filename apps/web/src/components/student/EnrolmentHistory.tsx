'use client';

import Link from 'next/link';
import { enrolmentLabel, formatDay, type CourseEnrolment, type LearningCourse } from '@/lib/student';
import { buttonClass, EmptyState } from '../ui';
import { Badge } from './badge';
import { CancelEnrolment } from './CancelEnrolment';

/** Every course enrolment the student has had, newest first, including cancelled ones. */
export function EnrolmentHistory({ records, learning }: { records: CourseEnrolment[]; learning: LearningCourse[] }) {
  if (!records.length) {
    return (
      <EmptyState title="No enrolments yet">
        <p className="mb-2">Each course you enrol in is recorded here.</p>
        <Link href="/student/explore" className={buttonClass('accent')}>Browse the catalogue</Link>
      </EmptyState>
    );
  }
  return (
    <ul aria-label="Enrolment history" className="space-y-3">
      {records.map((e) => {
        const title = e.course?.title ?? 'Course no longer available';
        const open = (e.status === 'ACTIVE' || e.status === 'COMPLETED') && learning.some((c) => c.courseId === e.courseId);
        const href = open ? `/student/courses/${e.courseId}` : e.course?.status === 'PUBLISHED' ? `/student/explore/${e.courseId}` : null;
        return (
          <li key={e.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="wrap-anywhere text-sm font-bold">{title}</p>
                <p className="text-xs text-slate-500">
                  {[
                    e.course?.subjectName,
                    `Enrolled ${formatDay(e.createdAt)}`,
                    e.actualEndDate && `${e.status === 'DROPPED' ? 'Cancelled' : 'Ended'} ${formatDay(e.actualEndDate)}`,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Badge {...enrolmentLabel(e.status)} />
            </div>
            {!e.canCancel && e.status === 'ACTIVE' && e.enrolmentSource !== 'DIRECT' && (
              <p className="text-xs text-slate-500">Arranged for you by an institution or administrator. Contact them to change it.</p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {href && <Link href={href} aria-label={`View ${title}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">View course</Link>}
              {e.canCancel && <CancelEnrolment enrolmentId={e.id} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
