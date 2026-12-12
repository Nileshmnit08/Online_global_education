'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Button } from '../ui';

/** Asks the API where this student left off, then opens that lesson. */
export function ContinueButton({ courseId, label, variant = 'accent' }: { courseId: string; label: string; variant?: 'accent' | 'outline' }) {
  const router = useRouter();
  const resume = useMutation({
    mutationFn: () => api<{ resumeLesson: { id: string } | null }>(`/learning/courses/${encodeURIComponent(courseId)}/continue`),
    onSuccess: ({ resumeLesson }) => resumeLesson && router.push(`/student/learning/${resumeLesson.id}`),
  });
  const problem = resume.error?.message ?? (resume.data && !resume.data.resumeLesson ? 'This course has no lessons yet.' : null);
  return (
    <div>
      <Button variant={variant} busy={resume.isPending} onClick={() => resume.mutate()}>{label}</Button>
      {problem && <p role="alert" className="mt-1 text-xs text-red-600">{problem}</p>}
    </div>
  );
}
