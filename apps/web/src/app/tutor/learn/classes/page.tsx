import { Suspense } from 'react';
import { MyClasses } from '@/components/classes/list';

export default function TutorLearnClassesPage() {
  return (
    <Suspense>
      <MyClasses audience="student" />
    </Suspense>
  );
}
