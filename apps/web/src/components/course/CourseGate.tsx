'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { Lock, SearchX } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import { buttonClass, ErrorState, LoadingState } from '../ui';

const BACK = {
  course: ['/student/courses', 'Back to My Courses'],
  lesson: ['/student/courses', 'Back to My Courses'],
  assignment: ['/student/assignments', 'Back to assignments'],
  submission: ['/student/submissions', 'Back to submission history'],
  examination: ['/student/examinations', 'Back to examinations'],
  attempt: ['/student/examinations', 'Back to examinations'],
  result: ['/student/examinations/results', 'Back to results'],
} as const;

/** Loading, access-denied, gone and retry states for pages about one record. */
export function CourseGate<T>({ query, thing = 'course', children }: { query: UseQueryResult<T>; thing?: keyof typeof BACK; children: (data: T) => ReactNode }) {
  if (query.isError) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    const denied = status === 403;
    // 400 is what the API answers for an identifier that is not a valid ID.
    if (denied || status === 404 || status === 400) {
      const Icon = denied ? Lock : SearchX;
      return (
        <div role="alert" className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center">
          <Icon className="size-8 text-slate-400" aria-hidden />
          <h2 className="font-bold">{denied ? `You don’t have access to this ${thing}` : `This ${thing} is no longer available`}</h2>
          <p className="text-sm text-slate-600">{query.error.message}</p>
          <Link href={BACK[thing][0]} className={buttonClass('accent')}>{BACK[thing][1]}</Link>
        </div>
      );
    }
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }
  if (query.data === undefined) return <LoadingState />;
  return <>{children(query.data)}</>;
}
