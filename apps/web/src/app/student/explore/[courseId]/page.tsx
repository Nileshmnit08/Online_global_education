'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { ExploreDetails } from '@/components/discovery/details';
import { LoadingState } from '@/components/ui';

export default function ExploreCoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <Suspense fallback={<LoadingState label="Loading course" />}><ExploreDetails courseId={courseId} /></Suspense>;
}
