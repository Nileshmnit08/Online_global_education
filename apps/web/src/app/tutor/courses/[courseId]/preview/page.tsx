'use client';

import { useParams } from 'next/navigation';
import { CoursePreview } from '@/components/tutor/course/overview';

export default function CoursePreviewPage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <CoursePreview courseId={courseId} />;
}

