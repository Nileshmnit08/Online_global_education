import { Suspense } from 'react';
import { MyClasses } from '@/components/classes/list';

export default function Page() {
  return <Suspense><MyClasses audience="student" /></Suspense>;
}
