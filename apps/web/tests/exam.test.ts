import { describe, expect, it } from 'vitest';
import {
  answerText, attemptEnd, availability, correctAnswerText, draftsFrom, formatClock, isAnswered, isSupported, matchesExamFilter, normalizeAnswer, outcome, policyFacts, progressOf,
  remainingMs, sortExams, spokenClock, summarize, type Attempt, type AttemptQuestion, type QuestionType,
} from '@/lib/exam';
import type { Examination } from '@/lib/student';

const now = new Date('2026-06-15T12:00:00Z');
const exam = (id: string, startAt: string, endAt: string, extra: Partial<Examination> = {}): Examination => ({
  id, courseId: null, title: id, durationMinutes: 60, startAt, endAt, status: 'PUBLISHED', ...extra,
});
const question = (type: QuestionType, extra: Partial<AttemptQuestion['questionSnapshot']> = {}, over: Partial<AttemptQuestion> = {}): AttemptQuestion => ({
  id: `aq-${type}`, questionId: `q-${type}`, marks: 2, negativeMarks: 0, sequenceNumber: 1,
  questionSnapshot: { questionType: type, questionText: 'Q', questionData: {}, options: [{ optionText: 'A', sequenceNumber: 1 }], ...extra }, ...over,
});

describe('availability and filters', () => {
  const list = [
    exam('closed', '2026-06-01T00:00:00Z', '2026-06-02T00:00:00Z'),
    exam('open-late', '2026-06-15T00:00:00Z', '2026-06-20T00:00:00Z'),
    exam('open-soon', '2026-06-15T00:00:00Z', '2026-06-16T00:00:00Z'),
    exam('later', '2026-07-10T00:00:00Z', '2026-07-11T00:00:00Z'),
    exam('soon', '2026-06-20T00:00:00Z', '2026-06-21T00:00:00Z'),
    exam('closed-recent', '2026-06-10T00:00:00Z', '2026-06-11T00:00:00Z'),
  ];
  it('is decided by the schedule', () => {
    expect(list.map((e) => availability(e, now))).toEqual(['CLOSED', 'OPEN', 'OPEN', 'UPCOMING', 'UPCOMING', 'CLOSED']);
    expect(availability(exam('x', '2026-06-15T12:00:00Z', '2026-06-16T00:00:00Z'), now)).toBe('OPEN'); // opens at this instant
    expect(availability(exam('y', '2026-06-14T00:00:00Z', '2026-06-15T12:00:00Z'), now)).toBe('CLOSED'); // closes at this instant
  });
  it('filters and counts', () => {
    const ids = (f: Parameters<typeof matchesExamFilter>[1]) => list.filter((e) => matchesExamFilter(e, f, now)).map((e) => e.id);
    expect(ids('ALL')).toHaveLength(6);
    expect(ids('OPEN')).toEqual(['open-late', 'open-soon']);
    expect(ids('UPCOMING')).toEqual(['later', 'soon']);
    expect(ids('CLOSED')).toEqual(['closed', 'closed-recent']);
  });
  it('lists open first, then upcoming, then closed', () => {
    expect(sortExams(list, now).map((e) => e.id)).toEqual(['open-soon', 'open-late', 'soon', 'later', 'closed-recent', 'closed']);
  });
});

describe('exam facts', () => {
  it('reads question count, negative marking and the attempt limit from the list', () => {
    const e = exam('e', 'a', 'b', { attemptLimit: 3, questionCount: 2, maxNegativeMarks: 0.5 });
    expect(policyFacts(e)).toEqual({ questionCount: 2, negativeMarking: 'Some questions lose up to 0.5 mark(s) for a wrong answer', attemptLimit: 3 });
    expect(policyFacts(exam('e', 'a', 'b', { maxNegativeMarks: 0 })).negativeMarking).toBe('None');
  });
  it('does not guess what the list did not send', () => {
    expect(policyFacts(exam('e', 'a', 'b'))).toEqual({ questionCount: null, negativeMarking: null, attemptLimit: 1 });
  });
  it('ends an attempt at the duration or the window end, whichever is first', () => {
    expect(attemptEnd({ durationMinutes: 60, endAt: '2026-06-16T00:00:00Z' }, now).toISOString()).toBe('2026-06-15T13:00:00.000Z');
    expect(attemptEnd({ durationMinutes: 60, endAt: '2026-06-15T12:20:00Z' }, now).toISOString()).toBe('2026-06-15T12:20:00.000Z');
  });
});

