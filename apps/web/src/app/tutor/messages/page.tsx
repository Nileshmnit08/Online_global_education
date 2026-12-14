import { Suspense } from 'react';
import { TutorCommunications } from '@/components/communications/tutor';

export default function Page() {
  return (
    <Suspense>
      <TutorCommunications />
    </Suspense>
  );
}