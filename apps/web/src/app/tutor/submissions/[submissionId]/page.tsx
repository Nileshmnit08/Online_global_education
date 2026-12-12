'use client';

import { useParams } from 'next/navigation';
import { SubmissionReview } from '@/components/tutor/evaluation/review';

export default function TutorSubmissionPage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  return <SubmissionReview submissionId={submissionId} />;
}
