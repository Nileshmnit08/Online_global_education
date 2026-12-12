// Examination shapes and the rules the examination pages apply to them.
// These only decide what to show or offer. Timing, eligibility, attempt limits, expiry and
// marking are all enforced by the API; nothing here is an authority on any of them.
import { formatDeadline } from './assignment';
import type { Examination } from './student';

export { formatDeadline };

// ---------------------------------------------------------------------------
// Attempt shapes (what the API returns to a student)
// ---------------------------------------------------------------------------

export type QuestionType =
  | 'MCQ_SINGLE' | 'MCQ_MULTIPLE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'LONG_ANSWER' | 'NUMERICAL' | 'FILL_BLANK'
  | 'MATCH_FOLLOWING' | 'ORDERING' | 'IMAGE_BASED' | 'AUDIO_BASED' | 'CASE_STUDY' | 'MATH_EQUATION';

export type AnswerData = Record<string, unknown>;

export interface AttemptQuestion {
  id: string;
  questionId: string;
  marks: number;
  negativeMarks: number;
  sequenceNumber: number;
  questionSnapshot: {
    questionType: QuestionType;
    questionText: string;
    questionData: Record<string, unknown>;
    options?: { optionText: string; sequenceNumber: number }[];
  };
  answer?: { answerData: AnswerData; awardedMarks: number | null; isCorrect: boolean | null; evaluationStatus?: string } | null;
}

export interface Attempt {
  id: string;
  examinationId: string;
  attemptNumber: number;
  attemptStatus: 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED' | 'EVALUATED' | string;
  startedAt: string;
  submittedAt: string | null;
  serverDeadlineAt: string;
  totalMarks: number;
  marksObtained: number;
  resultStatus: 'PENDING' | 'EVALUATED' | 'PUBLISHED' | string;
  questions: AttemptQuestion[];
  result?: { marksObtained: number; totalMarks: number; percentage: number; passStatus: 'PASS' | 'FAIL'; publishedAt: string | null } | null;
}

export interface ExamInstructions {
  examinationId: string;
  title: string;
  description: string | null;
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number;
  startAt: string;
  endAt: string;
  status: string;
}

export const isInProgress = (a: Pick<Attempt, 'attemptStatus'>) => a.attemptStatus === 'IN_PROGRESS';

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export type Availability = 'UPCOMING' | 'OPEN' | 'CLOSED';
export type ExamFilter = 'ALL' | 'UPCOMING' | 'OPEN' | 'CLOSED';

/** From the schedule only. Whether the student may still start is decided by the API when they try. */
export function availability(e: Pick<Examination, 'startAt' | 'endAt'>, now = new Date()): Availability {
  if (new Date(e.endAt) <= now) return 'CLOSED';
  return new Date(e.startAt) <= now ? 'OPEN' : 'UPCOMING';
}

export const matchesExamFilter = (e: Examination, filter: ExamFilter, now = new Date()) => filter === 'ALL' || availability(e, now) === filter;

/** Open first (soonest to close), then upcoming (soonest to open), then closed (most recent). */
export function sortExams(list: Examination[], now = new Date()) {
  const rank: Record<Availability, number> = { OPEN: 0, UPCOMING: 1, CLOSED: 2 };
  return [...list].sort((a, b) => {
    const [ra, rb] = [rank[availability(a, now)], rank[availability(b, now)]];
    if (ra !== rb) return ra - rb;
    if (ra === 0) return a.endAt.localeCompare(b.endAt);
    return ra === 1 ? a.startAt.localeCompare(b.startAt) : b.endAt.localeCompare(a.endAt);
  });
}

/** Question count and negative marking, read from the policy the list endpoint returns. Absent means unknown. */
export function policyFacts(e: Examination) {
  const questions = e.examinationPolicy?.questions;
  const negative = questions?.filter((q) => q.negativeMarks > 0) ?? [];
  return {
    questionCount: Array.isArray(questions) ? questions.length : null,
    negativeMarking: Array.isArray(questions) ? (negative.length ? `Some questions lose up to ${Math.max(...negative.map((q) => q.negativeMarks))} mark(s) for a wrong answer` : 'None') : null,
    // The API applies 1 when the policy sets no limit.
    attemptLimit: Number(e.examinationPolicy?.attemptLimit ?? 1),
  };
}

/** The moment an attempt started now would end: the duration, or the window's end if that comes first. */
export const attemptEnd = (e: Pick<Examination, 'durationMinutes' | 'endAt'>, now = new Date()) =>
  new Date(Math.min(now.getTime() + e.durationMinutes * 60_000, new Date(e.endAt).getTime()));

