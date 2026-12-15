'use client';

import { useQuery } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Card, EmptyState, ErrorState, LoadingState } from './ui';

// GET /courses/catalogue and /discovery/tutors/search are public endpoints.
interface Course {
  id: string; courseName: string; shortDescription: string | null; difficultyLevel: string;
  languageCode: string; subjectName: string | null; moduleCount: number;
}
interface Tutor {
  tutorId: string; displayName: string; headline: string | null; experienceYears: number;
  verified: boolean; languages: string[]; seoSlug?: string;
}

const grid = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

export function CourseGrid({ limit = 24 }: { limit?: number }) {
  const q = useQuery({ queryKey: ['catalogue', limit], queryFn: () => api<{ items: Course[] }>(`/courses/catalogue?limit=${limit}`) });
  if (q.isError) return <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState label="Loading courses" />;
  if (!q.data.items.length) return <EmptyState title="No courses published yet">Published courses will appear here.</EmptyState>;
  return (
    <ul className={grid}>
      {q.data.items.map((c) => (
        <li key={c.id}>
          <Card className="h-full">
            <BookOpen className="mb-2 size-6 text-blue-700" aria-hidden />
            <h3 className="font-bold">{c.courseName}</h3>
            <p className="mt-1 text-sm text-slate-600">{c.shortDescription}</p>
            <p className="mt-2 text-xs text-slate-500">
              {[c.subjectName, c.difficultyLevel, c.languageCode?.toUpperCase(), `${c.moduleCount} modules`].filter(Boolean).join(' · ')}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function TutorGrid() {
  const q = useQuery({ queryKey: ['tutors'], queryFn: () => api<{ tutors: Tutor[] }>('/discovery/tutors/search?limit=24') });
  if (q.isError) return <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState label="Loading tutors" />;
  if (!q.data.tutors.length) return <EmptyState title="No tutor profiles published yet">Profiles appear after verification and publication.</EmptyState>;
  return (
    <ul className={grid}>
      {q.data.tutors.map((t) => (
        <li key={t.tutorId}>
          <Card className="h-full">
            <h3 className="break-words font-bold"><Link href={`/tutors/${encodeURIComponent(t.seoSlug ?? t.tutorId)}`} className="text-blue-700 underline">{t.displayName}</Link></h3>
            <p className="text-sm text-slate-600">{t.headline}</p>
            <p className="mt-2 text-xs text-slate-500">
              {[t.verified && 'Verified', `${t.experienceYears} years’ experience`, t.languages.join(', ')].filter(Boolean).join(' · ')}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}
