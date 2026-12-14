'use client';

import { Award, BookCheck, CheckSquare, GraduationCap } from 'lucide-react';
import Link from 'next/link';
import { Query, useApi } from '@/components/query';
import { Card, EmptyState, StatCard } from '@/components/ui';
import { certificateDate, type Achievements } from '@/lib/certificates';

function Content({ data }: { data: Achievements }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={GraduationCap} label="Courses completed" value={data.coursesCompleted.length} />
        <StatCard icon={Award} label="Certificates earned" value={data.certificatesEarned} href="/student/certificates" />
        <StatCard icon={CheckSquare} label="Examinations passed" value={data.examinationsPassed.length} />
        <StatCard icon={BookCheck} label="Lessons completed" value={data.lessonsCompleted} />
      </div>
      <Card title="Courses completed">
        {data.coursesCompleted.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {data.coursesCompleted.map((c) => (
              <li key={c.courseId} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="min-w-0 break-words font-semibold">{c.title}</span>
                {c.completedAt && <span className="text-slate-600">{certificateDate(c.completedAt)}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No courses completed yet">A course is listed once all of its required lessons are complete.</EmptyState>
        )}
      </Card>
      <Card title="Examinations passed">
        {data.examinationsPassed.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {data.examinationsPassed.map((e) => (
              <li key={e.attemptId} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                <Link href={`/student/examinations/results/${e.attemptId}`} className="inline-flex min-h-11 min-w-0 items-center break-words font-semibold text-(--accent)">{e.title}</Link>
                <span className="text-slate-600">
                  Best: {e.marksObtained} / {e.totalMarks} ({e.percentage}%) · released {certificateDate(e.publishedAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No released passes yet">Passed examinations appear here once their results are released.</EmptyState>
        )}
      </Card>
    </>
  );
}

export default function AchievementsPage() {
  return <Query query={useApi<Achievements>('/students/me/achievements', { refetchOnMount: 'always' })}>{(data) => <Content data={data} />}</Query>;
}
