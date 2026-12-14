import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { AssessmentsService } from '../assessments.service';
import { AnswerEvaluationService } from '../services/answer-evaluation.service';
import { QuestionValidationService } from '../services/question-validation.service';
import { InMemoryAssessmentsRepository } from './in-memory-assessments.repository';

const COURSE = randomUUID();

describe('EDU-034: AssessmentsService Unit Tests', () => {
  let repo: InMemoryAssessmentsRepository;
  let service: AssessmentsService;

  const tutor: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'tutor@edu.test',
    mobileNumber: null,
  };
  const admin: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['ACADEMIC_MANAGER'],
    email: 'admin@edu.test',
    mobileNumber: null,
  };
  const student: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'student@edu.test',
    mobileNumber: null,
  };

  beforeEach(() => {
    repo = new InMemoryAssessmentsRepository();
    service = new AssessmentsService(
      repo,
      new QuestionValidationService(),
      new AnswerEvaluationService(),
      new PrivateObjectStorageAdapter(),
      // The tutor here teaches the course; scope rules have their own tests in tutor-scope.spec.ts.
      { isTutorAssignedToCourse: async () => true, isUserEnrolledInCourse: async () => true },
    );
  });

  it('validates question schemas, strips answer keys during exam, auto-evaluates objective types with negative marking & numerical tolerance, and supports manual descriptive grading', async () => {
    const bank = await service.createQuestionBank({ name: 'Physics & Dairy Bank' }, tutor);

    // Invalid MCQ without options must fail
    await expect(
      service.createQuestion(
        bank.id,
        {
          questionType: 'MCQ_SINGLE',
          questionText: 'Invalid',
          questionData: { correctOptionSequence: 1 },
        },
        tutor,
      ),
    ).rejects.toThrow(BadRequestException);

    const mcq = await service.createQuestion(
      bank.id,
      {
        questionType: 'MCQ_SINGLE',
        questionText: 'SI unit of force?',
        questionData: { correctOptionSequence: 1 },
        options: [
          { optionText: 'Newton', sequenceNumber: 1 },
          { optionText: 'Joule', sequenceNumber: 2 },
        ],
      },
      tutor,
    );

    const numerical = await service.createQuestion(
      bank.id,
      {
        questionType: 'NUMERICAL',
        questionText: 'Approximate value of g (m/s^2)?',
        questionData: { correctValue: 9.81, tolerance: 0.05 },
      },
      tutor,
    );

    const essay = await service.createQuestion(
      bank.id,
      {
        questionType: 'LONG_ANSWER',
        questionText: 'Explain ruminant digestion.',
        questionData: { rubric: 'Mention 4 compartments' },
      },
      tutor,
    );

    await service.submitQuestionForReview(mcq.id, tutor);
    await service.approveQuestion(mcq.id, { comments: 'OK' }, admin);

    const exam = await service.createExamination(
      {
        title: 'Midterm Assessment',
        courseId: COURSE,
        durationMinutes: 60,
        startAt: new Date(Date.now() - 60_000).toISOString(),
        endAt: new Date(Date.now() + 3600_000).toISOString(),
        passingMarks: 5,
        questions: [
          { questionId: mcq.id, marks: 4, negativeMarks: 1, sequenceNumber: 1 },
          { questionId: numerical.id, marks: 4, negativeMarks: 0, sequenceNumber: 2 },
          { questionId: essay.id, marks: 6, negativeMarks: 0, sequenceNumber: 3 },
        ],
        targets: [{ targetType: 'STUDENT', targetId: student.userId }],
      },
      tutor,
    );
    await service.publishExamination(exam.id, tutor);

    // Start exam -> answer keys must be stripped from student snapshot!
    const attempt = await service.startExamination(exam.id, student);
    expect(attempt.questions?.[0].questionSnapshot.questionData).not.toHaveProperty(
      'correctOptionSequence',
    );
    expect(attempt.questions?.[1].questionSnapshot.questionData).not.toHaveProperty('correctValue');

    // Reconnecting returns the same attempt and same serverDeadlineAt
    const resumed = await service.startExamination(exam.id, student);
    expect(resumed.id).toBe(attempt.id);

    // Save answers: wrong MCQ (-1), numerical within tolerance (+4), essay (manual pending)
    await service.saveAttemptAnswer(
      attempt.id,
      mcq.id,
      { answerData: { selectedOptionSequence: 2 } },
      student,
    );
    await service.saveAttemptAnswer(
      attempt.id,
      numerical.id,
      { answerData: { numericValue: 9.8 } },
      student,
    );
    await service.saveAttemptAnswer(
      attempt.id,
      essay.id,
      { answerData: { textAnswer: 'Rumen, reticulum, omasum, abomasum.' } },
      student,
    );

    const submitted = await service.submitAttempt(attempt.id, student);
    expect(submitted.resultStatus).toBe('PENDING');

    // Student cannot read unpublished result
    await expect(service.getAttemptResult(attempt.id, student)).rejects.toThrow(ForbiddenException);

    // Tutor evaluates essay (+5) -> total = -1 + 4 + 5 = 8 / 14
    const essayAttemptQ = attempt.questions!.find((q) => q.questionId === essay.id)!;
    const evaluated = await service.evaluateAttemptManually(
      attempt.id,
      { evaluations: [{ attemptQuestionId: essayAttemptQ.id, awardedMarks: 5 }] },
      tutor,
    );
    expect(evaluated.marksObtained).toBe(8);

    const publishedResult = await service.publishAttemptResult(attempt.id, tutor);
    expect(publishedResult.passStatus).toBe('PASS');
    expect(publishedResult.marksObtained).toBe(8);
  });

  it('auto-submits attempt when server deadline expires and rejects late answer saves', async () => {
    const bank = await service.createQuestionBank({ name: 'Timer Bank' }, tutor);
    const tf = await service.createQuestion(
      bank.id,
      {
        questionType: 'TRUE_FALSE',
        questionText: '2 + 2 = 4',
        questionData: { correctAnswer: true },
      },
      tutor,
    );
    const exam = await service.createExamination(
      {
        title: 'Timed Quiz',
        courseId: COURSE,
        durationMinutes: 10,
        startAt: new Date(Date.now() - 60_000).toISOString(),
        endAt: new Date(Date.now() + 3600_000).toISOString(),
        questions: [{ questionId: tf.id, marks: 2, sequenceNumber: 1 }],
        targets: [{ targetType: 'STUDENT', targetId: student.userId }],
      },
      tutor,
    );
    await service.publishExamination(exam.id, tutor);
    const attempt = await service.startExamination(exam.id, student);

    // Simulate server deadline expiration
    const rawAttempt = repo.attempts.get(attempt.id)!;
    rawAttempt.serverDeadlineAt = new Date(Date.now() - 1000);

    await expect(
      service.saveAttemptAnswer(attempt.id, tf.id, { answerData: { selectedAnswer: true } }, student),
    ).rejects.toThrow(ConflictException);

    const after = await service.getAttemptForStudent(attempt.id, student);
    expect(after.attemptStatus).toBe('AUTO_SUBMITTED');
  });
});