describe('answers', () => {
  it('saves an emptied answer as {} so the API does not score it as wrong', () => {
    expect(normalizeAnswer('MCQ_MULTIPLE', { selectedOptionSequences: [] })).toEqual({});
    expect(normalizeAnswer('SHORT_ANSWER', { textAnswer: '   ' })).toEqual({});
    expect(normalizeAnswer('NUMERICAL', { numericValue: Number.NaN })).toEqual({});
    expect(normalizeAnswer('MATCH_FOLLOWING', { pairs: [] })).toEqual({});
    expect(normalizeAnswer('TRUE_FALSE', { selectedAnswer: false })).toEqual({ selectedAnswer: false }); // false is an answer
    expect(normalizeAnswer('NUMERICAL', { numericValue: 0 })).toEqual({ numericValue: 0 }); // so is zero
  });
  it('keeps only the field the API reads for each type', () => {
    expect(normalizeAnswer('MCQ_SINGLE', { selectedOptionSequence: 2, other: 'x' })).toEqual({ selectedOptionSequence: 2 });
    expect(normalizeAnswer('IMAGE_BASED', { textAnswer: 'x' })).toEqual({});
  });
  it('knows which questions it can show', () => {
    expect(isSupported(question('MCQ_SINGLE'))).toBe(true);
    expect(isSupported(question('MCQ_SINGLE', { options: [] }))).toBe(false);
    expect(isSupported(question('ORDERING'))).toBe(false);
    expect(isSupported(question('ORDERING', { questionData: { items: ['a', 'b'] } }))).toBe(true);
    expect(isSupported(question('MATCH_FOLLOWING', { questionData: { leftItems: ['H'], rightItems: ['Hydrogen'] } }))).toBe(true);
    for (const type of ['IMAGE_BASED', 'AUDIO_BASED', 'CASE_STUDY', 'MATH_EQUATION'] as const) expect(isSupported(question(type))).toBe(false);
  });
  it('never counts an unsupported or blank question as answered', () => {
    expect(isAnswered(question('TRUE_FALSE'), { selectedAnswer: true })).toBe(true);
    expect(isAnswered(question('TRUE_FALSE'), {})).toBe(false);
    expect(isAnswered(question('IMAGE_BASED'), { textAnswer: 'x' })).toBe(false);
  });
  it('summarises answered, unanswered and review', () => {
    const qs = [question('TRUE_FALSE', {}, { id: '1', questionId: 'a', sequenceNumber: 2 }), question('SHORT_ANSWER', {}, { id: '2', questionId: 'b', sequenceNumber: 1 }), question('IMAGE_BASED', {}, { id: '3', questionId: 'c', sequenceNumber: 3 })];
    const s = summarize(qs, { a: { data: { selectedAnswer: true }, review: true }, b: { data: {}, review: false } });
    expect(s.rows.map((r) => r.q.questionId)).toEqual(['b', 'a', 'c']);
    expect([s.answered, s.unanswered.map((r) => r.number), s.review.map((r) => r.number), s.unsupported.map((r) => r.number)]).toEqual([1, [1, 3], [2], [3]]);
  });
  it('restores answers and the review flag from the server', () => {
    const attempt = { questions: [question('TRUE_FALSE', {}, { answer: { answerData: { selectedAnswer: true, markedForReview: true }, awardedMarks: null, isCorrect: null } }), question('SHORT_ANSWER')] } as unknown as Attempt;
    expect(draftsFrom(attempt)).toEqual({ 'q-TRUE_FALSE': { data: { selectedAnswer: true }, review: true }, 'q-SHORT_ANSWER': { data: {}, review: false } });
  });
});

describe('time', () => {
  it('counts down from the server deadline', () => {
    expect(remainingMs('2026-06-15T12:30:00Z', now.getTime())).toBe(30 * 60_000);
    expect(remainingMs('2026-06-15T11:59:00Z', now.getTime())).toBeLessThan(0);
  });
  it('formats clocks', () => {
    expect(formatClock(65_000)).toBe('01:05');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(-5000)).toBe('00:00');
    expect(formatClock(1)).toBe('00:01'); // never shows 00:00 while time remains
  });
  it('speaks clocks', () => {
    expect(spokenClock(245_000)).toBe('4 minutes 5 seconds');
    expect(spokenClock(3_600_000)).toBe('1 hour');
    expect(spokenClock(0)).toBe('0 seconds');
  });
});

