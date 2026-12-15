import { AiProviderError } from './ai-provider';

export const AI_KINDS = ['description', 'outcomes', 'curriculum', 'module', 'lesson', 'assessment'] as const;
export type AiKind = (typeof AI_KINDS)[number];

/** Every field is plain text. Markup and control characters are removed; nothing here is ever trusted as HTML. */
export function cleanText(value: string): string {
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

const bad = (what: string): never => {
  throw new AiProviderError('BAD_RESPONSE', `The AI response was not usable (${what}).`);
};

const obj = (v: unknown, what: string): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : bad(what);

const str = (v: unknown, what: string, min: number, max: number): string => {
  if (typeof v !== 'string') return bad(what);
  const t = cleanText(v);
  return t.length < min || t.length > max ? bad(what) : t;
};

const strs = (v: unknown, what: string, min: number, max: number, itemMax: number): string[] => {
  if (!Array.isArray(v) || v.length < min || v.length > max) return bad(what);
  return v.map((x) => str(x, what, 1, itemMax));
};

const num = (v: unknown, what: string, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) return bad(what);
  return Math.round(v);
};

const list = (v: unknown, what: string, min: number, max: number): unknown[] =>
  Array.isArray(v) && v.length >= min && v.length <= max ? v : bad(what);

export interface DescriptionDraft {
  overview: string;
  objectives: string[];
  targetAudience: string;
  prerequisites: string[];
  learningOutcomes: string[];
  suggestedDurationHours: number;
}
export interface OutcomesDraft { outcomes: string[] }
export interface LessonOutline { title: string; objective: string; durationMinutes: number }
export interface ModuleDraft { title: string; description: string; learningOutcomes: string[]; lessons: LessonOutline[] }
export interface CurriculumDraft { modules: ModuleDraft[] }
export interface ModuleContentDraft { description: string; learningOutcomes: string[]; lessons: LessonOutline[] }
export interface LessonDraft {
  introduction: string;
  explanation: string;
  examples: string[];
  keyConcepts: string[];
  summary: string;
  practiceActivities: string[];
  revisionPoints: string[];
}
export interface AssessmentDraft {
  multipleChoice: { question: string; options: string[]; correctIndex: number; explanation: string }[];
  shortAnswer: { question: string; modelAnswer: string }[];
  descriptive: { question: string; markingGuidance: string }[];
  exercises: { title: string; instructions: string }[];
}

/** Keeps a generated lesson within the 5,000 characters the builder stores per lesson. */
export const LESSON_TEXT_LIMIT = 4800;

function lessonOutline(v: unknown): LessonOutline {
  const o = obj(v, 'lesson');
  return { title: str(o.title, 'lesson title', 2, 200), objective: str(o.objective, 'lesson objective', 5, 400), durationMinutes: num(o.durationMinutes, 'lesson duration', 5, 180) };
}

function moduleDraft(v: unknown): ModuleDraft {
  const o = obj(v, 'module');
  return {
    title: str(o.title, 'module title', 2, 200),
    description: str(o.description, 'module description', 5, 1000),
    learningOutcomes: strs(o.learningOutcomes, 'module outcomes', 1, 8, 300),
    lessons: list(o.lessons, 'lessons', 1, 12).map(lessonOutline),
  };
}

const PARSERS: { [K in AiKind]: (v: unknown) => unknown } = {
  description(v): DescriptionDraft {
    const o = obj(v, 'description');
    return {
      overview: str(o.overview, 'overview', 20, 1500),
      objectives: strs(o.objectives, 'objectives', 2, 8, 300),
      targetAudience: str(o.targetAudience, 'target audience', 5, 500),
      prerequisites: strs(o.prerequisites ?? [], 'prerequisites', 0, 8, 300),
      learningOutcomes: strs(o.learningOutcomes, 'learning outcomes', 2, 10, 300),
      suggestedDurationHours: num(o.suggestedDurationHours, 'duration', 1, 500),
    };
  },
  outcomes(v): OutcomesDraft {
    return { outcomes: strs(obj(v, 'outcomes').outcomes, 'outcomes', 2, 10, 300) };
  },
  curriculum(v): CurriculumDraft {
    return { modules: list(obj(v, 'curriculum').modules, 'modules', 1, 12).map(moduleDraft) };
  },
  module(v): ModuleContentDraft {
    const o = obj(v, 'module');
    return {
      description: str(o.description, 'module description', 5, 1000),
      learningOutcomes: strs(o.learningOutcomes, 'module outcomes', 1, 8, 300),
      lessons: list(o.lessons, 'lessons', 1, 12).map(lessonOutline),
    };
  },
  lesson(v): LessonDraft {
    const o = obj(v, 'lesson');
    const draft: LessonDraft = {
      introduction: str(o.introduction, 'introduction', 10, 700),
      explanation: str(o.explanation, 'explanation', 30, 1800),
      examples: strs(o.examples, 'examples', 1, 4, 350),
      keyConcepts: strs(o.keyConcepts, 'key concepts', 2, 8, 120),
      summary: str(o.summary, 'summary', 10, 500),
      practiceActivities: strs(o.practiceActivities, 'practice activities', 1, 5, 300),
      revisionPoints: strs(o.revisionPoints, 'revision points', 1, 8, 150),
    };
    const total = JSON.stringify(draft).length;
    if (total > LESSON_TEXT_LIMIT) bad('lesson too long');
    return draft;
  },
  assessment(v): AssessmentDraft {
    const o = obj(v, 'assessment');
    const q = (x: unknown) => obj(x, 'question');
    return {
      multipleChoice: list(o.multipleChoice ?? [], 'multiple choice', 0, 10).map((x) => {
        const m = q(x);
        const options = strs(m.options, 'options', 2, 6, 200);
        return { question: str(m.question, 'question', 5, 500), options, correctIndex: num(m.correctIndex, 'answer index', 0, options.length - 1), explanation: str(m.explanation, 'explanation', 5, 600) };
      }),
      shortAnswer: list(o.shortAnswer ?? [], 'short answer', 0, 10).map((x) => {
        const m = q(x);
        return { question: str(m.question, 'question', 5, 500), modelAnswer: str(m.modelAnswer, 'model answer', 2, 800) };
      }),
      descriptive: list(o.descriptive ?? [], 'descriptive', 0, 10).map((x) => {
        const m = q(x);
        return { question: str(m.question, 'question', 5, 600), markingGuidance: str(m.markingGuidance, 'marking guidance', 5, 1000) };
      }),
      exercises: list(o.exercises ?? [], 'exercises', 0, 10).map((x) => {
        const m = q(x);
        return { title: str(m.title, 'exercise title', 2, 200), instructions: str(m.instructions, 'exercise instructions', 5, 800) };
      }),
    };
  },
};

/** Finds the JSON object in the model text (it may be wrapped in a code fence or prose), then validates it for the kind. */
export function parseAiResponse(kind: AiKind, raw: string): unknown {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return bad('no JSON object');
  let json: unknown;
  try {
    json = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return bad('invalid JSON');
  }
  const draft = PARSERS[kind](json);
  if (kind === 'assessment') {
    const a = draft as AssessmentDraft;
    if (a.multipleChoice.length + a.shortAnswer.length + a.descriptive.length + a.exercises.length === 0) bad('no questions');
  }
  return draft;
}
