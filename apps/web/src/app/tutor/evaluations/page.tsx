'use client';

import Link from 'next/link';
import { EvaluationHistory } from '@/components/tutor/evaluation/history';

export default function TutorEvaluationsPage() {
  return (
    <>
      <Link href="/tutor/assignments" className="text-sm font-semibold text-(--accent) underline">All assignments</Link>
      <EvaluationHistory />
    </>
  );
}
