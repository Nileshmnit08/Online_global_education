'use client';

import { BarChart3, BookOpen, CalendarRange, CheckCircle2, FileEdit, Users } from 'lucide-react';
import Link from 'next/link';
import { useClassSummary } from '@/components/classes/dashboard';
import { figure, useApi } from '@/components/query';
import { buttonClass, StatCard } from '@/components/ui';
import { TUTOR_COURSES, useTutorStudentRecords } from '@/hooks/tutor';
import { averageProgress, serviceState } from '@/lib/teaching';
import type { TutorWorkspaceCourse } from '@/lib/tutor';
import { useTeachingServices } from './services';

interface Availability { rules: { ruleStatus: string; timezone: string; effectiveUntil: string | null; windows: unknown[] }[] }

/** Each statement comes from a successful answer; anything else says it could not be read. */
export function TeachingStatus() {
  const { services, error } = useTeachingServices();
  const availability = useApi<Availability>('/tutors/me/availability');
  const live = services?.filter((s) => serviceState(s) === 'Live').length ?? 0;
  const active = availability.data?.rules?.filter((r) => r.ruleStatus === 'ACTIVE' && (!r.effectiveUntil || Date.parse(r.effectiveUntil) >= Date.now() - 86_400_000));
  const windows = active?.reduce((n, r) => n + r.windows.length, 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <div className="space-y-1">
        <p className="font-semibold">
          Teaching services: {error ? 'could not be checked' : !services ? 'checking…' : !services.length ? 'not configured' : `configured (${services.length}, ${live} live)`}
        </p>
        <p className="text-slate-600">
          Availability: {availability.isError ? 'could not be checked' : windows === undefined ? 'checking…' : windows ? `${windows} weekly time ${windows === 1 ? 'window' : 'windows'} (${[...new Set(active!.map((r) => r.timezone))].join(', ')})` : 'no weekly schedule yet'}
        </p>
      </div>
      <Link href="/tutor/availability" className={buttonClass('outline')}>View availability</Link>
    </div>
  );
}

export function CourseStats({
  onSelectStatus,
}: {
  onSelectStatus?: (status: string) => void;
}) {
  const courses = useApi<TutorWorkspaceCourse[]>(TUTOR_COURSES);
  const records = useTutorStudentRecords();
  const classes = useClassSummary('tutor');
  const count = (status?: string) => figure(courses, (c) => c.filter((x) => !status || x.status === status).length);
  const filterWrap = (status: string, card: React.ReactNode) =>
    onSelectStatus ? (
      <button
        type="button"
        onClick={() => onSelectStatus(status)}
        className="w-full rounded-2xl text-left transition hover:ring-2 hover:ring-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-500"
      >
        {card}
      </button>
    ) : (
      card
    );

  return (
    <div className="space-y-2">
      {courses.isError && (
        <p role="alert" className="text-xs font-semibold text-rose-700">
          Could not load course counts ({courses.error.message}).
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Course figures">
        {filterWrap('', <StatCard label="Total courses" icon={BookOpen} value={count()} />)}
        {filterWrap('PUBLISHED', <StatCard label="Published" icon={CheckCircle2} value={count('PUBLISHED')} />)}
        {filterWrap('DRAFT', <StatCard label="Draft" icon={FileEdit} value={count('DRAFT')} />)}
        <StatCard
          label="Enrolled students"
          icon={Users}
          value={figure(records, (r) => new Set(r.map((x) => x.studentId)).size)}
          href="/tutor/students"
        />
        <StatCard label="Total classes" icon={CalendarRange} value={figure(classes, (c) => c.total)} href="/tutor/classes" />
        <StatCard
          label="Average progress"
          icon={BarChart3}
          value={figure(records, (r) => {
            const p = averageProgress(r);
            return p === null ? '—' : `${p}%`;
          })}
          note="Required lessons completed"
        />
      </div>
    </div>
  );
}
