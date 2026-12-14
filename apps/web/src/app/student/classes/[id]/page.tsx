'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { ClassDetail } from '@/components/classes/detail';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <Suspense><ClassDetail audience="student" id={id} /></Suspense>;
}
