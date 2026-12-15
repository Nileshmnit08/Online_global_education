'use client';

import Link from 'next/link';
import { useT } from '@/i18n/client';
import { formatLabel, languageLabel, serviceTypeLabel } from '@/i18n/labels';
import type { CourseTutor, Subject } from '@/lib/discovery';
import { Badge } from '../student/badge';

/** The public facts about a tutor shown on a course page. Nothing here comes from the account. */
export function TutorSummaries({ tutors, subjects }: { tutors: CourseTutor[]; subjects: Subject[] }) {
  const t = useT();
  return (
    <ul className="space-y-3">
      {tutors.map((tutor) => {
        const expertise = (tutor.subjectIds ?? []).map((id) => subjects.find((s) => s.id === id)?.name).filter(Boolean).join(', ');
        const rows = [
          [t('tutors.subjects'), expertise],
          [t('tutors.servicesLabel'), (tutor.serviceTypes ?? []).map((v) => serviceTypeLabel(t, v)).join(', ')],
          [t('tutors.delivery'), (tutor.teachingFormats ?? []).map((v) => formatLabel(t, v)).join(', ')],
          [t('tutors.languages'), tutor.languages.map((code) => languageLabel(code, t.locale)).join(', ')],
          [t('tutors.experienceLabel'), tutor.experienceYears ? t('tutors.experienceShort', { count: tutor.experienceYears }) : ''],
        ].filter(([, value]) => value);
        return (
          <li key={tutor.tutorId} className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-words text-sm font-bold">{tutor.displayName}</p>
              {tutor.verified && <Badge label={t('common.verified')} tone="good" />}
            </div>
            {tutor.headline && <p className="break-words text-sm text-slate-600">{tutor.headline}</p>}
            {tutor.biography && <p className="mt-1 line-clamp-4 break-words text-xs text-slate-600">{tutor.biography}</p>}
            <dl className="mt-1 space-y-0.5 text-xs">
              {rows.map(([label, value]) => (
                <div key={label}><dt className="inline text-slate-500">{label}: </dt><dd className="inline break-words">{value}</dd></div>
              ))}
            </dl>
            <Link href={`/tutors/${encodeURIComponent(tutor.seoSlug ?? tutor.tutorId)}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">
              {t('tutors.viewProfile')}<span className="sr-only">{t('tutors.profileOf', { name: tutor.displayName })}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
