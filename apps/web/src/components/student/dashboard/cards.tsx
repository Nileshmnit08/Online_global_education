'use client';

import { BarChart3, CalendarCheck, ClipboardList, Info, ListChecks, Video, MapPin, Clock, AlertCircle, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { DashCard } from '@/components/parent/dashboard';
import { Query, useApi } from '@/components/query';
import { cx, EmptyState, ErrorState, Progress, StaleBanner } from '@/components/ui';
import { JoinLink } from '@/components/classes/shared';
import { Badge } from '@/components/student/badge';
import { useTutorNames } from '@/hooks/discovery';
import {
  useAssignments, useCourseName, useCourseEnrolments, useCourseSubjects, useExaminations, useLearningCourses, useLearningHistory, usePlannerActivity,
} from '@/hooks/student';
import { API_BASE, type ClassPage, dateTimeRange, timeLabel, viewerZone } from '@/lib/classes';
import { formatWhen, lessonProgress, recentActivity } from '@/lib/student';
import {
  activityIcon, type AttendanceTotals, attendancePercent, RING_RADIUS, ringDash, subjectHref, subjectIcon, subjectRows, workItems,
} from '@/lib/studentDashboard';
import { myAttendancePath, type MyAttendance } from '@/components/analytics/my-attendance';

const ViewAll = ({ href, label = 'View All' }: { href: string; label?: string }) => (
  <Link href={href} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:underline">
    {label} <span aria-hidden className="ms-1">→</span>
  </Link>
);

/** Tailored card skeletons to match each card layout and prevent layout shift. */
function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="min-h-24 space-y-3 py-1">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="size-10 shrink-0 animate-pulse rounded-xl bg-blue-50" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-3/5 animate-pulse rounded bg-slate-100" />
            <div className="h-2.5 w-4/5 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

function CoursesSkeleton() {
  return (
    <div role="status" className="min-h-28 space-y-2 py-1">
      <span className="sr-only">Loading…</span>
      <div className="h-3.5 w-36 animate-pulse rounded bg-slate-100" />
      <div className="grid gap-2 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-2 rounded-xl border border-blue-100/60 bg-blue-50/30 p-3">
            <div className="size-5 animate-pulse rounded bg-blue-100" />
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-100" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

function AttendanceSkeleton() {
  return (
    <div role="status" className="flex min-h-32 flex-wrap items-center gap-4 py-1">
      <span className="sr-only">Loading…</span>
      <div className="size-32 shrink-0 animate-pulse rounded-full border-8 border-blue-100 bg-blue-50/40" />
      <div className="min-w-[10rem] flex-1 space-y-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-3.5 animate-pulse rounded bg-slate-100" />
        ))}
      </div>
    </div>
  );
}

/** The row of a list: an icon tile and the text beside it. */
function Tile({ icon: Icon }: { icon: LucideIcon }) {
  return <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="size-5" /></span>;
}

// ---------------------------------------------------------------- Academic progress

