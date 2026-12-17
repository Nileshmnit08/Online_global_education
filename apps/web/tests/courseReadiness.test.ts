import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateCourseReadiness } from '../src/components/tutor/course/readiness';

const validModules = [
  {
    title: 'Module 1: Cell Biology',
    description: '',
    lessons: [{ title: 'Cell Structure', summary: 'Eukaryotic and prokaryotic organelles.', durationMinutes: 20 }],
  },
];

describe('evaluateCourseReadiness (EDU-COURSE-SUBMIT-AI-UNBLOCK-001)', () => {
  it('blocks both Save Draft and Submit when title or subject is missing', () => {
    const res = evaluateCourseReadiness({
      subjectId: 'sub-bio',
      educationLevelId: '',
      title: '',
      description: 'Short',
      outcomes: [''],
      modules: [{ title: 'Module 1', description: '', lessons: [{ title: 'Lesson 1', summary: '', durationMinutes: 20 }] }],
    });
    expect(res.canSaveDraft).toBe(false);
    expect(res.canSubmit).toBe(false);
    expect(res.missingRequired.map((m) => m.id)).toEqual(['title', 'educationLevel', 'description', 'curriculum']);
  });

  it('allows Save Draft with title + subject even when submission requirements are incomplete', () => {
    const res = evaluateCourseReadiness({
      subjectId: 'sub-bio',
      educationLevelId: 'lvl-11',
      title: 'Biology Foundations',
      description: 'Too short',
      outcomes: [''],
      modules: [{ title: 'Module 1', description: '', lessons: [{ title: 'Lesson 1', summary: '', durationMinutes: 20 }] }],
    });
    expect(res.canSaveDraft).toBe(true);
    expect(res.canSubmit).toBe(false);
    expect(res.missingRequired.map((m) => m.id)).toEqual(['description', 'curriculum']);
  });

  it('enables Submit for Admin Approval only when all backend readiness rules pass', () => {
    const res = evaluateCourseReadiness({
      subjectId: 'sub-bio',
      educationLevelId: 'lvl-11',
      title: 'Biology Foundations',
      description: 'A complete introduction to cellular biology and genetics.',
      outcomes: ['Explain cell organelles'],
      modules: validModules,
    });
    expect(res.canSaveDraft).toBe(true);
    expect(res.canSubmit).toBe(true);
    expect(res.missingRequired).toEqual([]);
  });

  it('wires readiness checklist and double-click guards in TutorCourseBuilder', () => {
    const src = readFileSync(resolve(__dirname, '../src/components/tutor/course/builder.tsx'), 'utf8');
    expect(src).toContain('Your course is not ready for admin approval yet.');
    expect(src).toContain('evaluateCourseReadiness');
    expect(src).toContain('!readiness.canSubmit');
    expect(src).toContain('!readiness.canSaveDraft');
  });
});
