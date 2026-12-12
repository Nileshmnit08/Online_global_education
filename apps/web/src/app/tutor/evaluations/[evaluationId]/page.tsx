'use client';

import { useParams } from 'next/navigation';
import { EvaluationDetail } from '@/components/tutor/evaluation/history';

export default function TutorEvaluationPage() {
  const { evaluationId } = useParams<{ evaluationId: string }>();
  return <EvaluationDetail evaluationId={evaluationId} />;
}
