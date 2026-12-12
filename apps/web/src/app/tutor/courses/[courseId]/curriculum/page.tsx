'use client';

import { useParams } from 'next/navigation';
import { CurriculumTree } from '@/components/tutor/course/curriculum';

export default function CourseCurriculumPage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <CurriculumTree courseId={courseId} />;
}

