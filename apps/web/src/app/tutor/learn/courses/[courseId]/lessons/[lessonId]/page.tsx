'use client';

import { useParams } from 'next/navigation';
import { LessonPlayer } from '@/components/course/LessonPlayer';

export default function TutorLearnLessonPage() {
  const { lessonId } = useParams<{ courseId: string; lessonId: string }>();
  return <LessonPlayer lessonId={lessonId} />;
}
