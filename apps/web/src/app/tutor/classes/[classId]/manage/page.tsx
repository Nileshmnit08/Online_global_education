'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { ClassDetail } from '@/components/classes/detail';

export default function Page() {
  const { classId } = useParams<{ classId: string }>();
  return <Suspense><ClassDetail audience="tutor" id={classId} /></Suspense>;
}