describe('result outcome', () => {
  const withAnswer = (answer: AttemptQuestion['answer']) => question('MCQ_SINGLE', {}, { answer });
  it('describes what the API released without revealing the key', () => {
    expect(outcome(withAnswer({ answerData: { selectedOptionSequence: 2 }, awardedMarks: 2, isCorrect: true }))).toBe('Correct');
    expect(outcome(withAnswer({ answerData: { selectedOptionSequence: 1 }, awardedMarks: -0.5, isCorrect: false }))).toBe('Incorrect');
    expect(outcome(withAnswer({ answerData: { textAnswer: 'x' }, awardedMarks: 1, isCorrect: false }))).toBe('Awarded'); // partial manual marks
    expect(outcome(withAnswer({ answerData: { textAnswer: 'x' }, awardedMarks: null, isCorrect: null }))).toBe('Awaiting marking');
    expect(outcome(withAnswer(null))).toBe('Not answered');
    expect(outcome(withAnswer({ answerData: { markedForReview: true }, awardedMarks: 0, isCorrect: false }))).toBe('Incorrect');
  });
});

describe("the student's own attempts", () => {
  const sat = (over: Partial<NonNullable<Examination['attempts']>[number]> = {}) => ({
    id: 'a1', attemptNumber: 1, attemptStatus: 'SUBMITTED', resultStatus: 'PENDING', startedAt: '2026-06-15T10:00:00Z',
    submittedAt: '2026-06-15T10:30:00Z', serverDeadlineAt: '2026-06-15T11:00:00Z', totalMarks: 10, marksObtained: null, ...over,
  });
  const open = (extra: Partial<Examination>) => exam('e', '2026-06-15T00:00:00Z', '2026-06-20T00:00:00Z', extra);
  const inFilters = (e: Examination) => (['OPEN', 'IN_PROGRESS', 'COMPLETED', 'RESULTS'] as const).filter((f) => matchesExamFilter(e, f, now));

  it('separates available, running, completed and released', () => {
    expect(inFilters(open({ attempts: [] }))).toEqual(['OPEN']);
    expect(inFilters(open({ attempts: [sat()] }))).toEqual(['COMPLETED']);
    expect(inFilters(open({ attemptLimit: 2, attempts: [sat({ resultStatus: 'PUBLISHED' })] }))).toEqual(['OPEN', 'COMPLETED', 'RESULTS']);
    expect(inFilters(open({ attempts: [sat({ attemptStatus: 'IN_PROGRESS', serverDeadlineAt: '2026-06-15T13:00:00Z' })] }))).toEqual(['IN_PROGRESS']);
  });
  it('counts an attempt past its deadline as finished, and picks the latest released result', () => {
    expect(progressOf(open({ attempts: [sat({ attemptStatus: 'IN_PROGRESS' })] }), now)).toMatchObject({ running: null, finished: 1, left: 0 });
    const two = open({ attemptLimit: 3, attempts: [sat({ resultStatus: 'PUBLISHED' }), sat({ id: 'a2', attemptNumber: 2, resultStatus: 'PUBLISHED' })] });
    expect(progressOf(two, now)).toMatchObject({ used: 2, left: 1, released: { id: 'a2' } });
  });
});

describe('answers in words', () => {
  const options = [{ optionText: 'Two', sequenceNumber: 1 }, { optionText: 'Four', sequenceNumber: 2 }];
  it('describes what the student gave, or nothing', () => {
    expect(answerText(question('MCQ_MULTIPLE', { options }), { selectedOptionSequences: [1, 2] })).toBe('Two, Four');
    expect(answerText(question('TRUE_FALSE'), { selectedAnswer: false })).toBe('False');
    expect(answerText(question('ORDERING'), { orderedItems: ['a', 'b'] })).toBe('a → b');
    expect(answerText(question('SHORT_ANSWER'), {})).toBeNull();
  });
  it('shows a key only when the API sent one', () => {
    expect(correctAnswerText(question('MCQ_SINGLE', { options, questionData: { correctOptionSequence: 2 } }))).toBe('Four');
    expect(correctAnswerText(question('NUMERICAL', { questionData: { correctValue: 9.8, tolerance: 0.1 } }))).toBe('9.8 (±0.1)');
    expect(correctAnswerText(question('MATCH_FOLLOWING', { questionData: { pairs: [{ left: 'a', right: 'b' }] } }))).toBe('a → b');
    for (const type of ['MCQ_SINGLE', 'MCQ_MULTIPLE', 'TRUE_FALSE', 'NUMERICAL', 'FILL_BLANK', 'MATCH_FOLLOWING', 'ORDERING'] as const) {
      expect(correctAnswerText(question(type, { questionData: {} }))).toBeNull();
    }
  });
});