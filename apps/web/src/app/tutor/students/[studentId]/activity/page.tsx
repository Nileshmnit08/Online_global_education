'use client';

import { useParams } from 'next/navigation';
import { StudentActivityPage } from '@/components/tutor/students/detail';

export default function Page() {
  const { studentId } = useParams<{ studentId: string }>();
  return <StudentActivityPage studentId={studentId} />;
}
