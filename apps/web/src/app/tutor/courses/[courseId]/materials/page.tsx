'use client';

import { useParams } from 'next/navigation';
import { TeachingMaterialList } from '@/components/tutor/course/materials';

export default function CourseMaterialsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <TeachingMaterialList courseId={courseId} />;
}

