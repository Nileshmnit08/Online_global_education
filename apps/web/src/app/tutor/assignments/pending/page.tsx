'use client';

import Link from 'next/link';
import { PendingAssignmentList } from '@/components/tutor/evaluation/dashboard';

export default function PendingEvaluationsPage() {
  return (
    <>
      <Link href="/tutor/assignments" className="text-sm font-semibold text-(--accent) underline">All assignments</Link>
      <PendingAssignmentList />
    </>
  );
}
