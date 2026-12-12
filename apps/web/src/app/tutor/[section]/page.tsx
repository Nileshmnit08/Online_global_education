'use client';

import { notFound, useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { TutorReputationAndReviews } from '@public/reviews/TutorReputationAndReviews';
import { TutorOnboardingPortal } from '@public/tutors/TutorOnboardingPortal';
import { Query, useApi } from '@/components/query';
import { ProfileSection } from '@/components/sections/profile';
import { TutorReady } from '@/components/sections/tutor-ready';
import { Card, ComingSoon, EmptyState, Table, Unavailable } from '@/components/ui';
import { useSession } from '@/lib/session';

function StudentProgress() {
  const learners = useApi<{ studentId: string; overallCategory: string | null; overallPerformanceScore: number | null; courseCompletionPercentage: number | null }[]>('/analytics/tutors/me/students');
  return (
    <Card title="My students">
      <Query query={learners}>
        {(l) => l.length ? (
          <Table
            head={['Student', 'Category', 'Performance', 'Completion']}
            rows={l.map((s) => [s.studentId.slice(0, 8), s.overallCategory ?? 'Not enough data', s.overallPerformanceScore ?? '—', s.courseCompletionPercentage === null ? '—' : `${s.courseCompletionPercentage}%`])}
          />
        ) : <EmptyState title="No students linked to you yet" />}
      </Query>
    </Card>
  );
}


export default function TutorSection() {
  const { section } = useParams<{ section: string }>();
  const { token } = useSession();
  const sections: Record<string, () => ReactNode> = {
    progress: () => <StudentProgress />,
    reviews: () => <TutorReady>{(tutorId) => <TutorReputationAndReviews apiBaseUrl="" tutorId={tutorId} />}</TutorReady>,
    earnings: () => <ComingSoon title="Earnings are not available yet">Payments have not been built.</ComingSoon>,
    settings: () => (
      <>
        <ProfileSection />
        <TutorOnboardingPortal apiBaseUrl="" accessToken={token} />
      </>
    ),
  };
  const render = sections[section];
  if (!render) notFound();
  return <div className="embedded space-y-4">{render()}</div>;
}
