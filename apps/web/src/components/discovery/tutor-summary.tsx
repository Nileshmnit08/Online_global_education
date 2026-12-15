import Link from 'next/link';
import { languageName, words, type CourseTutor, type Subject } from '@/lib/discovery';
import { Badge } from '../student/badge';

/** The public facts about a tutor shown on a course page. Nothing here comes from the account. */
export function TutorSummaries({ tutors, subjects }: { tutors: CourseTutor[]; subjects: Subject[] }) {
  return (
    <ul className="space-y-3">
      {tutors.map((t) => {
        const expertise = (t.subjectIds ?? []).map((id) => subjects.find((s) => s.id === id)?.name).filter(Boolean).join(', ');
        const rows = [
          ['Subjects', expertise],
          ['Services', (t.serviceTypes ?? []).map(words).join(', ')],
          ['Delivery', (t.teachingFormats ?? []).map(words).join(', ')],
          ['Languages', t.languages.map(languageName).join(', ')],
          ['Experience', t.experienceYears ? `${t.experienceYears} years` : ''],
        ].filter(([, value]) => value);
        return (
          <li key={t.tutorId} className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-words text-sm font-bold">{t.displayName}</p>
              {t.verified && <Badge label="Verified" tone="good" />}
            </div>
            {t.headline && <p className="break-words text-sm text-slate-600">{t.headline}</p>}
            {t.biography && <p className="mt-1 line-clamp-4 break-words text-xs text-slate-600">{t.biography}</p>}
            <dl className="mt-1 space-y-0.5 text-xs">
              {rows.map(([label, value]) => (
                <div key={label}><dt className="inline text-slate-500">{label}: </dt><dd className="inline break-words">{value}</dd></div>
              ))}
            </dl>
            <Link href={`/tutors/${encodeURIComponent(t.seoSlug ?? t.tutorId)}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">
              View profile<span className="sr-only"> of {t.displayName}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
