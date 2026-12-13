import { describe, expect, it } from 'vitest';
import { blockInput, blocksWithText, EMPTY_FORM, formErrors, linesOf, listPath, payloadOf, type ContentBlock } from '../src/lib/courseAdmin';
import { asCatalogue, asContent, asCourse } from '../src/lib/publicCourses';

const form = { ...EMPTY_FORM, title: ' Algebra ', subjectId: 's', educationLevelId: 'l', estimatedDurationHours: '6.5' };
const block = (blockType: string, payload: Record<string, unknown>, n: number): ContentBlock => ({
  blockType, title: null, contentPayload: payload, sequenceNumber: n, isRequired: true,
});

describe('course form', () => {
  it('requires a title, subject and level', () => {
    expect(Object.keys(formErrors(EMPTY_FORM))).toEqual(expect.arrayContaining(['title', 'subjectId', 'educationLevelId']));
    expect(formErrors(form)).toEqual({});
  });

  it.each(['', '-1', '10000', '1.234', 'six'])('rejects a duration of "%s"', (value) => {
    expect(formErrors({ ...form, estimatedDurationHours: value }).estimatedDurationHours).toBeTruthy();
  });

  it('sends the tutor only when it changed', () => {
    expect(payloadOf(form)).toMatchObject({ title: 'Algebra', estimatedDurationHours: 6.5 });
    expect(payloadOf(form)).not.toHaveProperty('tutorId');
    expect(payloadOf({ ...form, tutorId: 't' }, form)).toMatchObject({ tutorId: 't' });
    expect(payloadOf(form, { ...form, tutorId: 't' })).toMatchObject({ tutorId: null });
    expect(payloadOf({ ...form, tutorId: 't' }, { ...form, tutorId: 't' })).not.toHaveProperty('tutorId');
  });

  it('leaves filters that are not set out of the list request', () => {
    expect(listPath({ search: '', status: '', category: '', page: 1 })).toBe('/admin/courses?page=1&limit=10');
  });
});

describe('lesson content', () => {
  const blocks = [block('TEXT', { text: 'old' }, 1), block('VIDEO', { url: 'https://example.test/v' }, 2)];

  it('replaces the text and keeps the other blocks', () => {
    const next = blocksWithText(blocks, 'new');
    expect(next.map((b) => b.blockType)).toEqual(['TEXT', 'VIDEO']);
    expect(next[0].contentPayload.text).toBe('new');
  });

  it('removes only the text block when the text is cleared', () => {
    expect(blocksWithText(blocks, '  ')).toEqual([{ ...blocks[1], sequenceNumber: 1 }]);
  });

  it('never sends a null title, and drops blank outcome lines', () => {
    expect(blockInput(blocks[0])).not.toHaveProperty('title');
    expect(linesOf(' a \n\n b ')).toEqual(['a', 'b']);
  });
});

describe('public responses', () => {
  const course = { id: 'c', courseName: 'Algebra', difficultyLevel: 'BEGINNER' };

  it('accepts well-formed answers', () => {
    expect(asCatalogue({ items: [course], total: 1 }).items).toHaveLength(1);
    expect(asCourse(course).id).toBe('c');
    expect(asContent({ modules: [{ lessons: [] }] }).modules).toHaveLength(1);
  });

  it.each([null, {}, { items: {}, total: 1 }, { items: [{}], total: 1 }, { items: [] }])('rejects %j', (value) => {
    expect(() => asCatalogue(value)).toThrow(/unexpected response/);
  });
});