export function AcademicProgressCard() {
  const courses = useLearningCourses();
  const subjects = useCourseSubjects((courses.data ?? []).map((c) => c.courseId));
  return (
    <DashCard title="Academic Progress" icon={BarChart3} open={{ href: '/student/progress', hint: 'Opens your learning progress.' }} action={<ViewAll href="/student/progress" label="Details" />}>
      {courses.data ? (
        (() => {
          const rows = subjectRows(courses.data, subjects.subjectOf);
          const overall = lessonProgress(courses.data);
          const hasError = courses.isError || subjects.failed.length > 0;
          const retryAll = () => {
            if (courses.isError) void courses.refetch();
            subjects.failed.forEach((q) => void q.refetch());
          };
          if (!rows.length && subjects.loading) return <ListSkeleton rows={3} />;
          if (!rows.length && hasError) {
            return <ErrorState error={courses.error ?? subjects.failed[0]?.error} onRetry={retryAll} isRetrying={courses.isFetching} />;
          }
          if (!rows.length) return <EmptyState title="No subject progress yet">Progress appears here once you start lessons in a course.</EmptyState>;
          return (
            <div className="space-y-3">
              {hasError && <StaleBanner onRefresh={retryAll} isRefreshing={courses.isFetching} />}
              <ul className="space-y-3">
                {rows.map((r) => {
                  const Icon = subjectIcon(r.subject);
                  return (
                    <li key={r.subject} className="flex items-center gap-3">
                      <Tile icon={Icon} />
                      <div className="min-w-0 flex-1">
                        <Link href={subjectHref(r)} className="block truncate text-sm font-semibold text-slate-800 hover:underline" aria-label={`${r.subject}: ${r.completed} of ${r.total} lessons completed. Open`}>
                          {r.subject}
                        </Link>
                        <Progress value={r.percentage} label={`${r.subject} progress`} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              {overall && <p className="text-xs text-slate-600">Overall: <strong>{overall.percentage}%</strong> · {overall.completed} of {overall.total} lessons completed</p>}
            </div>
          );
        })()
      ) : courses.isError ? (
        <ErrorState error={courses.error} onRetry={() => void courses.refetch()} isRetrying={courses.isFetching} />
      ) : (
        <ListSkeleton rows={3} />
      )}
    </DashCard>
  );
}

// ---------------------------------------------------------------- Upcoming classes

export function UpcomingClassesCard() {
  // The server returns only scheduled classes that have not ended, for this student; joining is decided by it too.
  const upcoming = useApi<ClassPage>(`${API_BASE.student}?tab=upcoming&limit=3&timezone=${encodeURIComponent(viewerZone())}`, { refetchOnMount: 'always' });
  return (
    <DashCard title="Upcoming Classes" icon={Video} open={{ href: '/student/classes?tab=upcoming', hint: 'Opens your upcoming classes.' }} action={<ViewAll href="/student/classes?tab=upcoming" />}>
      <Query query={upcoming} loading={<ListSkeleton rows={2} />}>
        {(page) =>
          !page.items.length ? (
            <EmptyState title="No upcoming classes">Classes you book or are added to appear here.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {page.items.map((c) => (
                <li key={c.id} className="rounded-xl bg-blue-50/60 p-3">
                  <div className="flex items-start gap-3">
                    <Tile icon={c.deliveryFormat === 'OFFLINE' ? MapPin : Video} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/student/classes/${c.id}`} className="block text-sm font-bold wrap-anywhere text-slate-900 hover:underline">{c.title}</Link>
                      <p className="text-xs text-slate-600">{[c.courseTitle, c.deliveryFormat === 'OFFLINE' ? 'In person' : 'Online'].filter(Boolean).join(' • ')}</p>
                      <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                        <Clock className="size-3.5" aria-hidden />
                        {dateTimeRange(c.startAt, c.endAt).replace(/ \(.*\)$/, '')}
                      </p>
                      <span className="sr-only">{timeLabel(c.startAt)} to {timeLabel(c.endAt)}</span>
                    </div>
                  </div>
                  {c.canJoin && c.meetingUrl && <div className="mt-2"><JoinLink item={c} /></div>}
                </li>
              ))}
            </ul>
          )
        }
      </Query>
    </DashCard>
  );
}

// ---------------------------------------------------------------- Recent activity

export function RecentActivityCard() {
  const lessons = useLearningHistory();
  const planner = usePlannerActivity();
  const assignments = useAssignments();
  const enrolments = useCourseEnrolments();
  const courseName = useCourseName();
  const sources = [lessons, planner, assignments, enrolments];
  const loading = sources.some((q) => q.data === undefined && !q.isError);
  const failed = sources.filter((q) => q.isError);
  const items = recentActivity(
    { lessons: lessons.data, planner: planner.data?.events, assignments: assignments.data, enrolments: enrolments.data },
    (id) => courseName(id) ?? enrolments.data?.find((e) => e.courseId === id)?.course?.title ?? 'a course',
    4,
  );
  const isRetrying = failed.some((q) => q.isFetching);
  const retryFailed = () => failed.forEach((q) => void q.refetch());
  return (
    <DashCard title="Recent Activity" icon={ListChecks}>
      {loading && items.length === 0 ? (
        <ListSkeleton rows={3} />
      ) : (
        <>
          {failed.length > 0 && items.length > 0 && <StaleBanner onRefresh={retryFailed} isRefreshing={isRetrying} />}
          {failed.length > 0 && items.length === 0 && (
            <ErrorState error={failed[0].error} onRetry={retryFailed} isRetrying={isRetrying} />
          )}
          {items.length ? (
            <ul className="divide-y divide-slate-100">
              {items.map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2">
                  <Tile icon={activityIcon(x.id)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold wrap-anywhere text-slate-800">{x.title}</p>
                    <p className="text-xs text-slate-500">{formatWhen(x.occurredAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : failed.length === 0 && <EmptyState title="No activity yet">Lessons you start and work you submit appear here.</EmptyState>}
        </>
      )}
    </DashCard>
  );
}

// ---------------------------------------------------------------- Learning information

export function EnrolledCoursesCard() {
  const courses = useLearningCourses();
  const tutorNames = useTutorNames();
  const { metaOf } = useCourseSubjects((courses.data ?? []).map((c) => c.courseId));
  return (
    <DashCard
      title="Learning Information"
      icon={Info}
      open={{ href: '/student/courses', hint: 'Opens your enrolled courses.' }}
      action={<ViewAll href="/student/courses" label="My Courses" />}
    >
      <Query query={courses} loading={<CoursesSkeleton />}>
        {(list) =>
          !list.length ? (
            <EmptyState title="No courses enrolled yet">
              <p className="mb-2">Your courses appear here after enrolment.</p>
              <Link href="/student/explore" className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">Browse the catalogue</Link>
            </EmptyState>
          ) : (
            <>
              <p className="mb-2 text-sm font-semibold text-slate-700">Enrolled Courses ({list.length})</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {list.slice(0, 4).map((c) => {
                  const meta = metaOf(c.courseId);
                  const Icon = subjectIcon(meta?.subjectName ?? c.courseName);
                  const tutor = tutorNames(c.courseId);
                  return (
                    <li key={c.courseId} className="min-w-0 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
                      <Icon className="mb-1 size-5 text-blue-700" aria-hidden />
                      <Link href={`/student/courses/${c.courseId}`} className="block text-sm font-bold wrap-anywhere text-slate-900 hover:underline">{c.courseName}</Link>
                      <p className="text-xs wrap-anywhere text-slate-600">{[meta?.subjectName, meta?.educationLevelName].filter(Boolean).join(' • ') || 'Subject not set'}</p>
                      {tutor && tutor !== 'Not listed' && <p className="text-xs wrap-anywhere text-slate-600">Tutor: {tutor}</p>}
                      {c.totalRequiredLessons > 0 && <div className="mt-1"><Progress value={c.progressPercentage} label={`${c.courseName} progress`} /></div>}
                    </li>
                  );
                })}
              </ul>
              {list.length > 4 && <p className="mt-2 text-xs text-slate-600">Showing 4 of {list.length}.</p>}
            </>
          )
        }
      </Query>
    </DashCard>
  );
}

// ---------------------------------------------------------------- Assignments & exams

const TONE_ICON = { Assignment: ClipboardList, Exam: CalendarCheck } as const;

export function AssignmentsExamsCard() {
  const assignments = useAssignments();
  const exams = useExaminations();
  const courseName = useCourseName();
  const failed = [assignments, exams].filter((q) => q.isError);
  const loading = [assignments, exams].some((q) => q.data === undefined && !q.isError);
  const items = workItems(assignments.data ?? [], exams.data ?? []).slice(0, 4);
  const isRetrying = failed.some((q) => q.isFetching);
  const retryFailed = () => failed.forEach((q) => void q.refetch());
  return (
    <DashCard title="Assignments & Exams" icon={ClipboardList} open={{ href: '/student/assignments', hint: 'Opens your assignments.' }} action={<ViewAll href="/student/assignments" />}>
      {loading && items.length === 0 ? (
        <ListSkeleton rows={3} />
      ) : (
        <>
          {failed.length > 0 && items.length > 0 && <StaleBanner onRefresh={retryFailed} isRefreshing={isRetrying} />}
          {failed.length > 0 && items.length === 0 && (
            <ErrorState error={failed[0].error} onRetry={retryFailed} isRetrying={isRetrying} />
          )}
          {items.length ? (
            <ul className="divide-y divide-slate-100">
              {items.map((w) => {
                const Icon = TONE_ICON[w.kind];
                return (
                  <li key={w.id} className="flex items-center gap-3 py-2">
                    <Tile icon={Icon} />
                    <div className="min-w-0 flex-1">
                      <Link href={w.href} className="block text-sm font-bold wrap-anywhere text-slate-900 hover:underline">{w.title}</Link>
                      <p className="text-xs wrap-anywhere text-slate-600">{[courseName(w.courseId), w.kind].filter(Boolean).join(' • ')}</p>
                      <p className="text-xs text-slate-500">{formatWhen(w.at)}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', w.urgency.overdue ? 'bg-red-50 text-red-800' : w.urgency.urgent ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-700')}>
                        {w.urgency.urgent && <AlertCircle className="size-3" aria-hidden />}
                        {w.urgency.label}
                      </span>
                      {w.status.label !== w.urgency.label && <Badge {...w.status} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : failed.length === 0 && <EmptyState title="Nothing pending">No assignments to hand in and no upcoming examinations.</EmptyState>}
        </>
      )}
    </DashCard>
  );
}

// ---------------------------------------------------------------- Attendance

/** A ring for the percentage. The text inside and the list beside it carry the same numbers. */
function Ring({ percent }: { percent: number }) {
  return (
    <div className="relative size-32 shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden focusable="false">
        <circle cx="60" cy="60" r={RING_RADIUS} fill="none" stroke="#dbeafe" strokeWidth="10" />
        <circle cx="60" cy="60" r={RING_RADIUS} fill="none" stroke="#2563eb" strokeWidth="10" strokeLinecap="round" strokeDasharray={ringDash(percent)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-slate-900">{percent}%</span>
        <span className="text-[11px] font-semibold text-slate-600">Attendance</span>
      </div>
    </div>
  );
}

export function AttendanceSummaryCard() {
  // The student comes from the token; page 1 of 1 row, because only the summary is shown.
  const attendance = useApi<MyAttendance>(myAttendancePath(1, 1));
  return (
    <DashCard title="Attendance" icon={CalendarCheck} open={{ href: '/student/analytics/attendance', hint: 'Opens your attendance.' }} action={<ViewAll href="/student/analytics/attendance" label="Details" />}>
      <Query query={attendance} loading={<AttendanceSkeleton />}>
        {({ summary }) => {
          const percent = attendancePercent(summary as AttendanceTotals);
          if (percent === null) return <EmptyState title="No classes marked yet">Your attendance appears once a tutor marks the register for one of your classes.</EmptyState>;
          const rows: [string, number][] = [['Total classes', summary.totalSessions], ['Present', summary.present], ['Late', summary.late], ['Excused', summary.excused], ['Absent', summary.absent]];
          return (
            <div className="flex flex-wrap items-center gap-4">
              <div role="img" aria-label={`Attendance ${percent} percent: ${summary.present + summary.late} of ${summary.totalSessions} marked classes attended`}>
                <Ring percent={percent} />
              </div>
              <dl className="min-w-[10rem] flex-1 text-sm">
                {rows.map(([term, value]) => (
                  <div key={term} className="flex justify-between gap-3 border-b border-slate-100 py-1 last:border-0">
                    <dt className="text-slate-600">{term}</dt>
                    <dd className="font-bold text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        }}
      </Query>
    </DashCard>
  );
}

