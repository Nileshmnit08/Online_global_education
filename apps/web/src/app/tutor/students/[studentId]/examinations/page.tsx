'use client';

import { useParams } from 'next/navigation';
import { StudentExamsPage } from '@/components/tutor/students/detail';

export default function Page() {
  const { studentId } = useParams<{ studentId: string }>();
  return <StudentExamsPage studentId={studentId} />;
}
