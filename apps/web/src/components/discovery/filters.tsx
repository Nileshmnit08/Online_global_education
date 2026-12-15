'use client';

import { DIFFICULTIES, languageName, SORTS, subjectGroups, words, type CourseTutor, type Filters, type Subject } from '@/lib/discovery';

const control = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm';

export interface Level { id: string; name: string }

/** The pickers beside the search box. A list that could not be loaded simply offers only "All". */
export function FilterFields({ filters, set, subjects, levels, languages, tutors }: {
  filters: Filters;
  set: (patch: Partial<Filters>) => void;
  subjects: Subject[];
  levels: Level[];
  languages: string[];
  tutors: CourseTutor[];
}) {
  // A choice already in the address stays visible even before its list arrives.
  const languageList = filters.language && !languages.includes(filters.language) ? [...languages, filters.language] : languages;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <select aria-label="Subject" value={filters.subjectId} onChange={(e) => set({ subjectId: e.target.value })} className={control}>
        <option value="">All subjects</option>
        {subjectGroups(subjects).map(([category, list]) => (
          <optgroup key={category} label={category}>
            {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </optgroup>
        ))}
      </select>
      <select aria-label="Difficulty level" value={filters.difficulty} onChange={(e) => set({ difficulty: e.target.value })} className={control}>
        <option value="">All levels</option>
        {DIFFICULTIES.map((d) => <option key={d} value={d}>{words(d)}</option>)}
      </select>
      <select aria-label="Academic level" value={filters.levelId ?? ''} onChange={(e) => set({ levelId: e.target.value || undefined })} className={control}>
        <option value="">All academic levels</option>
        {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <select aria-label="Language" value={filters.language ?? ''} onChange={(e) => set({ language: e.target.value || undefined })} className={control}>
        <option value="">All languages</option>
        {languageList.map((code) => <option key={code} value={code}>{languageName(code)}</option>)}
      </select>
      <select aria-label="Tutor" value={filters.tutorId ?? ''} onChange={(e) => set({ tutorId: e.target.value || undefined })} className={control}>
        <option value="">All tutors</option>
        {tutors.map((t) => <option key={t.tutorId} value={t.tutorId}>{t.displayName}</option>)}
      </select>
      <select aria-label="Sort by" value={filters.sort ?? 'newest'} onChange={(e) => set({ sort: e.target.value })} className={control}>
        {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
  );
}
