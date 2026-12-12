'use client';

import Link from 'next/link';
import { useCourseName, useExaminations } from '@/hooks/student';
import { examStatus, formatWhen, upcomingExams } from '@/lib/student';
import { Query } from '../query';
import { Card, CardLink, EmptyState } from '../ui';
import { Badge } from './badge';

export function UpcomingExams() {
  const exams = useExaminations();
  const courseName = useCourseName();
  return (
    <Card title="Upcoming Examinations" action={<CardLink href="/student/examinations" />}>
      <Query query={exams}>
        {(list) => {
          const upcoming = upcomingExams(list);
          return upcoming.length ? (
            <ul className="divide-y divide-slate-100">
              {upcoming.slice(0, 5).map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{e.title}</p>
                    <p className="text-xs text-slate-500">
                      {[courseName(e.courseId), formatWhen(e.startAt), `${e.durationMinutes} minutes`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Badge {...examStatus(e)} />
                  <Link href={`/student/examinations/${e.id}`} aria-label={`View details of ${e.title}`} className="flex min-h-11 items-center px-2 text-sm font-semibold text-(--accent)">
                    View
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No upcoming examinations" />;
        }}
      </Query>
    </Card>
  );
}
