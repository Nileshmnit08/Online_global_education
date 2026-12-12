'use client';

import { useParams } from 'next/navigation';
import { EnrolledStudentTable } from '@/components/tutor/course/overview';

export default function CourseStudentsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <EnrolledStudentTable courseId={courseId} />;
}

