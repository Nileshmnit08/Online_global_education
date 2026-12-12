'use client';

import { useParams } from 'next/navigation';
import { AssignmentSubmissions } from '@/components/tutor/evaluation/dashboard';

export default function TutorAssignmentPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  return <AssignmentSubmissions assignmentId={assignmentId} />;
}
