import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { AssessmentsService } from '../assessments.service';
import { AnswerEvaluationService } from '../services/answer-evaluation.service';
import { QuestionValidationService } from '../services/question-validation.service';

// What a student can see of an examination, and when.
const HOUR = 3_600_000;
const student = { userId: 'student-1', roles: ['STUDENT'] } as never;
const admin = { userId: 'admin-1', roles: ['PLATFORM_ADMIN'] } as never;

const PAIRS = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => ({ left: `left-${k}`, right: `right-${k}` }));
const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

function question(id: string, snapshot: Record<string, unknown>) {
  return {
    id,
    attemptId: 'attempt-1',
    questionId: `q-${id}`,
    questionVersion: 1,
    questionSnapshot: { questionText: id, options: [], explanation: 'SECRET-EXPLANATION', ...snapshot },
    marks: 2,
    negativeMarks: 0,
    sequenceNumber: 1,
    answer: {
      id: `a-${id}`,
      attemptQuestionId: id,
      answerData: { selectedOptionSequence: 2 },
      awardedMarks: 2,
      isCorrect: true,
      evaluationStatus: 'AUTO_EVALUATED',
      savedAt: new Date(),
      evaluatedAt: new Date(),
    },
  };
}

function setup({ resultStatus = 'PUBLISHED', windowClosed = false, attemptStatus = 'SUBMITTED' } = {}) {
  const exam = {
    id: 'exam-1',
    title: 'Paper',
    description: null,
    courseId: null,
    subjectId: null,
    durationMinutes: 30,
    totalMarks: 6,
    passingMarks: 3,
    startAt: new Date(Date.now() - 2 * HOUR),
    endAt: new Date(Date.now() + (windowClosed ? -HOUR : HOUR)),
    status: 'PUBLISHED',
    createdBy: 'tutor-1',
    examinationPolicy: {
      attemptLimit: 2,
      questions: [{ questionId: 'SECRET-QUESTION-ID', marks: 6, negativeMarks: 0.5 }],
    },
    targets: [{ id: 't', examinationId: 'exam-1', targetType: 'STUDENT', targetId: 'SECRET-OTHER-STUDENT' }],
  };
  const attempt = {
    id: 'attempt-1',
    examinationId: 'exam-1',
    studentId: 'student-1',
    attemptNumber: 1,
    attemptStatus,
    startedAt: new Date(),
    submittedAt: new Date(),
    serverDeadlineAt: new Date(Date.now() + HOUR),
    totalMarks: 6,
    marksObtained: 4,
    resultStatus,
    createdAt: new Date(),
    result: { marksObtained: 4, totalMarks: 6, percentage: 66.67, passStatus: 'PASS' },
    questions: [
      question('mcq', {
        questionType: 'MCQ_SINGLE',
        questionData: { correctOptionSequence: 2 },
        options: [{ id: 'o1', optionText: 'A', sequenceNumber: 1, optionData: { isCorrect: 'SECRET-OPTION' } }],
      }),
      question('match', { questionType: 'MATCH_FOLLOWING', questionData: { pairs: PAIRS } }),
      question('order', { questionType: 'ORDERING', questionData: { items: ORDER, correctOrder: ORDER } }),
    ],
  };
  const repo = {
    listExaminationsForStudent: jest.fn().mockResolvedValue([exam]),
    listAttemptsByExamAndStudent: jest.fn().mockResolvedValue([attempt]),
    getExaminationById: jest.fn().mockResolvedValue(exam),
    getAttemptById: jest.fn().mockResolvedValue(attempt),
    upsertAttemptAnswer: jest.fn().mockResolvedValue(attempt.questions[0].answer),
  };
  const service = new AssessmentsService(
    repo as never,
    new QuestionValidationService(),
    new AnswerEvaluationService(),
    new PrivateObjectStorageAdapter(),
    { isTutorAssignedToCourse: async () => true, isUserEnrolledInCourse: async () => true },
  );
  return { service, exam, attempt };
}

const SECRETS = /SECRET|correctOptionSequence|correctOrder|"pairs"|"isCorrect":true|"awardedMarks":2/;

