'use client';

import { useParams } from 'next/navigation';
import { LessonPlayer } from '@/components/course/LessonPlayer';

export default function LearningPage() {
  const { contentId } = useParams<{ contentId: string }>();
  return <LessonPlayer lessonId={contentId} />;
}
