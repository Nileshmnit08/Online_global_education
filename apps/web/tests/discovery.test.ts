import { describe, expect, it } from 'vitest';
import {
  cataloguePath, enrolmentFor, enrolProblem, filterQuery, outcomesOf, languageName, parseFilters, previewText, subjectGroups, tutorsOf,
  type CatalogueCourse, type CourseTutor, type Filters,
} from '../src/lib/discovery';

const none: Filters = { search: '', subjectId: '', difficulty: '', page: 1 };
const subject = 'ee165b55-fbbe-4a29-8871-7ade652392b3';
const course = { id: 'c1', status: 'PUBLISHED', publishedVersionId: 'v1' } as CatalogueCourse;
const enrolment = (status: string, courseId = 'c1') => ({ id: status, courseId, status, createdAt: '' });

describe('course discovery filters', () => {
  it('round-trips through the address bar and leaves defaults out', () => {
    const filters: Filters = { search: 'mechanics & motion', subjectId: subject, difficulty: 'ADVANCED', page: 3 };
    expect(parseFilters(new URLSearchParams(filterQuery(filters)))).toEqual(filters);
    expect(filterQuery(none)).toBe('');
  });

  it('drops values the API would reject', () => {
    const bad = new URLSearchParams(`q=${'x'.repeat(200)}&subject=abc&level=EXPERT&page=-2`);
    expect(parseFilters(bad)).toEqual({ ...none, search: 'x'.repeat(120) });
    expect(parseFilters(new URLSearchParams('page=1.5')).page).toBe(1);
  });

  it('always asks for published courses only, with server-side paging and filters', () => {
    expect(cataloguePath(none)).toBe('/courses/catalogue?status=PUBLISHED&page=1&limit=12');
    const url = new URLSearchParams(cataloguePath({ search: 'a&status=DRAFT', subjectId: subject, difficulty: 'BEGINNER', page: 2 }).split('?')[1]);
    expect(url.getAll('status')).toEqual(['PUBLISHED']);
    expect(Object.fromEntries(url)).toEqual({ status: 'PUBLISHED', page: '2', limit: '12', search: 'a&status=DRAFT', subjectId: subject, difficultyLevel: 'BEGINNER' });
  });
});

describe('course discovery data', () => {
  it('groups active subjects by category with uncategorised last', () => {
    const s = (name: string, subjectCategory: string | null, isActive = true) => ({ id: name, name, subjectCategory, isActive });
    expect(subjectGroups([s('Art', null), s('Physics', 'Science'), s('Algebra', 'Mathematics'), s('Old', 'Science', false)]).map(([k, v]) => [k, v.map((x) => x.name)]))
      .toEqual([['Mathematics', ['Algebra']], ['Science', ['Physics']], ['Other', ['Art']]]);
  });

  it('matches tutors to their linked courses', () => {
    const tutors = [{ tutorId: 't1', courseIds: ['c1'] }, { tutorId: 't2', courseIds: ['c2'] }] as CourseTutor[];
    expect(tutorsOf(tutors, 'c1').map((t) => t.tutorId)).toEqual(['t1']);
  });

  it('lists each learning objective once, ignoring blanks and non-text', () => {
    const lesson = (learningObjectives: unknown) => ({ id: '', title: '', lessonType: 'TEXT', durationMinutes: 0, learningObjectives: learningObjectives as string[] });
    expect(outcomesOf([{ id: 'm', title: 'M', lessons: [lesson(['Add', ' Add ', '', 4]), lesson(undefined), lesson(['Divide'])] }])).toEqual(['Add', 'Divide']);
  });
});

describe('enrolment', () => {
  it('is open only for a published course with a published version', () => {
    expect(enrolmentFor(course, [])).toBe('OPEN');
    expect(enrolmentFor({ ...course, publishedVersionId: null }, [])).toBe('CLOSED');
    expect(enrolmentFor({ ...course, status: 'ARCHIVED' }, [])).toBe('CLOSED');
  });

  it('follows the student’s own record, and allows re-enrolling after a drop', () => {
    expect(enrolmentFor(course, [enrolment('ACTIVE')])).toBe('ENROLLED');
    expect(enrolmentFor(course, [enrolment('COMPLETED')])).toBe('ENROLLED');
    expect(enrolmentFor(course, [enrolment('PENDING')])).toBe('PENDING');
    expect(enrolmentFor(course, [enrolment('DROPPED'), enrolment('ACTIVE', 'other')])).toBe('OPEN');
  });

  it('turns a prerequisite id into a sentence and a link target', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(enrolProblem(`Missing required prerequisite course: ${id}`)).toEqual({ message: 'You need to take a prerequisite course before this one.', prerequisiteId: id });
    expect(enrolProblem('Student is already enrolled in this course').prerequisiteId).toBeNull();
  });
});

describe('course discovery: level, language, tutor and sort', () => {
  const tutorId = '44444444-4444-4444-8444-444444444444';
  const filters = { search: '', subjectId: '', difficulty: '', page: 1, levelId: tutorId, language: 'es', tutorId, sort: 'title' };

  it('keeps them in the address and sends them to the catalogue', () => {
    expect(parseFilters(new URLSearchParams(filterQuery(filters)))).toEqual(filters);
    const sent = new URLSearchParams(cataloguePath(filters).split('?')[1]);
    expect([sent.get('educationLevelId'), sent.get('languageCode'), sent.get('tutorId'), sent.get('sort'), sent.get('status')]).toEqual([tutorId, 'es', tutorId, 'title', 'PUBLISHED']);
  });

  it('drops values the API would reject', () => {
    const bad = parseFilters(new URLSearchParams('grade=1&lang=<b>&tutor=me&sort=popular'));
    expect([bad.levelId, bad.language, bad.tutorId, bad.sort]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('names languages and reads preview text', () => {
    expect(languageName('es')).toBe('Spanish');
    expect(previewText({ id: 'l', title: 't', lessonType: 'TEXT', durationMinutes: 0, contentBlocks: [{ contentPayload: { text: 'One' } }, { contentPayload: { url: 'x' } }, { contentPayload: { text: 'Two' } }] })).toBe('One\n\nTwo');
  });
});
