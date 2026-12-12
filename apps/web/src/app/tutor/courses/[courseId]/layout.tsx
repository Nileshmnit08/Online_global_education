'use client';

import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { CourseGate } from '@/components/tutor/course/shared';

export default function CourseLayout({ children }: { children: ReactNode }) {
  const { courseId } = useParams<{ courseId: string }>();
  return <CourseGate courseId={courseId}>{children}</CourseGate>;
}
