'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { TutorProfileCard, TutorProfileDetails } from '@/components/tutor/profile';
import { TutorVerificationCard } from '@/components/tutor/verification';

export default function TutorProfilePage() {
  return (
    <AccountFrame title="Tutor profile" path="/tutor/profile">
      <TutorProfileCard />
      <TutorVerificationCard />
      <TutorProfileDetails />
    </AccountFrame>
  );
}
