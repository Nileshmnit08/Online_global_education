'use client';

import {
  useAssignments, useCourseEnrolments, useCourseName, useLearningHistory, usePlannerActivity,
} from '@/hooks/student';
import { formatWhen, recentActivity } from '@/lib/student';
import { Card, EmptyState, ErrorState, LoadingState } from '../ui';

export function RecentActivity() {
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
    // A cancelled course has left the learning list; the enrolment record still has its title.
    (id) => courseName(id) ?? enrolments.data?.find((e) => e.courseId === id)?.course?.title ?? 'a course',
  );
  const retry = () => failed.forEach((q) => void q.refetch());

  return (
    <Card title="Recent Activity">
      {loading ? <LoadingState /> : (
        <>
          {failed.length > 0 && <ErrorState message="Some activity could not be loaded." onRetry={retry} />}
          {items.length ? (
            <ul className="divide-y divide-slate-100">
              {items.map((x) => (
                <li key={x.id} className="py-2">
                  <p className="text-sm font-semibold wrap-anywhere">{x.title}</p>
                  <p className="text-xs text-slate-500">{formatWhen(x.occurredAt)}</p>
                </li>
              ))}
            </ul>
          ) : failed.length === 0 && <EmptyState title="No activity yet" />}
        </>
      )}
    </Card>
  );
}
