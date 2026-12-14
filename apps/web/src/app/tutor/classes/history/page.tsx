import { Suspense } from 'react';
import { TutorClasses } from '@/components/classes/tutor';

export default function Page() {
  return <Suspense><TutorClasses initial="completed" /></Suspense>;
}
