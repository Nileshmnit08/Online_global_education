'use client';

import { useParams } from 'next/navigation';
import { TutorStudentProfile } from '@/components/tutor/students/detail';

export default function Page() {
  const { studentId } = useParams<{ studentId: string }>();
  return <TutorStudentProfile studentId={studentId} />;
}
