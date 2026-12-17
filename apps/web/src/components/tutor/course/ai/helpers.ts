/** EDU-COURSE-004: types and pure merge rules for AI drafts. Nothing here touches the network or saves anything. */

export interface DraftLesson { title: string; summary: string; durationMinutes: number }
export interface DraftModule { title: string; description: string; lessons: DraftLesson[] }

export type AiKind = 'description' | 'outcomes' | 'curriculum' | 'module' | 'lesson' | 'assessment';

export interface DescriptionDraft { overview: string; objectives: string[]; targetAudience: string; prerequisites: string[]; learningOutcomes: string[]; suggestedDurationHours: number }
export interface OutcomesDraft { outcomes: string[] }
export interface LessonOutline { title: string; objective: string; durationMinutes: number }
export interface ModuleDraft { title: string; description: string; learningOutcomes: string[]; lessons: LessonOutline[] }
export interface CurriculumDraft { modules: ModuleDraft[] }
export interface ModuleContentDraft { description: string; learningOutcomes: string[]; lessons: LessonOutline[] }
export interface LessonDraft { introduction: string; explanation: string; examples: string[]; keyConcepts: string[]; summary: string; practiceActivities: string[]; revisionPoints: string[] }
export interface AssessmentDraft {
  multipleChoice: { question: string; options: string[]; correctIndex: number; explanation: string }[];
  shortAnswer: { question: string; modelAnswer: string }[];
  descriptive: { question: string; markingGuidance: string }[];
  exercises: { title: string; instructions: string }[];
}

export type ApplyMode = 'append' | 'replace';

/** The builder stores one lesson's text in a field the API caps at 5,000 characters. */
export const LESSON_TEXT_MAX = 5000;
export const DESCRIPTION_MAX = 5000;
export const OUTCOMES_MAX = 20;

const bullets = (items: string[]) => items.map((i) => `- ${i}`).join('\n');
const numbered = (items: string[]) => items.map((i, n) => `${n + 1}. ${i}`).join('\n');

export function lessonDraftToText(d: LessonDraft): string {
  return [
    `Introduction\n${d.introduction}`,
    `Explanation\n${d.explanation}`,
    d.examples.length ? `Examples\n${numbered(d.examples)}` : '',
    d.keyConcepts.length ? `Key concepts\n${bullets(d.keyConcepts)}` : '',
    `Summary\n${d.summary}`,
    d.practiceActivities.length ? `Practice activities\n${bullets(d.practiceActivities)}` : '',
    d.revisionPoints.length ? `Revision points\n${bullets(d.revisionPoints)}` : '',
  ].filter(Boolean).join('\n\n');
}

export function descriptionDraftToText(d: DescriptionDraft): string {
  return [
    d.overview,
    d.targetAudience ? `Who this course is for: ${d.targetAudience}` : '',
    d.prerequisites.length ? `Prerequisites:\n${bullets(d.prerequisites)}` : '',
  ].filter(Boolean).join('\n\n');
}

export function questionsToText(a: AssessmentDraft): string {
  const out: string[] = [];
  a.multipleChoice.forEach((q, i) => out.push(`MCQ ${i + 1}. ${q.question}\n${q.options.map((o, n) => `  ${String.fromCharCode(65 + n)}) ${o}`).join('\n')}\nAnswer: ${String.fromCharCode(65 + q.correctIndex)} — ${q.explanation}`));
  a.shortAnswer.forEach((q, i) => out.push(`Short answer ${i + 1}. ${q.question}\nModel answer: ${q.modelAnswer}`));
  a.descriptive.forEach((q, i) => out.push(`Descriptive ${i + 1}. ${q.question}\nMarking guidance: ${q.markingGuidance}`));
  a.exercises.forEach((q, i) => out.push(`Exercise ${i + 1}: ${q.title}\n${q.instructions}`));
  return out.join('\n\n');
}

/** Joins text without ever discarding the tutor's own. `replace` is only reachable by an explicit choice in the UI. */
export function combineText(existing: string, incoming: string, mode: ApplyMode): string {
  if (!existing.trim() || mode === 'replace') return incoming;
  return `${existing.trimEnd()}\n\n${incoming}`;
}

/** Adds outcomes after the tutor's own, skipping blanks and case-insensitive duplicates. */
export function mergeOutcomes(existing: string[], incoming: string[]): string[] {
  const mine = existing.filter((o) => o.trim());
  const seen = new Set(mine.map((o) => o.trim().toLowerCase()));
  const added = incoming.filter((o) => {
    const k = o.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...mine, ...added].slice(0, OUTCOMES_MAX);
}

const PLACEHOLDER_LESSON = /^(introduction & overview|lesson \d+)$/i;

/** A module the tutor has not touched: the builder's starter module. Only such a module may be replaced by a generated one. */
export function isPlaceholderModule(m: DraftModule): boolean {
  return (
    /^module \d+(: foundations)?$/i.test(m.title.trim()) &&
    !m.description.trim() &&
    m.lessons.every((l) => !l.summary.trim() && PLACEHOLDER_LESSON.test(l.title.trim()))
  );
}

export function outlineToLessons(lessons: LessonOutline[]): DraftLesson[] {
  return lessons.map((l) => ({ title: l.title, summary: l.objective, durationMinutes: l.durationMinutes }));
}

/** New modules go after the tutor's. Untouched starter modules make way; nothing the tutor wrote is removed or changed. */
export function mergeModules(existing: DraftModule[], incoming: ModuleDraft[]): DraftModule[] {
  const kept = existing.filter((m) => !isPlaceholderModule(m));
  const added = incoming.map((m) => ({ title: m.title, description: m.description, lessons: outlineToLessons(m.lessons) }));
  return [...kept, ...added];
}

/** Lessons for an existing module are appended; untouched placeholder lessons make way. */
export function mergeModuleLessons(module: DraftModule, d: ModuleContentDraft, keepDescription = true): DraftModule {
  const kept = module.lessons.filter((l) => l.summary.trim() || !PLACEHOLDER_LESSON.test(l.title.trim()));
  return {
    ...module,
    description: keepDescription && module.description.trim() ? module.description : d.description,
    lessons: [...kept, ...outlineToLessons(d.lessons)],
  };
}

export const FRIENDLY_ERRORS: Record<string, string> = {
  AI_NOT_CONFIGURED: 'AI drafting has not been configured by the platform administrator.',
  AI_INVALID_CREDENTIALS: 'AI service authentication failed. Please contact the administrator.',
  AI_UNAVAILABLE: 'AI drafting is temporarily unavailable. Please try again.',
  AI_RATE_LIMITED: 'AI service is busy. Please try again shortly.',
  AI_TIMEOUT: 'AI generation took too long. Your course details are safe; please retry.',
  AI_BAD_RESPONSE: 'AI could not produce a valid draft. Please try again.',
  TIMEOUT: 'AI generation took too long. Your course details are safe; please retry.',
  NETWORK: 'Unable to connect to the AI service. Check your connection.',
};