describe('examination list', () => {
  it('sends no other student, question definition or policy', async () => {
    const [row] = await setup().service.listStudentExaminations(student);

    expect(JSON.stringify(row)).not.toMatch(/SECRET|targets|examinationPolicy|createdBy|tutor-1/);
    expect(row).toMatchObject({ attemptLimit: 2, questionCount: 1, maxNegativeMarks: 0.5 });
    expect(row.attempts).toEqual([expect.objectContaining({ id: 'attempt-1', resultStatus: 'PUBLISHED', marksObtained: 4 })]);
  });

  it('withholds marks from the attempt summary until the result is published', async () => {
    const [row] = await setup({ resultStatus: 'PENDING' }).service.listStudentExaminations(student);
    expect(row.attempts[0].marksObtained).toBeNull();
  });
});

describe('answer release', () => {
  it.each([
    ['published while the window is open', { resultStatus: 'PUBLISHED', windowClosed: false }],
    ['unpublished after the window closed', { resultStatus: 'EVALUATED', windowClosed: true }],
    ['pending', { resultStatus: 'PENDING', windowClosed: false }],
  ])('keeps keys and per-question marking back when %s', async (_name, options) => {
    const { service } = setup(options);
    const view = await service.getAttemptForStudent('attempt-1', student);

    expect(view.answersReleased).toBe(false);
    expect(JSON.stringify(view)).not.toMatch(SECRETS);
    expect(view.questions[0].answer).toMatchObject({
      answerData: { selectedOptionSequence: 2 },
      isCorrect: null,
      awardedMarks: null,
    });
  });

  it('keeps them back from the submit and result responses too', async () => {
    const result = await setup().service.getAttemptResult('attempt-1', student);
    expect(JSON.stringify(result)).not.toMatch(SECRETS);
    expect(result).toMatchObject({ marksObtained: 4, result: { passStatus: 'PASS' } });

    const { service } = setup({ attemptStatus: 'IN_PROGRESS' });
    expect(JSON.stringify(await service.submitAttempt('attempt-1', student).catch(() => ({})))).not.toMatch(SECRETS);
  });

  it('does not echo marking back when an answer is saved', async () => {
    const { service } = setup({ attemptStatus: 'IN_PROGRESS', resultStatus: 'PENDING' });
    const saved = await service.saveAttemptAnswer('attempt-1', 'q-mcq', { answerData: {} }, student);
    expect(saved).toMatchObject({ isCorrect: null, awardedMarks: null });
  });

  it('gives no score or result object before publication', async () => {
    const view = await setup({ resultStatus: 'EVALUATED' }).service.getAttemptForStudent('attempt-1', student);
    expect(view).toMatchObject({ marksObtained: 0, result: null });
  });

  it('releases keys, explanations and marking once published and closed, but never option data', async () => {
    const view = await setup({ windowClosed: true }).service.getAttemptResult('attempt-1', student);
    const text = JSON.stringify(view);

    expect(text).toContain('SECRET-EXPLANATION');
    expect(text).toContain('correctOptionSequence');
    expect(text).toContain('"isCorrect":true');
    expect(text).not.toContain('SECRET-OPTION');
  });

  it('still gives an administrator the stored record', async () => {
    const { service, attempt } = setup();
    await expect(service.getAttemptResult('attempt-1', admin)).resolves.toBe(attempt);
  });
});

describe('order of matching and ordering choices', () => {
  const validation = new QuestionValidationService();
  const right = (seed: string) =>
    validation.stripAnswerKeysForStudent('MATCH_FOLLOWING', { pairs: PAIRS }, seed).rightItems as string[];
  const items = (given: string[], seed: string) =>
    validation.stripAnswerKeysForStudent('ORDERING', { items: given, correctOrder: ORDER }, seed).items;

  it('does not follow the authored order', () => {
    expect(right('seed-1')).not.toEqual(PAIRS.map((p) => p.right));
    expect([...right('seed-1')].sort()).toEqual(PAIRS.map((p) => p.right));
  });

  it('is stable across reloads and independent of how the items were authored', () => {
    expect(right('seed-1')).toEqual(right('seed-1'));
    expect(items(ORDER, 'seed-1')).toEqual(items([...ORDER].reverse(), 'seed-1'));
  });
});
