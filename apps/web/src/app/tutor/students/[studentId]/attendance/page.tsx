'use client';

import { useParams } from 'next/navigation';
import { StudentAttendancePage } from '@/components/tutor/students/detail';

export default function Page() {
  const { studentId } = useParams<{ studentId: string }>();
  return <StudentAttendancePage studentId={studentId} />;
}
