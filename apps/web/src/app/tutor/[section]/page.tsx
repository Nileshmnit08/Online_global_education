'use client';

import { notFound, useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { TutorReputationAndReviews } from '@public/reviews/TutorReputationAndReviews';
import { TutorOnboardingPortal } from '@public/tutors/TutorOnboardingPortal';
import { ProfileSection } from '@/components/sections/profile';
import { TutorReady } from '@/components/sections/tutor-ready';
import { TutorStudentProgress } from '@/components/tutor/progress';
import { ComingSoon } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function TutorSection() {
  const { section } = useParams<{ section: string }>();
  const { token } = useSession();
  const sections: Record<string, () => ReactNode> = {
    progress: () => <TutorStudentProgress />,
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
