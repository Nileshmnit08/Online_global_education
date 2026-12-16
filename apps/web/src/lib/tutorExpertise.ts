// Pure helpers for the tutor's subjects and specialisations. A subject comes from the academic catalogue; a
// specialisation is an education level within a pathway, plus an optional description of focus areas. The platform
// has no approval status for an individual subject: subjects are reviewed with the tutor profile (see the audit doc).

export interface CatalogueSubject { id: string; name: string; subjectCategory: string | null }
export interface ExpertiseEntry {
  id: string; subjectId: string; educationPathwayId: string; educationLevelId: string | null; courseId: string | null;
  expertiseDescription: string | null; experienceYears: number; createdAt: string;
}
export interface SubjectOptions { subject: { id: string; name: string; category: string | null }; pathways: { id: string; name: string; levels: { id: string; name: string }[] }[] }
/** What the tutor has chosen for one subject in the dialog. */
export interface SubjectChoice { pathwayId: string; levelIds: string[]; description: string; years: string }

export const emptyChoice = (): SubjectChoice => ({ pathwayId: '', levelIds: [], description: '', years: '' });

/** Subjects whose name or category contains the search words, in the catalogue's order. */
export function filterSubjects(subjects: CatalogueSubject[], query: string): CatalogueSubject[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return subjects;
  return subjects.filter((s) => {
    const hay = `${s.name} ${s.subjectCategory ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** One entry per subject, pathway and level, so two selections that mean the same thing are the same key. */
export const comboKey = (subjectId: string, pathwayId: string, levelId: string | null) => `${subjectId}|${pathwayId}|${levelId ?? ''}`;

export function validateChoice(c: SubjectChoice): string | null {
  if (!c.pathwayId) return 'Choose a pathway.';
  if (c.description.trim().length > 500) return 'Focus areas can be at most 500 characters.';
  if (c.years.trim() && !/^\d{1,2}$/.test(c.years.trim())) return 'Years of experience must be a whole number from 0 to 80.';
  if (c.years.trim() && Number(c.years) > 80) return 'Years of experience must be a whole number from 0 to 80.';
  return null;
}

export interface NewEntry { subjectId: string; body: Record<string, unknown> }

/**
 * The entries to create for the selection: one per chosen level, or one without a level when none is chosen.
 * Anything the tutor already has is left out and reported, so a repeat is never sent.
 */
export function entriesToCreate(selection: Record<string, SubjectChoice>, existing: ExpertiseEntry[]): { create: NewEntry[]; alreadyHave: string[] } {
  const have = new Set(existing.map((e) => comboKey(e.subjectId, e.educationPathwayId, e.educationLevelId)));
  const create: NewEntry[] = [];
  const alreadyHave: string[] = [];
  for (const [subjectId, c] of Object.entries(selection)) {
    for (const levelId of c.levelIds.length ? c.levelIds : [null]) {
      const key = comboKey(subjectId, c.pathwayId, levelId);
      if (have.has(key)) { alreadyHave.push(key); continue; }
      have.add(key);
      create.push({
        subjectId,
        body: {
          educationPathwayId: c.pathwayId, subjectId, ...(levelId ? { educationLevelId: levelId } : {}),
          ...(c.description.trim() ? { expertiseDescription: c.description.trim() } : {}),
          ...(c.years.trim() ? { experienceYears: Number(c.years) } : {}),
        },
      });
    }
  }
  return { create, alreadyHave };
}

/** What the profile's verification means for the subjects on it. Subjects are not approved one by one. */
export function profileStatus(verificationStatus: string | undefined): { label: string; tone: 'good' | 'wait' | 'bad' } {
  switch (verificationStatus) {
    case 'APPROVED': return { label: 'Profile approved', tone: 'good' };
    case 'REJECTED': return { label: 'Profile not approved', tone: 'bad' };
    case 'SUSPENDED': return { label: 'Profile suspended', tone: 'bad' };
    default: return { label: 'Awaiting profile approval', tone: 'wait' };
  }
}

export const entryTitle = (e: ExpertiseEntry, subjects: CatalogueSubject[]) => subjects.find((s) => s.id === e.subjectId)?.name ?? 'Subject';
