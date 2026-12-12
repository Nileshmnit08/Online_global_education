'use client';

import { useParams } from 'next/navigation';
import { TutorCourseDetails } from '@/components/tutor/course/overview';

export default function CourseDetailsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <TutorCourseDetails courseId={courseId} />;
}

