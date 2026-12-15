'use client';

import { useQuery } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { useT } from '@/i18n/client';
import { difficultyLabel } from '@/i18n/labels';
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

// Course names, descriptions and tutor profiles are shown as their authors wrote them: never translated.
export function CourseGrid({ limit = 24 }: { limit?: number }) {
  const t = useT();
  const q = useQuery({ queryKey: ['catalogue', limit], queryFn: () => api<{ items: Course[] }>(`/courses/catalogue?limit=${limit}`) });
  if (q.isError) return <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState label={t('catalogue.loadingCourses')} />;
  if (!q.data.items.length) return <EmptyState title={t('catalogue.nonePublished')}>{t('catalogue.noneYetHint')}</EmptyState>;
  return (
    <ul className={grid}>
      {q.data.items.map((c) => (
        <li key={c.id}>
          <Card className="h-full">
            <BookOpen className="mb-2 size-6 text-blue-700" aria-hidden />
            <h3 className="font-bold"><Link href={`/courses/${c.id}`} className="hover:underline">{c.courseName}</Link></h3>
            <p className="mt-1 text-sm text-slate-600">{c.shortDescription}</p>
            <p className="mt-2 text-xs text-slate-500">
              {[c.subjectName, difficultyLabel(t, c.difficultyLevel), c.languageCode?.toUpperCase(), t('catalogue.modules', { count: c.moduleCount })].filter(Boolean).join(' · ')}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function TutorGrid() {
  const t = useT();
  const q = useQuery({ queryKey: ['tutors'], queryFn: () => api<{ tutors: Tutor[] }>('/discovery/tutors/search?limit=24') });
  if (q.isError) return <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState label={t('tutors.loading')} />;
  if (!q.data.tutors.length) return <EmptyState title={t('tutors.none')}>{t('tutors.noneHint')}</EmptyState>;
  return (
    <ul className={grid}>
      {q.data.tutors.map((tutor) => (
        <li key={tutor.tutorId}>
          <Card className="h-full">
            <h3 className="break-words font-bold"><Link href={`/tutors/${encodeURIComponent(tutor.seoSlug ?? tutor.tutorId)}`} className="text-blue-700 underline">{tutor.displayName}</Link></h3>
            <p className="text-sm text-slate-600">{tutor.headline}</p>
            <p className="mt-2 text-xs text-slate-500">
              {[tutor.verified && t('common.verified'), t('tutors.experience', { count: tutor.experienceYears }), tutor.languages.join(', ')].filter(Boolean).join(' · ')}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}
