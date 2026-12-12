'use client';

import { useParams } from 'next/navigation';
import { StudentProgressPage } from '@/components/tutor/students/detail';

export default function Page() {
  const { studentId } = useParams<{ studentId: string }>();
  return <StudentProgressPage studentId={studentId} />;
}
