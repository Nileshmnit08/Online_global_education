import { describe, expect, it } from 'vitest';
import { comboKey, emptyChoice, entriesToCreate, filterSubjects, profileStatus, validateChoice, type ExpertiseEntry, type SubjectChoice } from '../src/lib/tutorExpertise';

const subjects = [
  { id: 's1', name: 'Mathematics', subjectCategory: 'Sciences' },
  { id: 's2', name: 'Physics', subjectCategory: 'Sciences' },
  { id: 's3', name: 'English Literature', subjectCategory: 'Languages' },
  { id: 's4', name: 'History', subjectCategory: null },
];
const entry = (over: Partial<ExpertiseEntry> = {}): ExpertiseEntry => ({ id: 'e1', subjectId: 's1', educationPathwayId: 'p1', educationLevelId: null, courseId: null, expertiseDescription: null, experienceYears: 0, createdAt: '2026-01-01T00:00:00Z', ...over });
const choice = (over: Partial<SubjectChoice> = {}): SubjectChoice => ({ ...emptyChoice(), pathwayId: 'p1', ...over });

describe('subject search', () => {
  it('matches name or category, ignoring case, with every word required', () => {
    expect(filterSubjects(subjects, 'math').map((s) => s.id)).toEqual(['s1']);
    expect(filterSubjects(subjects, 'SCIENCES').map((s) => s.id)).toEqual(['s1', 's2']);
    expect(filterSubjects(subjects, 'english lang').map((s) => s.id)).toEqual(['s3']);
    expect(filterSubjects(subjects, 'physics maths')).toEqual([]);
  });
  it('shows everything for an empty search, and handles a subject with no category', () => {
    expect(filterSubjects(subjects, '  ')).toHaveLength(4);
    expect(filterSubjects(subjects, 'history')).toHaveLength(1);
  });
});

describe('choice validation', () => {
  it('needs a pathway', () => expect(validateChoice(emptyChoice())).toMatch(/pathway/i));
  it('limits the focus text and the years', () => {
    expect(validateChoice(choice({ description: 'x'.repeat(501) }))).toMatch(/500/);
    expect(validateChoice(choice({ years: 'five' }))).toMatch(/whole number/);
    expect(validateChoice(choice({ years: '81' }))).toMatch(/whole number/);
    expect(validateChoice(choice({ years: '12', description: 'Algebra' }))).toBeNull();
    expect(validateChoice(choice())).toBeNull();
  });
});

describe('entries to create', () => {
  it('makes one entry per chosen level, or one without a level', () => {
    const { create } = entriesToCreate({ s1: choice({ levelIds: ['l1', 'l2'], years: '4', description: ' Algebra ' }), s2: choice() }, []);
    expect(create.map((c) => c.body)).toEqual([
      { educationPathwayId: 'p1', subjectId: 's1', educationLevelId: 'l1', expertiseDescription: 'Algebra', experienceYears: 4 },
      { educationPathwayId: 'p1', subjectId: 's1', educationLevelId: 'l2', expertiseDescription: 'Algebra', experienceYears: 4 },
      { educationPathwayId: 'p1', subjectId: 's2' },
    ]);
  });
  it('leaves out what the tutor already has and reports it', () => {
    const { create, alreadyHave } = entriesToCreate({ s1: choice({ levelIds: ['l1', 'l2'] }) }, [entry({ educationLevelId: 'l1' })]);
    expect(create).toHaveLength(1);
    expect(create[0].body.educationLevelId).toBe('l2');
    expect(alreadyHave).toEqual([comboKey('s1', 'p1', 'l1')]);
  });
  it('treats a subject with no level as different from the same subject at a level', () => {
    expect(entriesToCreate({ s1: choice() }, [entry({ educationLevelId: 'l1' })]).create).toHaveLength(1);
    expect(entriesToCreate({ s1: choice() }, [entry()]).create).toHaveLength(0);
  });
});

describe('profile status', () => {
  it('describes the profile, not a per-subject approval', () => {
    expect(profileStatus('APPROVED')).toEqual({ label: 'Profile approved', tone: 'good' });
    expect(profileStatus('REJECTED').tone).toBe('bad');
    expect(profileStatus('DRAFT').tone).toBe('wait');
    expect(profileStatus(undefined).label).toMatch(/awaiting/i);
  });
});
