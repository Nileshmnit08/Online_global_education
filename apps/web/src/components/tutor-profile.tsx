'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { languageName, words, type CatalogueCourse, type Subject } from '@/lib/discovery';
import { Badge } from './student/badge';
import { Card, EmptyState, ErrorState, LoadingState } from './ui';

/** What the public profile endpoint sends. It never includes account or contact details. */
interface Profile {
  tutorId: string;
  displayName: string;
  headline: string | null;
  biography: string | null;
  verified: boolean;
  experienceYears: number | null;
  city: string | null;
  qualifications: { qualificationName: string; institutionName: string; completionYear: number | null }[];
  expertise: { subjectId: string }[];
  languages: { languageCode: string }[];
  publishedServices: { id: string; serviceTitle: string; serviceDescription: string | null; serviceType: string; teachingFormat: string }[];
}

const usePublic = <T,>(path: string | null) =>
  // A key of its own: the course pages cache some of these paths in a different shape.
  useQuery({ queryKey: ['tutor-profile', path], queryFn: () => api<T>(path!), enabled: !!path, networkMode: 'always' });

function Courses({ tutorId }: { tutorId: string }) {
  const courses = usePublic<{ items: CatalogueCourse[] }>(`/courses/catalogue?status=PUBLISHED&limit=50&tutorId=${encodeURIComponent(tutorId)}`);
  if (courses.isError) return <ErrorState message={courses.error.message} onRetry={() => void courses.refetch()} />;
  if (!courses.data) return <LoadingState label="Loading courses" />;
  if (!courses.data.items.length) return <EmptyState title="No published courses yet" />;
  return (
    <ul className="space-y-1">
      {courses.data.items.map((c) => (
        <li key={c.id} className="min-w-0">
          <Link href={`/courses/${c.id}`} className="inline-flex min-h-11 items-center break-words text-sm font-semibold text-blue-700 underline">{c.courseName}</Link>
          <span className="ml-2 text-xs text-slate-500">{[c.subjectName, words(c.difficultyLevel)].filter(Boolean).join(' · ')}</span>
        </li>
      ))}
    </ul>
  );
}

function Details({ tutor }: { tutor: Profile }) {
  const subjects = usePublic<{ items: Subject[] }>('/academic/subjects?limit=100');
  const expertise = [...new Set(tutor.expertise.map((e) => subjects.data?.items.find((s) => s.id === e.subjectId)?.name).filter(Boolean))];
  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-words text-2xl font-bold">{tutor.displayName}</h1>
          {tutor.verified && <Badge label="Verified" tone="good" />}
        </div>
        {tutor.headline && <p className="break-words text-sm text-slate-600">{tutor.headline}</p>}
        <p className="mt-1 text-xs text-slate-500">
          {[tutor.experienceYears ? `${tutor.experienceYears} years’ experience` : null, tutor.city,
            tutor.languages.length ? `Teaches in ${tutor.languages.map((l) => languageName(l.languageCode)).join(', ')}` : null].filter(Boolean).join(' · ')}
        </p>
        {tutor.biography && <p className="mt-3 whitespace-pre-line break-words text-sm text-slate-700">{tutor.biography}</p>}
      </Card>
      <Card title="Subject expertise">
        {expertise.length ? (
          <ul className="flex flex-wrap gap-2">{expertise.map((name) => <li key={name} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold">{name}</li>)}</ul>
        ) : <EmptyState title="No subjects listed" />}
      </Card>
      <Card title="Teaching services">
        {tutor.publishedServices.length ? (
          <ul className="space-y-3">
            {tutor.publishedServices.map((s) => (
              <li key={s.id} className="min-w-0 text-sm">
                <p className="break-words font-bold">{s.serviceTitle}</p>
                <p className="text-xs text-slate-500">{words(s.serviceType)} · {words(s.teachingFormat)}</p>
                {s.serviceDescription && <p className="break-words text-xs text-slate-600">{s.serviceDescription}</p>}
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No teaching services published" />}
      </Card>
      {tutor.qualifications.length > 0 && (
        <Card title="Qualifications">
          <ul className="space-y-1 text-sm">
            {tutor.qualifications.map((q) => (
              <li key={`${q.qualificationName}-${q.institutionName}`} className="break-words">{[q.qualificationName, q.institutionName, q.completionYear].filter(Boolean).join(' · ')}</li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Courses"><Courses tutorId={tutor.tutorId} /></Card>
    </>
  );
}

export function PublicTutorProfile({ slug }: { slug: string }) {
  const tutor = usePublic<Profile>(`/discovery/tutors/${encodeURIComponent(slug)}`);
  const gone = tutor.error instanceof ApiError && [400, 404].includes(tutor.error.status);
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-10">
      <Link href="/tutors" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700">← All tutors</Link>
      {tutor.isError
        ? gone
          ? <EmptyState title="This profile is not available">The tutor may not have published it.</EmptyState>
          : <ErrorState message={tutor.error.message} onRetry={() => void tutor.refetch()} />
        : tutor.data ? <Details tutor={tutor.data} /> : <LoadingState label="Loading profile" />}
    </div>
  );
}
