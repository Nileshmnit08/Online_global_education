import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { AssessmentsService } from '../assessments.service';
import { AnswerEvaluationService } from '../services/answer-evaluation.service';
import { QuestionValidationService } from '../services/question-validation.service';
import { InMemoryAssessmentsRepository } from './in-memory-assessments.repository';

/** EDU-WEB-021: a tutor reaches assessments only for courses they are assigned to, whatever ID they send. */
const person = (role: string): AuthenticatedUser => ({
  userId: randomUUID(), sessionId: randomUUID(), roles: [role], email: `${role.toLowerCase()}@edu.test`, mobileNumber: null,
});

describe('assessment scope for tutors', () => {
  const tutorA = person('TUTOR');
  const tutorB = person('TUTOR');
  const admin = person('SUPER_ADMIN');
  const courseA = randomUUID();
  const courseB = randomUUID();
  const enrolledInA = randomUUID();
  const outsider = randomUUID();
  const assigned = new Map<string, string[]>([[tutorA.userId, [courseA]], [tutorB.userId, [courseB]]]);
  let service: AssessmentsService;

  beforeEach(() => {
    service = new AssessmentsService(
      new InMemoryAssessmentsRepository(),
      new QuestionValidationService(),
      new AnswerEvaluationService(),
      new PrivateObjectStorageAdapter(),
      {
        isTutorAssignedToCourse: async (userId: string, courseId: string) => !!assigned.get(userId)?.includes(courseId),
        isUserEnrolledInCourse: async (userId: string, courseId: string) => userId === enrolledInA && courseId === courseA,
      },
    );
  });

  const questionOf = async (who: AuthenticatedUser) => {
    const bank = await service.createQuestionBank({ name: 'Bank' }, who);
    const q = await service.createQuestion(bank.id, { questionType: 'TRUE_FALSE', questionText: 'Yes?', questionData: { correctAnswer: true } }, who);
    return q.id;
  };
  const exam = (who: AuthenticatedUser, questionId: string, over: Record<string, unknown> = {}) =>
    service.createExamination(
      {
        title: 'Test', courseId: courseA, durationMinutes: 30,
        startAt: new Date(Date.now() - 1000).toISOString(), endAt: new Date(Date.now() + 3600_000).toISOString(),
        questions: [{ questionId, marks: 2, sequenceNumber: 1 }],
        targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseA }],
        ...over,
      } as never,
      who,
    );
  const quiz = (who: AuthenticatedUser, questionId: string, over: Record<string, unknown> = {}) =>
    service.createQuiz({ title: 'Quiz', courseId: courseA, durationMinutes: 10, questions: [{ questionId, marks: 1, sequenceNumber: 1 }], ...over } as never, who);
  const forbidden = (work: Promise<unknown>) => expect(work).rejects.toMatchObject({ status: 403 });

  it('lets a tutor work on their own course', async () => {
    const q = await questionOf(tutorA);
    const mine = await exam(tutorA, q, { targets: [{ targetType: 'STUDENT', targetId: enrolledInA }] });
    await expect(service.publishExamination(mine.id, tutorA)).resolves.toMatchObject({ status: 'PUBLISHED' });
    await expect(service.viewExamination(mine.id, tutorA)).resolves.toMatchObject({ id: mine.id });
    const made = await quiz(tutorA, q);
    await expect(service.viewQuiz(made.id, tutorA)).resolves.toMatchObject({ id: made.id });
  });

  it('refuses a question bank, quiz or examination on another tutor’s course', async () => {
    const q = await questionOf(tutorA);
    await forbidden(service.createQuestionBank({ name: 'Theirs', courseId: courseB }, tutorA));
    await forbidden(service.createQuestionBank({ name: 'Shared', ownershipType: 'PLATFORM' }, tutorA));
    const bank = await service.createQuestionBank({ name: 'Mine' }, tutorA);
    await forbidden(service.createQuestion(bank.id, { questionType: 'TRUE_FALSE', questionText: 'x', questionData: { correctAnswer: true }, courseId: courseB }, tutorA));
    await forbidden(quiz(tutorA, q, { courseId: courseB }));
    await forbidden(exam(tutorA, q, { courseId: courseB, targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseB }] }));
  });

  it('refuses to aim an examination outside the named course', async () => {
    const q = await questionOf(tutorA);
    await forbidden(exam(tutorA, q, { courseId: undefined }));
    await forbidden(exam(tutorA, q, { targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseB }] }));
    await forbidden(exam(tutorA, q, { targets: [{ targetType: 'STUDENT', targetId: outsider }] }));
    await forbidden(exam(tutorA, q, { targets: [{ targetType: 'ACADEMIC_GROUP', targetId: randomUUID() }] }));
  });

  it('refuses another tutor’s questions', async () => {
    const theirs = await questionOf(tutorB);
    await forbidden(exam(tutorA, theirs));
    await forbidden(quiz(tutorA, theirs));
  });

  it('refuses to show another tutor’s quiz or examination by ID, and shows neither to a student', async () => {
    const q = await questionOf(tutorB);
    const theirExam = await exam(tutorB, q, { courseId: courseB, targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseB }] });
    const theirQuiz = await quiz(tutorB, q, { courseId: courseB });
    for (const who of [tutorA, person('STUDENT')]) {
      await forbidden(service.viewExamination(theirExam.id, who));
      await forbidden(service.viewQuiz(theirQuiz.id, who));
    }
    await expect(service.viewExamination(theirExam.id, admin)).resolves.toMatchObject({ id: theirExam.id });
  });

  it('stops a tutor who has been taken off the course from managing its examination', async () => {
    const q = await questionOf(tutorA);
    const mine = await exam(tutorA, q);
    assigned.set(tutorA.userId, []);
    try {
      await forbidden(service.publishExamination(mine.id, tutorA));
      await forbidden(service.cancelExamination(mine.id, tutorA));
      await forbidden(service.listPendingEvaluations(mine.id, tutorA));
    } finally {
      assigned.set(tutorA.userId, [courseA]);
    }
  });

  it('leaves administrators unrestricted', async () => {
    const q = await questionOf(tutorB);
    await expect(exam(admin, q, { courseId: courseB, targets: [{ targetType: 'STUDENT', targetId: outsider }] })).resolves.toBeDefined();
  });
});
