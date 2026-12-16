'use client';

import {
  Activity,
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { figure, useApi } from '@/components/query';
import {
  Button,
  Card,
  CardLink,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
  cx,
} from '@/components/ui';
import {
  buildActivityQuery,
  buildOverviewQuery,
  dateRangeForPreset,
  type ActivityCategory,
  type ActivityFeedResponse,
  type DatePreset,
  type RegistrationGranularity,
  type SuperAdminOverviewResponse,
} from '@/lib/admin-dashboard';

function PendingRow({
  label,
  count,
  href,
}: {
  label: string;
  count: number | undefined;
  href: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm transition hover:bg-slate-50"
      >
        <span className="font-medium text-slate-700">{label}</span>
        <span
          className={cx(
            'rounded-full px-2.5 py-0.5 text-xs font-bold',
            (count ?? 0) > 0 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600',
          )}
        >
          {count ?? '…'}
        </span>
      </Link>
    </li>
  );
}

function AcademicMetric({ label, value, note }: { label: string; value: number | undefined; note?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-slate-900">{value ?? '…'}</div>
      {note && <div className="mt-0.5 text-[11px] text-slate-500">{note}</div>}
    </div>
  );
}

export function SuperAdminDashboard() {
  const initialRange = useMemo(() => dateRangeForPreset('30d'), []);
  const [preset, setPreset] = useState<DatePreset>('30d');
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [granularity, setGranularity] = useState<RegistrationGranularity>('daily');
  const [activityCategory, setActivityCategory] = useState<ActivityCategory>('all');
  const [activityPage, setActivityPage] = useState(1);

  const timezone = useMemo(
    () => (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC'),
    [],
  );

  const overviewPath = useMemo(
    () => buildOverviewQuery({ startDate, endDate, granularity, timezone }),
    [startDate, endDate, granularity, timezone],
  );
  const activityPath = useMemo(
    () => buildActivityQuery({ page: activityPage, limit: 8, category: activityCategory }),
    [activityPage, activityCategory],
  );

  const overviewQuery = useApi<SuperAdminOverviewResponse>(overviewPath, { keepPrevious: true });
  const activityQuery = useApi<ActivityFeedResponse>(activityPath, { keepPrevious: true });

  const applyPreset = (nextPreset: Exclude<DatePreset, 'custom'>) => {
    const range = dateRangeForPreset(nextPreset);
    setPreset(nextPreset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const data = overviewQuery.data;
  const maxBucketTotal = useMemo(() => {
    const series = data?.registrations.series ?? [];
    return Math.max(1, ...series.map((s) => s.total));
  }, [data?.registrations.series]);

  return (
    <div className="space-y-5">
      {overviewQuery.isError && (
        <ErrorState
          message={overviewQuery.error.message}
          onRetry={() => void overviewQuery.refetch()}
        />
      )}

      {/* Overview Statistics Cards */}
      <section aria-label="Platform overview metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard icon={GraduationCap} label="Total Students" href="/admin/students" value={figure(overviewQuery, (d) => d.overview.totalStudents)} />
        <StatCard icon={Users} label="Active Students" href="/admin/students" value={figure(overviewQuery, (d) => d.overview.activeStudents)} />
        <StatCard icon={UserCheck} label="Total Tutors" href="/admin/tutors" value={figure(overviewQuery, (d) => d.overview.totalTutors)} />
        <StatCard icon={ShieldCheck} label="Approved Tutors" href="/admin/tutors" value={figure(overviewQuery, (d) => d.overview.approvedTutors)} />
        <StatCard icon={ShieldAlert} label="Pending Tutor Verification" href="/admin/users?tab=verification" value={figure(overviewQuery, (d) => d.overview.pendingTutorVerification)} />
        <StatCard icon={BookOpen} label="Total Courses" href="/admin/courses" value={figure(overviewQuery, (d) => d.overview.totalCourses)} />
        <StatCard icon={CheckCircle2} label="Published Courses" href="/admin/courses" value={figure(overviewQuery, (d) => d.overview.publishedCourses)} />
        <StatCard icon={Video} label="Total Classes" href="/admin/classes" value={figure(overviewQuery, (d) => d.overview.totalClasses)} />
        <StatCard icon={CalendarClock} label="Upcoming Classes" href="/admin/classes" value={figure(overviewQuery, (d) => d.overview.upcomingClasses)} />
        <StatCard icon={FileCheck2} label="Completed Classes" href="/admin/classes" value={figure(overviewQuery, (d) => d.overview.completedClasses)} />
      </section>

      {/* Registration Analytics */}
      <Card
        title="Registration Analytics"
        action={
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Granularity">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={cx(
                  'min-h-9 rounded-lg px-2.5 text-xs font-semibold capitalize transition',
                  granularity === g ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                )}
              >
                {g}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['7d', 'Last 7 days'],
              ['30d', 'Last 30 days'],
              ['90d', 'Last 90 days'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={cx(
                  'min-h-9 rounded-lg px-3 text-xs font-semibold transition',
                  preset === key ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 font-medium text-slate-600">
              From
              <input
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => {
                  setPreset('custom');
                  setStartDate(e.target.value);
                }}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 font-medium text-slate-600">
              To
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => {
                  setPreset('custom');
                  setEndDate(e.target.value);
                }}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              />
            </label>
          </div>
        </div>

        {!data && overviewQuery.isLoading ? (
          <LoadingState label="Loading registration trends…" />
        ) : !data?.registrations.series.length ? (
          <EmptyState title="No registrations in selected period">
            Try widening the date range or switching between daily, weekly, and monthly views.
          </EmptyState>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="size-2.5 rounded-sm bg-blue-600" aria-hidden />
                Students: {data.registrations.totals.students}
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="size-2.5 rounded-sm bg-emerald-600" aria-hidden />
                Tutors: {data.registrations.totals.tutors}
              </span>
              <span className="ms-auto text-slate-500">
                Total in range: <strong>{data.registrations.totals.combined}</strong> ({data.registrations.timezone})
              </span>
            </div>

            <div className="flex h-44 items-end gap-1.5 overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/60 p-3" role="img" aria-label="Registration trend chart">
              {data.registrations.series.map((point) => {
                const studentPct = Math.round((point.students / maxBucketTotal) * 100);
                const tutorPct = Math.round((point.tutors / maxBucketTotal) * 100);
                return (
                  <div key={point.bucket} className="flex min-w-10 flex-1 flex-col items-center gap-1">
                    <div className="text-[10px] font-semibold text-slate-600">{point.total}</div>
                    <div className="flex h-28 w-full max-w-8 flex-col justify-end overflow-hidden rounded-t-md bg-slate-200/70">
                      {point.tutors > 0 && (
                        <div
                          className="w-full bg-emerald-600"
                          style={{ height: `${Math.max(4, tutorPct)}%` }}
                          title={`${point.bucket}: ${point.tutors} tutors`}
                        />
                      )}
                      {point.students > 0 && (
                        <div
                          className="w-full bg-blue-600"
                          style={{ height: `${Math.max(4, studentPct)}%` }}
                          title={`${point.bucket}: ${point.students} students`}
                        />
                      )}
                    </div>
                    <div className="max-w-14 truncate text-[10px] text-slate-500" title={point.bucket}>
                      {point.bucket}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* Academic Analytics & Pending Actions */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Academic Analytics" action={<CardLink href="/admin/performance">Performance</CardLink>} className="xl:col-span-2">
          {!data && overviewQuery.isLoading ? (
            <LoadingState />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AcademicMetric label="Active Enrolments" value={data?.academic.courses.activeEnrolments} note={`${data?.academic.courses.draft ?? 0} draft courses`} />
              <AcademicMetric label="Completed Classes" value={data?.academic.classes.completed} note={`${data?.academic.classes.cancelled ?? 0} cancelled`} />
              <AcademicMetric label="Assignment Submissions" value={data?.academic.assignments.totalSubmissions} note={`${data?.academic.assignments.pendingEvaluations ?? 0} pending evaluation`} />
              <AcademicMetric label="Published Evaluations" value={data?.academic.assignments.publishedEvaluations} />
              <AcademicMetric label="Total Examinations" value={data?.academic.examinations.totalExams} />
              <AcademicMetric label="Exam Attempts" value={data?.academic.examinations.totalAttempts} note={`${data?.academic.examinations.submittedAttempts ?? 0} submitted`} />
              <AcademicMetric label="Published Exam Results" value={data?.academic.examinations.publishedResults} />
              <AcademicMetric label="Published Courses" value={data?.academic.courses.published} note={`of ${data?.academic.courses.total ?? 0} total`} />
            </div>
          )}
        </Card>

        <Card title="Pending Actions" action={<CardLink href="/admin/users">Manage queues</CardLink>}>
          <ul className="space-y-2">
            <PendingRow label="Tutor verification requests" count={data?.pendingActions.tutorVerification} href="/admin/users?tab=verification" />
            <PendingRow label="Pending content approvals" count={data?.pendingActions.contentReviews} href="/admin/content" />
            <PendingRow label="Tutor service approvals" count={data?.pendingActions.tutorServices} href="/admin/users?tab=services" />
            <PendingRow label="Pending assignment evaluations" count={data?.pendingActions.pendingEvaluations} href="/admin/performance" />
            <PendingRow label="Account issues (inactive/suspended)" count={data?.pendingActions.accountIssues} href="/admin/users?group=deactivated" />
            <li className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                Support tickets
              </span>
              <span>Not connected yet</span>
            </li>
          </ul>
        </Card>
      </div>

      {/* Paginated Activity Feed */}
      <Card
        title="Platform Activity & Audit Feed"
        action={
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Activity filter">
            {([
              ['all', 'All'],
              ['authorization', 'Authorization'],
              ['authentication', 'Security'],
              ['content', 'Content'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActivityCategory(key);
                  setActivityPage(1);
                }}
                className={cx(
                  'min-h-8 rounded-lg px-2.5 text-xs font-semibold transition',
                  activityCategory === key ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        {activityQuery.isError ? (
          <ErrorState
            message={activityQuery.error.message}
            onRetry={() => void activityQuery.refetch()}
          />
        ) : !activityQuery.data && activityQuery.isLoading ? (
          <LoadingState label="Loading activity feed…" />
        ) : !activityQuery.data?.items.length ? (
          <EmptyState title="No recent activity">
            Administrative and security events will appear here as they occur.
          </EmptyState>
        ) : (
          <div className="space-y-3">
            <ul className="divide-y divide-slate-100">
              {activityQuery.data.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {item.category}
                      </span>
                      <span className="font-semibold text-slate-900">{item.summary}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      Actor: {item.actorLabel} · Resource: {item.resourceType}
                    </div>
                  </div>
                  <time dateTime={item.createdAt} className="text-xs text-slate-500">
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span>
                Page {activityQuery.data.page} of {activityQuery.data.totalPages} ({activityQuery.data.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={activityQuery.data.page <= 1}
                  onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={activityQuery.data.page >= activityQuery.data.totalPages}
                  onClick={() => setActivityPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
