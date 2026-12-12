'use client';

import { useParams } from 'next/navigation';
import { EvaluationForm } from '@/components/tutor/evaluation/form';

export default function TutorEvaluatePage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  return <EvaluationForm submissionId={submissionId} />;
}
