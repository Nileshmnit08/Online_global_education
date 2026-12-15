'use client';

import { useT } from '@/i18n/client';
import { difficultyLabel, languageLabel } from '@/i18n/labels';
import { DIFFICULTIES, subjectGroups, type CourseTutor, type Filters, type Subject } from '@/lib/discovery';

const control = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm';

export interface Level { id: string; name: string }

const SORTS = [['newest', 'catalogue.filters.newest'], ['title', 'catalogue.filters.titleSort'], ['shortest', 'catalogue.filters.shortest']] as const;

/** The pickers beside the search box. A list that could not be loaded simply offers only "All". */
export function FilterFields({ filters, set, subjects, levels, languages, tutors }: {
  filters: Filters;
  set: (patch: Partial<Filters>) => void;
  subjects: Subject[];
  levels: Level[];
  languages: string[];
  tutors: CourseTutor[];
}) {
  const t = useT();
  // A choice already in the address stays visible even before its list arrives.
  const languageList = filters.language && !languages.includes(filters.language) ? [...languages, filters.language] : languages;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <select aria-label={t('catalogue.filters.subject')} value={filters.subjectId} onChange={(e) => set({ subjectId: e.target.value })} className={control}>
        <option value="">{t('catalogue.filters.allSubjects')}</option>
        {subjectGroups(subjects).map(([category, list]) => (
          <optgroup key={category} label={category === 'Other' ? t('catalogue.filters.otherGroup') : category}>
            {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </optgroup>
        ))}
      </select>
      <select aria-label={t('catalogue.filters.difficulty')} value={filters.difficulty} onChange={(e) => set({ difficulty: e.target.value })} className={control}>
        <option value="">{t('catalogue.filters.allLevels')}</option>
        {DIFFICULTIES.map((d) => <option key={d} value={d}>{difficultyLabel(t, d)}</option>)}
      </select>
      <select aria-label={t('catalogue.filters.academicLevel')} value={filters.levelId ?? ''} onChange={(e) => set({ levelId: e.target.value || undefined })} className={control}>
        <option value="">{t('catalogue.filters.allAcademicLevels')}</option>
        {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <select aria-label={t('catalogue.filters.language')} value={filters.language ?? ''} onChange={(e) => set({ language: e.target.value || undefined })} className={control}>
        <option value="">{t('catalogue.filters.allLanguages')}</option>
        {languageList.map((code) => <option key={code} value={code}>{languageLabel(code, t.locale)}</option>)}
      </select>
      <select aria-label={t('catalogue.filters.tutor')} value={filters.tutorId ?? ''} onChange={(e) => set({ tutorId: e.target.value || undefined })} className={control}>
        <option value="">{t('catalogue.filters.allTutors')}</option>
        {tutors.map((tutor) => <option key={tutor.tutorId} value={tutor.tutorId}>{tutor.displayName}</option>)}
      </select>
      <select aria-label={t('catalogue.filters.sort')} value={filters.sort ?? 'newest'} onChange={(e) => set({ sort: e.target.value })} className={control}>
        {SORTS.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
      </select>
    </div>
  );
}
