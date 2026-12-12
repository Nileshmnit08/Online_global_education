import { describe, expect, it } from 'vitest';
import {
  availability, bySequence, changedFields, editState, emptyLesson, emptyModule, fileSize, lessonPayload, lessonsUsing, moveTarget,
  objectiveList, studentVisible, treeCounts, validateLesson, validateModule, type ContentTree, type CourseVersion, type Resource,
} from '../src/lib/course-content';

const V = (n: number, status: string): CourseVersion => ({ id: `v${n}`, courseId: 'c', versionNumber: n, changeSummary: null, status, publishedAt: null, createdAt: '2026-01-01T00:00:00Z' });
const R = (over: Partial<Resource> = {}): Resource => ({ id: 'r1', resourceType: 'PDF', title: 'Notes', description: null, storageKey: 'k', externalUrl: null, mimeType: 'application/pdf', fileSizeBytes: 2048, scanStatus: 'CLEAN', accessLevel: 'ENROLLED', status: 'DRAFT', createdAt: '2026-01-01T00:00:00Z', ...over });

describe('version state', () => {
  it('a draft wins, then in review, then the published version', () => {
    expect(editState([V(1, 'PUBLISHED'), V(2, 'DRAFT')]).state).toBe('DRAFT');
    expect(editState([V(1, 'PUBLISHED'), V(2, 'IN_REVIEW')]).state).toBe('IN_REVIEW');
    expect(editState([V(1, 'PUBLISHED')]).state).toBe('READ_ONLY');
    expect(editState([V(1, 'ARCHIVED')]).state).toBe('EMPTY');
    expect(editState([]).state).toBe('EMPTY');
  });
  it('picks the newest draft and the newest published version', () => {
    const s = editState([V(1, 'PUBLISHED'), V(3, 'PUBLISHED'), V(2, 'DRAFT'), V(4, 'DRAFT')]);
    expect(s.draft?.versionNumber).toBe(4);
    expect(s.published?.versionNumber).toBe(3);
  });
});

describe('validation', () => {
  it('requires module and lesson titles and bounds the numbers', () => {
    expect(validateModule({ ...emptyModule(), title: '  ' }).title).toBeTruthy();
    expect(validateModule({ title: 'ok', description: '', minutes: '10001' }).minutes).toBeTruthy();
    expect(validateModule({ title: 'ok', description: '', minutes: '30' })).toEqual({});
    expect(validateLesson({ ...emptyLesson(), title: '' }).title).toBeTruthy();
    expect(validateLesson({ ...emptyLesson(), title: 'x', minutes: '1441' }).minutes).toBeTruthy();
    expect(validateLesson({ ...emptyLesson(), title: 'x', minutes: '1.5' }).minutes).toBeTruthy();
    expect(validateLesson({ ...emptyLesson(), title: 'x', lessonType: 'NOPE' }).lessonType).toBeTruthy();
    expect(validateLesson({ ...emptyLesson(), title: 'x', objectives: Array.from({ length: 31 }, (_, i) => `o${i}`).join('\n') }).objectives).toBeTruthy();
    expect(validateLesson({ ...emptyLesson(), title: 'x' })).toEqual({});
  });
  it('builds payloads without empty optional fields', () => {
    expect(lessonPayload({ ...emptyLesson(), title: ' A ', objectives: 'one\n\n two ' })).toEqual({ title: 'A', lessonType: 'TEXT', isPreview: false, isMandatory: true, learningObjectives: ['one', 'two'] });
    expect(objectiveList('a\n\nb ')).toEqual(['a', 'b']);
  });
  it('sends only the fields that changed', () => {
    expect(changedFields({ title: 'B', n: 1, list: ['a'] }, { title: 'A', n: 1, list: ['a'] })).toEqual({ title: 'B' });
    expect(changedFields({ a: 1 }, { a: 1 })).toEqual({});
  });
});

describe('ordering', () => {
  it('computes 1-based move targets and stops at the ends', () => {
    expect(moveTarget(1, 3, -1)).toBe(1);
    expect(moveTarget(1, 3, 1)).toBe(3);
    expect(moveTarget(0, 3, -1)).toBeNull();
    expect(moveTarget(2, 3, 1)).toBeNull();
  });
  it('sorts by sequence without mutating', () => {
    const a = [{ sequenceNumber: 2 }, { sequenceNumber: 1 }];
    expect(bySequence(a).map((x) => x.sequenceNumber)).toEqual([1, 2]);
    expect(a[0].sequenceNumber).toBe(2);
  });
});

describe('materials and counts', () => {
  const tree = { version: V(1, 'PUBLISHED'), modules: [{ id: 'm1', courseVersionId: 'v1', title: 'M', description: null, sequenceNumber: 1, estimatedDurationMinutes: 0, status: 'PUBLISHED', lessons: [
    { id: 'l1', moduleId: 'm1', title: 'L1', description: null, lessonType: 'TEXT', sequenceNumber: 1, durationMinutes: 0, isPreview: false, isMandatory: true, learningObjectives: [], status: 'PUBLISHED', resources: [{ id: 'k1', lessonId: 'l1', resourceId: 'r1', displayOrder: 1, isDownloadable: false }] },
    { id: 'l2', moduleId: 'm1', title: 'L2', description: null, lessonType: 'TEXT', sequenceNumber: 2, durationMinutes: 0, isPreview: false, isMandatory: true, learningObjectives: [], status: 'PUBLISHED', resources: [{ id: 'k2', lessonId: 'l2', resourceId: 'r1', displayOrder: 1, isDownloadable: false }] },
  ] }] } as ContentTree;
  it('counts distinct materials, not links', () => expect(treeCounts(tree)).toEqual({ modules: 1, lessons: 2, materials: 1 }));
  it('handles no tree', () => expect(treeCounts(null)).toEqual({ modules: 0, lessons: 0, materials: 0 }));
  it('finds the lessons that use a material', () => expect(lessonsUsing(tree, 'r1').map((u) => u.lesson.id)).toEqual(['l1', 'l2']));
  it('shows students only clean, student-visible materials', () => {
    expect(studentVisible(R())).toBe(true);
    expect(studentVisible(R({ scanStatus: 'PENDING' }))).toBe(false);
    expect(studentVisible(R({ accessLevel: 'TUTOR_ONLY' }))).toBe(false);
    expect(studentVisible(R({ accessLevel: 'ADMIN_ONLY' }))).toBe(false);
    expect(studentVisible(R({ accessLevel: 'INSTITUTION_ONLY' }))).toBe(false);
    expect(studentVisible(null)).toBe(false);
  });
  it('labels size and availability without inventing values', () => {
    expect(fileSize(null)).toBe('Not recorded');
    expect(fileSize(2048)).toBe('2 KB');
    expect(fileSize(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(availability(R({ scanStatus: 'PENDING' }))).toBe('Awaiting scan');
    expect(availability(R({ scanStatus: 'INFECTED' }))).toBe('Blocked (failed scan)');
    expect(availability(R())).toBe('Available');
  });
});