// ---------------------------------------------------------------------------
// Questions and answers
// ---------------------------------------------------------------------------

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const itemsOf = (q: AttemptQuestion, key: string) => asList(q.questionSnapshot.questionData[key]).map(String);

/** Types the player can show and the API can evaluate or hand to a tutor. Others are listed but cannot be answered here. */
export function isSupported(q: AttemptQuestion): boolean {
  switch (q.questionSnapshot.questionType) {
    case 'MCQ_SINGLE': case 'MCQ_MULTIPLE': return (q.questionSnapshot.options?.length ?? 0) > 0;
    case 'TRUE_FALSE': case 'NUMERICAL': case 'FILL_BLANK': case 'SHORT_ANSWER': case 'LONG_ANSWER': return true;
    case 'MATCH_FOLLOWING': return itemsOf(q, 'leftItems').length > 0 && itemsOf(q, 'rightItems').length > 0;
    case 'ORDERING': return itemsOf(q, 'items').length > 0;
    default: return false;
  }
}

/**
 * An emptied answer must be saved as {}. The API counts any present value, even [] or '', as an
 * answer, so sending one would score a blank question as wrong and could apply negative marking.
 */
export function normalizeAnswer(type: QuestionType, data: AnswerData): AnswerData {
  const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
  const keys: Partial<Record<QuestionType, string>> = {
    MCQ_SINGLE: 'selectedOptionSequence', MCQ_MULTIPLE: 'selectedOptionSequences', TRUE_FALSE: 'selectedAnswer', NUMERICAL: 'numericValue',
    FILL_BLANK: 'textAnswer', SHORT_ANSWER: 'textAnswer', LONG_ANSWER: 'textAnswer', MATCH_FOLLOWING: 'pairs', ORDERING: 'orderedItems',
  };
  const key = keys[type];
  if (!key) return {};
  const value = data[key];
  if (typeof value === 'string' && !value.trim()) return {};
  if (type === 'NUMERICAL' && typeof value === 'number' && !Number.isFinite(value)) return {};
  return empty(value) ? {} : { [key]: value };
}

export const isAnswered = (q: AttemptQuestion, data: AnswerData | undefined) =>
  isSupported(q) && Object.keys(normalizeAnswer(q.questionSnapshot.questionType, data ?? {})).length > 0;

export interface Draft { data: AnswerData; review: boolean }

export function summarize(questions: AttemptQuestion[], drafts: Record<string, Draft | undefined>) {
  const rows = [...questions].sort((a, b) => a.sequenceNumber - b.sequenceNumber).map((q, index) => ({
    q, number: index + 1,
    answered: isAnswered(q, drafts[q.questionId]?.data),
    review: !!drafts[q.questionId]?.review,
    supported: isSupported(q),
  }));
  return {
    rows,
    answered: rows.filter((r) => r.answered).length,
    unanswered: rows.filter((r) => !r.answered),
    review: rows.filter((r) => r.review),
    unsupported: rows.filter((r) => !r.supported),
  };
}

/** Saved answers as drafts, so the player can pick up exactly where the student left. */
export function draftsFrom(attempt: Attempt): Record<string, Draft> {
  return Object.fromEntries(attempt.questions.map((q) => {
    const { markedForReview, ...data } = (q.answer?.answerData ?? {}) as AnswerData;
    return [q.questionId, { data, review: markedForReview === true }];
  }));
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

export const remainingMs = (deadlineIso: string, nowMs: number) => new Date(deadlineIso).getTime() - nowMs;

export function formatClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/** Words for a screen reader, e.g. "4 minutes 5 seconds". */
export function spokenClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  return [h && `${h} hour${h === 1 ? '' : 's'}`, m && `${m} minute${m === 1 ? '' : 's'}`, (s || !total) && `${s} second${s === 1 ? '' : 's'}`].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

/** Per-question outcome for the result page, from what the API released. The answer key is never shown. */
export function outcome(q: AttemptQuestion): 'Correct' | 'Incorrect' | 'Awarded' | 'Awaiting marking' | 'Not answered' {
  const a = q.answer;
  if (!a || a.awardedMarks === null || a.awardedMarks === undefined) return Object.keys(a?.answerData ?? {}).filter((k) => k !== 'markedForReview').length ? 'Awaiting marking' : 'Not answered';
  if (a.isCorrect === true) return 'Correct';
  if (a.isCorrect === false && a.awardedMarks <= 0) return 'Incorrect';
  return 'Awarded';
}
