'use client';

import { useParams } from 'next/navigation';
import { StudentAssignmentsPage } from '@/components/tutor/students/detail';

export default function Page() {
  const { studentId } = useParams<{ studentId: string }>();
  return <StudentAssignmentsPage studentId={studentId} />;
}
