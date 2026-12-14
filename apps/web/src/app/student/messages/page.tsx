import { Suspense } from 'react';
import { Inbox } from '@/components/communications/inbox';

export default function Page() {
  return (
    <Suspense>
      <Inbox portal="student" />
    </Suspense>
  );
}