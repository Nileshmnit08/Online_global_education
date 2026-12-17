import { describe, expect, it } from 'vitest';
import {
  combineText, descriptionDraftToText, FRIENDLY_ERRORS, isPlaceholderModule, lessonDraftToText, mergeModuleLessons, mergeModules, mergeOutcomes, questionsToText,
  type DraftModule, type ModuleDraft,
} from '../src/components/tutor/course/ai/helpers';

const starter: DraftModule = { title: 'Module 1: Foundations', description: '', lessons: [{ title: 'Introduction & Overview', summary: '', durationMinutes: 20 }] };
const mine: DraftModule = { title: 'My own module', description: 'Written by me', lessons: [{ title: 'My lesson', summary: 'My text', durationMinutes: 30 }] };
const generated: ModuleDraft = { title: 'AI module', description: 'AI description', learningOutcomes: ['x'], lessons: [{ title: 'AI lesson', objective: 'Do the thing', durationMinutes: 25 }] };

describe('AI draft merge rules never discard tutor-written content', () => {
  it('recognises only the untouched starter module as a placeholder', () => {
    expect(isPlaceholderModule(starter)).toBe(true);
    expect(isPlaceholderModule({ ...starter, description: 'edited' })).toBe(false);
    expect(isPlaceholderModule({ ...starter, lessons: [{ ...starter.lessons[0], summary: 'text' }] })).toBe(false);
    expect(isPlaceholderModule(mine)).toBe(false);
  });
  it('replaces the starter module but keeps every tutor module', () => {
    expect(mergeModules([starter], [generated]).map((m) => m.title)).toEqual(['AI module']);
    const merged = mergeModules([mine, starter], [generated]);
    expect(merged.map((m) => m.title)).toEqual(['My own module', 'AI module']);
    expect(merged[0]).toBe(mine);
  });
  it('turns lesson objectives into the lesson text so the module can pass readiness', () => {
    expect(mergeModules([], [generated])[0].lessons[0]).toEqual({ title: 'AI lesson', summary: 'Do the thing', durationMinutes: 25 });
  });
  it('appends lessons to a module, keeping written lessons and description', () => {
    const m = mergeModuleLessons(mine, { description: 'AI description', learningOutcomes: [], lessons: generated.lessons });
    expect(m.description).toBe('Written by me');
    expect(m.lessons.map((l) => l.title)).toEqual(['My lesson', 'AI lesson']);
  });
  it('appends outcomes after the tutor’s, without duplicates or blanks, within the limit', () => {
    expect(mergeOutcomes(['Mine', ''], ['mine', 'New', ' '])).toEqual(['Mine', 'New']);
    expect(mergeOutcomes([], Array.from({ length: 30 }, (_, i) => `o${i}`))).toHaveLength(20);
  });
  it('keeps existing text unless replace is explicitly chosen', () => {
    expect(combineText('', 'AI', 'append')).toBe('AI');
    expect(combineText('Mine', 'AI', 'append')).toBe('Mine\n\nAI');
    expect(combineText('Mine', 'AI', 'replace')).toBe('AI');
  });
});

describe('draft formatting', () => {
  it('formats a lesson in the requested order', () => {
    const t = lessonDraftToText({ introduction: 'I', explanation: 'E', examples: ['a'], keyConcepts: ['k'], summary: 'S', practiceActivities: ['p'], revisionPoints: ['r'] });
    const at = ['Introduction\nI', 'Explanation\nE', 'Examples\n1. a', 'Key concepts\n- k', 'Summary\nS', 'Practice activities\n- p', 'Revision points\n- r'].map((h) => t.indexOf(h));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((x, y) => x - y));
  });
  it('formats a description with audience and prerequisites', () => {
    const t = descriptionDraftToText({ overview: 'O', objectives: [], targetAudience: 'Teens', prerequisites: ['Algebra'], learningOutcomes: [], suggestedDurationHours: 5 });
    expect(t).toContain('Who this course is for: Teens');
    expect(t).toContain('- Algebra');
  });
  it('formats questions with answers marked for the tutor', () => {
    const t = questionsToText({ multipleChoice: [{ question: 'Q?', options: ['a', 'b'], correctIndex: 1, explanation: 'because' }], shortAnswer: [], descriptive: [], exercises: [] });
    expect(t).toContain('Answer: B — because');
  });
  it('maps all AI error conditions to safe user-facing messages', () => {
    expect(FRIENDLY_ERRORS.AI_NOT_CONFIGURED).toContain('not been configured');
    expect(FRIENDLY_ERRORS.AI_INVALID_CREDENTIALS).toContain('authentication failed');
    expect(FRIENDLY_ERRORS.AI_UNAVAILABLE).toContain('temporarily unavailable');
    expect(FRIENDLY_ERRORS.AI_RATE_LIMITED).toContain('busy');
    expect(FRIENDLY_ERRORS.AI_TIMEOUT).toContain('took too long');
    expect(FRIENDLY_ERRORS.AI_BAD_RESPONSE).toContain('valid draft');
    expect(FRIENDLY_ERRORS.NETWORK).toContain('connect');
  });
});
