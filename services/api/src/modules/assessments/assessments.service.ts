import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { PrivateObjectStorageAdapter } from '../learning-content/storage/private-object-storage.adapter';
import { LEARNING_CONTENT_REPOSITORY } from '../learning-content/learning-content.service';
import { LearningContentRepository } from '../learning-content/interfaces/learning-content.interfaces';
import {
  ApproveQuestionDto,
  CreateExaminationDto,
  CreateQuestionBankDto,
  CreateQuestionDto,
  CreateQuizDto,
  EvaluateAttemptDto,
  SaveAttemptAnswerDto,
  UpdateQuestionDto,
} from './dto/assessments.dto';
import {
  AssessmentsRepository,
  ExaminationAnswerRecord,
  ExaminationAttemptRecord,
  ExaminationRecord,
  QuestionType,
} from './interfaces/assessments.interfaces';
import { AnswerEvaluationService } from './services/answer-evaluation.service';
import { QuestionValidationService } from './services/question-validation.service';

export const ASSESSMENTS_REPOSITORY = 'ASSESSMENTS_REPOSITORY';

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'ACADEMIC_ADMIN',
  'PLATFORM_ADMIN',
  'ACADEMIC_MANAGER',
  'CONTENT_MANAGER',
  'INSTITUTION_ADMIN',
]);

@Injectable()
export class AssessmentsService {
  constructor(
    @Inject(ASSESSMENTS_REPOSITORY)
    private readonly repo: AssessmentsRepository,
    private readonly validation: QuestionValidationService,
    private readonly evaluator: AnswerEvaluationService,
    private readonly storage: PrivateObjectStorageAdapter,
    @Inject(LEARNING_CONTENT_REPOSITORY)
    private readonly courses: Pick<LearningContentRepository, 'isTutorAssignedToCourse' | 'isUserEnrolledInCourse'>,
  ) {}

  // ---------------------------------------------------------------------------
  // Question Bank & Questions
  // ---------------------------------------------------------------------------

  async createQuestionBank(dto: CreateQuestionBankDto, actor: AuthenticatedUser) {
    await this.assertCourseScope(dto.courseId, actor);
    // A platform bank is readable and usable by every tutor, so only an administrator can declare one.
    if (dto.ownershipType === 'PLATFORM' && !this.isAdmin(actor)) {
      throw new ForbiddenException('Only an administrator can create a platform question bank.');
    }
    return this.repo.createQuestionBank({
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      institutionId: dto.institutionId ?? null,
      subjectId: dto.subjectId ?? null,
      courseId: dto.courseId ?? null,
      ownershipType: dto.ownershipType ?? 'TUTOR',
      createdBy: actor.userId,
    });
  }

  async listQuestionBanks(actor: AuthenticatedUser) {
    return this.repo.listQuestionBanks(this.isAdmin(actor) ? undefined : actor.userId);
  }

  async getQuestionBankDetail(bankId: string, actor: AuthenticatedUser) {
    const bank = await this.repo.getQuestionBankById(bankId);
    if (!bank) throw new NotFoundException(`Question bank ${bankId} not found.`);
    if (!this.isAdmin(actor) && bank.createdBy !== actor.userId && bank.ownershipType !== 'PLATFORM') {
      throw new ForbiddenException('You do not have access to this question bank.');
    }
    const questions = await this.repo.listQuestionsByBank(bankId);
    return { ...bank, questions };
  }

  async createQuestion(bankId: string, dto: CreateQuestionDto, actor: AuthenticatedUser) {
    const bank = await this.repo.getQuestionBankById(bankId);
    if (!bank) throw new NotFoundException(`Question bank ${bankId} not found.`);
    if (!this.isAdmin(actor) && bank.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this question bank.');
    }

    await this.assertCourseScope(dto.courseId ?? bank.courseId, actor);
    this.validation.validateQuestionSchema(dto.questionType, dto.questionData, dto.options);

    return this.repo.createQuestion({
      questionBankId: bankId,
      subjectId: dto.subjectId ?? bank.subjectId,
      courseId: dto.courseId ?? bank.courseId,
      questionType: dto.questionType,
      difficultyLevel: dto.difficultyLevel ?? 'MEDIUM',
      questionText: this.storage.sanitizeText(dto.questionText.trim()),
      questionData: dto.questionData,
      explanation: dto.explanation ? this.storage.sanitizeText(dto.explanation.trim()) : null,
      defaultMarks: dto.defaultMarks ?? 1,
      defaultNegativeMarks: dto.defaultNegativeMarks ?? 0,
      languageCode: dto.languageCode ?? 'en',
      status: 'DRAFT',
      versionNumber: 1,
      createdBy: actor.userId,
      options: dto.options,
    });
  }

  async getQuestion(questionId: string, actor: AuthenticatedUser) {
    const q = await this.repo.getQuestionById(questionId);
    if (!q) throw new NotFoundException(`Question ${questionId} not found.`);
    if (!this.isAdmin(actor) && q.createdBy !== actor.userId) {
      throw new ForbiddenException('Students and unauthorized users cannot inspect raw question bank answer keys.');
    }
    return q;
  }

  async updateQuestion(questionId: string, dto: UpdateQuestionDto, actor: AuthenticatedUser) {
    const q = await this.repo.getQuestionById(questionId);
    if (!q) throw new NotFoundException(`Question ${questionId} not found.`);
    if (!this.isAdmin(actor) && q.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this question.');
    }
    const nextData = dto.questionData ?? q.questionData;
    const nextOptions = dto.options ?? q.options;
    this.validation.validateQuestionSchema(q.questionType, nextData, nextOptions);

    return this.repo.updateQuestion(
      questionId,
      {
        questionText: dto.questionText ? this.storage.sanitizeText(dto.questionText.trim()) : undefined,
        questionData: dto.questionData,
        explanation: dto.explanation !== undefined ? this.storage.sanitizeText(dto.explanation) : undefined,
        difficultyLevel: dto.difficultyLevel,
        defaultMarks: dto.defaultMarks,
        defaultNegativeMarks: dto.defaultNegativeMarks,
        versionNumber: q.versionNumber + 1,
      },
      dto.options,
    );
  }

  async submitQuestionForReview(questionId: string, actor: AuthenticatedUser) {
    const q = await this.repo.getQuestionById(questionId);
    if (!q) throw new NotFoundException(`Question ${questionId} not found.`);
    if (!this.isAdmin(actor) && q.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this question.');
    }
    return this.repo.updateQuestion(questionId, { status: 'IN_REVIEW' });
  }

  async approveQuestion(questionId: string, dto: ApproveQuestionDto, actor: AuthenticatedUser) {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenException('Academic Manager or Admin role required to approve questions.');
    }
    const q = await this.repo.getQuestionById(questionId);
    if (!q) throw new NotFoundException(`Question ${questionId} not found.`);
    await this.repo.createQuestionReview({
      questionId,
      reviewerId: actor.userId,
      reviewStatus: 'APPROVED',
      comments: dto.comments ?? null,
    });
    return this.repo.updateQuestion(questionId, { status: 'PUBLISHED' });
  }

  async archiveQuestion(questionId: string, actor: AuthenticatedUser) {
    const q = await this.repo.getQuestionById(questionId);
    if (!q) throw new NotFoundException(`Question ${questionId} not found.`);
    if (!this.isAdmin(actor) && q.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this question.');
    }
    return this.repo.updateQuestion(questionId, { status: 'ARCHIVED' });
  }

  // ---------------------------------------------------------------------------
  // Quizzes
  // ---------------------------------------------------------------------------

  async createQuiz(dto: CreateQuizDto, actor: AuthenticatedUser) {
    await this.assertCourseScope(dto.courseId, actor);
    const quizQuestions = [];
    let totalMarks = 0;
    for (const item of dto.questions) {
      const q = await this.repo.getQuestionById(item.questionId);
      if (!q) throw new NotFoundException(`Question ${item.questionId} not found.`);
      await this.assertUsableQuestion(q, actor);
      totalMarks += item.marks;
      quizQuestions.push({
        questionId: q.id,
        questionVersion: q.versionNumber,
        marks: item.marks,
        negativeMarks: item.negativeMarks ?? 0,
        sequenceNumber: item.sequenceNumber,
      });
    }

    return this.repo.createQuiz({
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      courseId: dto.courseId ?? null,
      subjectId: dto.subjectId ?? null,
      quizType: dto.quizType ?? 'PRACTICE',
      durationMinutes: dto.durationMinutes,
      totalMarks,
      passingMarks: dto.passingMarks ?? 0,
      attemptLimit: dto.attemptLimit ?? 3,
      randomiseQuestions: dto.randomiseQuestions ?? false,
      randomiseOptions: dto.randomiseOptions ?? false,
      resultPolicy: dto.resultPolicy ?? 'IMMEDIATE',
      status: 'DRAFT',
      createdBy: actor.userId,
      questions: quizQuestions,
    });
  }

  async listQuizzes(actor: AuthenticatedUser) {
    return this.repo.listQuizzes(this.isAdmin(actor) ? undefined : actor.userId);
  }

  async getQuiz(quizId: string) {
    const quiz = await this.repo.getQuizById(quizId);
    if (!quiz) throw new NotFoundException(`Quiz ${quizId} not found.`);
    return quiz;
  }

  /** For staff screens: the record holds question and target IDs, so it is limited to the course's tutors. */
  async viewQuiz(quizId: string, actor: AuthenticatedUser) {
    const quiz = await this.getQuiz(quizId);
    await this.assertCanView(quiz, actor);
    return quiz;
  }

  async viewExamination(examId: string, actor: AuthenticatedUser) {
    const exam = await this.getExamination(examId);
    await this.assertCanView(exam, actor);
    return exam;
  }

  async publishQuiz(quizId: string, actor: AuthenticatedUser) {
    const quiz = await this.getQuiz(quizId);
    if (!this.isAdmin(actor) && quiz.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this quiz.');
    }
    await this.assertCourseScope(quiz.courseId, actor);
    return this.repo.updateQuiz(quizId, { status: 'PUBLISHED' });
  }

  // ---------------------------------------------------------------------------
  // Examinations & Student Timed Attempts
  // ---------------------------------------------------------------------------

  async createExamination(dto: CreateExaminationDto, actor: AuthenticatedUser) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException('endAt must be strictly after startAt.');
    }
    await this.assertExaminationScope(dto, actor);

    const questionDefs = [];
    let totalMarks = 0;
    for (const item of dto.questions) {
      const q = await this.repo.getQuestionById(item.questionId);
      if (!q) throw new NotFoundException(`Question ${item.questionId} not found.`);
      await this.assertUsableQuestion(q, actor);
      totalMarks += item.marks;
      questionDefs.push({
        questionId: q.id,
        questionVersion: q.versionNumber,
        marks: item.marks,
        negativeMarks: item.negativeMarks ?? 0,
        sequenceNumber: item.sequenceNumber,
      });
    }

    const exam = await this.repo.createExamination({
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      courseId: dto.courseId ?? null,
      subjectId: dto.subjectId ?? null,
      durationMinutes: dto.durationMinutes,
      startAt,
      endAt,
      totalMarks,
      passingMarks: dto.passingMarks ?? 0,
      examinationPolicy: {
        ...(dto.examinationPolicy ?? {}),
        questions: questionDefs,
      },
      status: 'DRAFT',
      createdBy: actor.userId,
      targets: dto.targets,
    });

    await this.repo.appendExamAuditLog({
      examinationId: exam.id,
      actorUserId: actor.userId,
      action: 'CREATE_EXAMINATION',
    });

    return exam;
  }

  async listExaminations(actor: AuthenticatedUser) {
    return this.repo.listExaminations(this.isAdmin(actor) ? undefined : actor.userId);
  }

  async getExamination(examId: string) {
    const exam = await this.repo.getExaminationById(examId);
    if (!exam) throw new NotFoundException(`Examination ${examId} not found.`);
    return exam;
  }

  async publishExamination(examId: string, actor: AuthenticatedUser) {
    const exam = await this.getExamination(examId);
    if (!this.isAdmin(actor) && exam.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this examination.');
    }
    await this.assertCourseScope(exam.courseId, actor);
    if (exam.status === 'CANCELLED' || exam.status === 'CLOSED' || exam.status === 'RESULTS_PUBLISHED') {
      throw new BadRequestException(`Cannot publish an examination with status ${exam.status}.`);
    }
    const updated = await this.repo.updateExamination(examId, { status: 'PUBLISHED' });
    await this.repo.appendExamAuditLog({
      examinationId: examId,
      actorUserId: actor.userId,
      action: 'PUBLISH_EXAMINATION',
    });
    return updated;
  }

  async cancelExamination(examId: string, actor: AuthenticatedUser) {
    const exam = await this.getExamination(examId);
    if (!this.isAdmin(actor) && exam.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this examination.');
    }
    await this.assertCourseScope(exam.courseId, actor);
    return this.repo.updateExamination(examId, { status: 'CANCELLED' });
  }

  /**
   * Only what a student's list needs. The stored record also holds the question definitions and
   * every target's ID, neither of which may leave the server.
   */
  async listStudentExaminations(actor: AuthenticatedUser) {
    const exams = await this.repo.listExaminationsForStudent(actor.userId);
    return Promise.all(
      exams.map(async (exam) => {
        const attempts = await this.repo.listAttemptsByExamAndStudent(exam.id, actor.userId);
        const questions = Array.isArray(exam.examinationPolicy?.questions)
          ? (exam.examinationPolicy.questions as Array<{ negativeMarks?: number }>)
          : null;
        return {
          id: exam.id,
          title: exam.title,
          description: exam.description,
          courseId: exam.courseId,
          subjectId: exam.subjectId,
          durationMinutes: exam.durationMinutes,
          totalMarks: exam.totalMarks,
          passingMarks: exam.passingMarks,
          startAt: exam.startAt,
          endAt: exam.endAt,
          status: exam.status,
          attemptLimit: this.attemptLimit(exam),
          questionCount: questions ? questions.length : null,
          maxNegativeMarks: questions
            ? Math.max(0, ...questions.map((q) => Number(q.negativeMarks ?? 0)))
            : null,
          attempts: attempts.map((a) => ({
            id: a.id,
            attemptNumber: a.attemptNumber,
            attemptStatus: a.attemptStatus,
            resultStatus: a.resultStatus,
            startedAt: a.startedAt,
            submittedAt: a.submittedAt,
            serverDeadlineAt: a.serverDeadlineAt,
            totalMarks: a.totalMarks,
            marksObtained: a.resultStatus === 'PUBLISHED' ? a.marksObtained : null,
          })),
        };
      }),
    );
  }

  async getExamInstructions(examId: string, actor: AuthenticatedUser) {
    const exam = await this.assertStudentTargetedForExam(examId, actor.userId);
    return {
      examinationId: exam.id,
      title: exam.title,
      description: exam.description,
      durationMinutes: exam.durationMinutes,
      totalMarks: exam.totalMarks,
      passingMarks: exam.passingMarks,
      startAt: exam.startAt,
      endAt: exam.endAt,
      status: exam.status,
    };
  }

  async startExamination(examId: string, actor: AuthenticatedUser) {
    const exam = await this.assertStudentTargetedForExam(examId, actor.userId, 'sit');
    const now = new Date();
    if (now < exam.startAt || now > exam.endAt) {
      throw new BadRequestException('Examination is outside its scheduled availability window.');
    }

    const attempts = await this.repo.listAttemptsByExamAndStudent(examId, actor.userId);
    const activeAttempt = attempts.find((a) => a.attemptStatus === 'IN_PROGRESS');
    if (activeAttempt) {
      // Reconnection returns existing attempt and serverDeadlineAt (never resets timer!)
      return this.sanitizeAttemptForStudent(activeAttempt, exam);
    }

    const attemptLimit = this.attemptLimit(exam);
    if (attempts.length >= attemptLimit) {
      throw new BadRequestException('Maximum examination attempts reached.');
    }

    const rawQuestions = Array.isArray(exam.examinationPolicy?.questions)
      ? (exam.examinationPolicy.questions as Array<{
          questionId: string;
          questionVersion: number;
          marks: number;
          negativeMarks: number;
          sequenceNumber: number;
        }>)
      : [];

    const snapshots = [];
    for (const qDef of rawQuestions) {
      const q = await this.repo.getQuestionById(qDef.questionId);
      if (!q) continue;
      snapshots.push({
        questionId: q.id,
        questionVersion: qDef.questionVersion,
        questionSnapshot: {
          questionType: q.questionType,
          questionText: q.questionText,
          questionData: q.questionData,
          options: q.options ?? [],
          explanation: q.explanation,
        },
        marks: qDef.marks,
        negativeMarks: qDef.negativeMarks,
        sequenceNumber: qDef.sequenceNumber,
      });
    }

    const computedDeadline = new Date(
      Math.min(now.getTime() + exam.durationMinutes * 60_000, exam.endAt.getTime()),
    );

    const attempt = await this.repo.createAttempt({
      examinationId: exam.id,
      studentId: actor.userId,
      attemptNumber: attempts.length + 1,
      serverDeadlineAt: computedDeadline,
      totalMarks: exam.totalMarks,
      questions: snapshots,
    });

    await this.repo.appendExamAuditLog({
      examinationId: exam.id,
      actorUserId: actor.userId,
      action: 'START_ATTEMPT',
      eventData: { attemptId: attempt.id, serverDeadlineAt: computedDeadline.toISOString() },
    });

    return this.sanitizeAttemptForStudent(attempt, exam);
  }

  async getAttemptForStudent(attemptId: string, actor: AuthenticatedUser) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt) throw new NotFoundException(`Attempt ${attemptId} not found.`);
    if (attempt.studentId !== actor.userId && !this.isAdmin(actor)) {
      throw new ForbiddenException('Cross-student examination attempt access is denied.');
    }

    if (attempt.attemptStatus === 'IN_PROGRESS' && new Date() > attempt.serverDeadlineAt) {
      // If another request has just handed it in, show the attempt as it now stands.
      const autoSubmitted = await this.finalizeSubmission(attempt, 'AUTO_SUBMITTED', actor.userId);
      return this.studentView(autoSubmitted ?? (await this.repo.getAttemptById(attemptId))!);
    }

    return this.studentView(attempt);
  }

  async saveAttemptAnswer(
    attemptId: string,
    questionId: string,
    dto: SaveAttemptAnswerDto,
    actor: AuthenticatedUser,
  ) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt || attempt.studentId !== actor.userId) {
      throw new ForbiddenException('You can only save answers for your own attempt.');
    }
    if (attempt.attemptStatus !== 'IN_PROGRESS') {
      throw new ConflictException('Attempt is already submitted.');
    }
    if (new Date() > attempt.serverDeadlineAt) {
      await this.finalizeSubmission(attempt, 'AUTO_SUBMITTED', actor.userId);
      throw new ConflictException(
        'Server examination deadline expired; attempt has been automatically submitted.',
      );
    }

    const attemptQuestion = (attempt.questions ?? []).find((q) => q.questionId === questionId);
    if (!attemptQuestion) {
      throw new NotFoundException(`Question ${questionId} not part of this attempt.`);
    }

    const saved = await this.repo.upsertAttemptAnswer({
      attemptQuestionId: attemptQuestion.id,
      answerData: {
        ...dto.answerData,
        markedForReview: dto.markedForReview ?? false,
      },
    });
    return this.withoutMarking(saved);
  }

  async submitAttempt(attemptId: string, actor: AuthenticatedUser) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt || attempt.studentId !== actor.userId) {
      throw new ForbiddenException('You can only submit your own examination attempt.');
    }
    if (attempt.attemptStatus !== 'IN_PROGRESS') {
      throw new ConflictException('Attempt has already been submitted.');
    }
    const status = new Date() > attempt.serverDeadlineAt ? 'AUTO_SUBMITTED' : 'SUBMITTED';
    const finalized = await this.finalizeSubmission(attempt, status, actor.userId);
    if (!finalized) throw new ConflictException('Attempt has already been submitted.');
    return this.studentView(finalized);
  }

  async getAttemptResult(attemptId: string, actor: AuthenticatedUser) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt) throw new NotFoundException(`Attempt ${attemptId} not found.`);
    if (attempt.studentId !== actor.userId && !this.isAdmin(actor)) {
      throw new ForbiddenException('You do not have access to this examination result.');
    }
    if (attempt.resultStatus !== 'PUBLISHED' && !this.isAdmin(actor)) {
      throw new ForbiddenException('Examination results have not been published yet.');
    }
    return this.isAdmin(actor) ? attempt : this.studentView(attempt);
  }

  async listPendingEvaluations(examId: string, actor: AuthenticatedUser) {
    const exam = await this.getExamination(examId);
    if (!this.isAdmin(actor) && exam.createdBy !== actor.userId) {
      throw new ForbiddenException('Only assigned examiner or admin can view pending evaluations.');
    }
    await this.assertCourseScope(exam.courseId, actor);
    return this.repo.listPendingEvaluationAttempts(examId);
  }

  async evaluateAttemptManually(
    attemptId: string,
    dto: EvaluateAttemptDto,
    actor: AuthenticatedUser,
  ) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt) throw new NotFoundException(`Attempt ${attemptId} not found.`);
    const exam = await this.getExamination(attempt.examinationId);
    if (!this.isAdmin(actor) && exam.createdBy !== actor.userId) {
      throw new ForbiddenException('Only authorised examiner or admin can evaluate.');
    }
    await this.assertCourseScope(exam.courseId, actor);

    const marking = dto.evaluations.map((item) => {
      const aq = (attempt.questions ?? []).find((q) => q.id === item.attemptQuestionId);
      if (!aq) throw new NotFoundException(`Attempt question ${item.attemptQuestionId} not found.`);
      if (item.awardedMarks > aq.marks) {
        throw new BadRequestException(
          `Awarded marks (${item.awardedMarks}) cannot exceed question marks (${aq.marks}).`,
        );
      }
      return { item, aq };
    });

    // Marking is open only once the student has handed in, and closes when the result is released.
    // Holding the result at PENDING while marks are written also stops a release mid-way through.
    const claimed = await this.repo.transitionAttempt(
      attemptId,
      { attemptStatus: ['SUBMITTED', 'AUTO_SUBMITTED'], resultStatus: ['PENDING', 'EVALUATED'] },
      { resultStatus: 'PENDING' },
    );
    if (!claimed) {
      throw new ConflictException(
        attempt.resultStatus === 'PUBLISHED'
          ? 'This result has already been released and cannot be re-marked here.'
          : 'This attempt has not been handed in yet.',
      );
    }

    for (const { item, aq } of marking) {
      await this.repo.updateAnswerEvaluation({
        attemptQuestionId: aq.id,
        awardedMarks: item.awardedMarks,
        isCorrect: item.awardedMarks >= aq.marks,
        evaluationStatus: 'MANUAL_EVALUATED',
      });
    }

    const refreshed = (await this.repo.getAttemptById(attemptId))!;
    const totalObtained = (refreshed.questions ?? []).reduce(
      (sum, q) => sum + (q.answer?.awardedMarks ?? 0),
      0,
    );
    // The result is ready for release only when every question has a mark.
    const fullyMarked = (refreshed.questions ?? []).every(
      (q) =>
        q.answer?.evaluationStatus === 'AUTO_EVALUATED' || q.answer?.evaluationStatus === 'MANUAL_EVALUATED',
    );
    const updated = await this.repo.updateAttempt(attemptId, {
      marksObtained: totalObtained,
      resultStatus: fullyMarked ? 'EVALUATED' : 'PENDING',
    });
    await this.repo.appendExamAuditLog({
      examinationId: exam.id,
      actorUserId: actor.userId,
      action: 'EVALUATE_ATTEMPT',
      eventData: {
        attemptId,
        previousMarks: attempt.marksObtained,
        marksObtained: totalObtained,
        resultStatus: fullyMarked ? 'EVALUATED' : 'PENDING',
        questions: marking.map(({ item }) => ({ attemptQuestionId: item.attemptQuestionId, awardedMarks: item.awardedMarks })),
      },
    });
    return updated;
  }

  async publishAttemptResult(attemptId: string, actor: AuthenticatedUser) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt) throw new NotFoundException(`Attempt ${attemptId} not found.`);
    const exam = await this.getExamination(attempt.examinationId);
    if (!this.isAdmin(actor) && exam.createdBy !== actor.userId) {
      throw new ForbiddenException('Only authorised examiner or admin can publish results.');
    }
    await this.assertCourseScope(exam.courseId, actor);

    // Only a handed-in, fully marked result can be released, and only once.
    const claimed = await this.repo.transitionAttempt(
      attemptId,
      { attemptStatus: ['SUBMITTED', 'AUTO_SUBMITTED'], resultStatus: ['EVALUATED'] },
      { attemptStatus: 'EVALUATED', resultStatus: 'PUBLISHED' },
    );
    if (!claimed) {
      throw new ConflictException(
        attempt.attemptStatus === 'IN_PROGRESS'
          ? 'The student is still sitting this examination.'
          : attempt.resultStatus === 'PUBLISHED'
            ? 'This result has already been released.'
            : 'Mark every written answer before releasing this result.',
      );
    }

    // Marks are read after the claim, so they are the ones that were final when it was taken.
    const marked = (await this.repo.getAttemptById(attemptId))!;
    const percentage =
      marked.totalMarks > 0
        ? Number(((marked.marksObtained / marked.totalMarks) * 100).toFixed(2))
        : 0;
    const passStatus = marked.marksObtained >= exam.passingMarks ? 'PASS' : 'FAIL';

    let result;
    try {
      result = await this.repo.upsertExaminationResult({
        attemptId: marked.id,
        studentId: marked.studentId,
        totalMarks: marked.totalMarks,
        marksObtained: marked.marksObtained,
        percentage,
        passStatus,
        publishedAt: new Date(),
      });
    } catch (error) {
      // Leave the attempt ready to release again rather than shown as released with no result.
      await this.repo.updateAttempt(attemptId, { attemptStatus: attempt.attemptStatus, resultStatus: 'EVALUATED' });
      throw error;
    }

    await this.repo.appendExamAuditLog({
      examinationId: exam.id,
      actorUserId: actor.userId,
      action: 'PUBLISH_RESULT',
      eventData: { attemptId, marksObtained: marked.marksObtained, passStatus },
    });

    return result;
  }

  private async finalizeSubmission(
    attempt: ExaminationAttemptRecord,
    status: 'SUBMITTED' | 'AUTO_SUBMITTED',
    actorUserId: string,
  ): Promise<ExaminationAttemptRecord | null> {
    // Claim the hand-in first, so a double click, a retry or the deadline sweep grades it only once.
    const claimed = await this.repo.transitionAttempt(
      attempt.id,
      { attemptStatus: ['IN_PROGRESS'] },
      { attemptStatus: status, submittedAt: new Date(), resultStatus: 'PENDING' },
    );
    if (!claimed) return null;
    // Grade the answers as stored at the moment of hand-in.
    attempt = (await this.repo.getAttemptById(attempt.id)) ?? attempt;

    let totalObtained = 0;
    let hasManualPending = false;

    for (const aq of attempt.questions ?? []) {
      const snap = aq.questionSnapshot as {
        questionType: QuestionType;
        questionData: Record<string, unknown>;
      };
      const evalResult = this.evaluator.evaluateObjectiveAnswer({
        questionType: snap.questionType,
        questionData: snap.questionData ?? {},
        answerData: aq.answer?.answerData ?? {},
        marks: aq.marks,
        negativeMarks: aq.negativeMarks,
      });

      if (evalResult.evaluationStatus === 'AUTO_EVALUATED') {
        await this.repo.updateAnswerEvaluation({
          attemptQuestionId: aq.id,
          awardedMarks: evalResult.awardedMarks ?? 0,
          isCorrect: evalResult.isCorrect,
          evaluationStatus: 'AUTO_EVALUATED',
        });
        totalObtained += evalResult.awardedMarks ?? 0;
      } else {
        hasManualPending = true;
      }
    }

    const exam = await this.getExamination(attempt.examinationId);
    const autoPublish = !hasManualPending && exam.examinationPolicy?.autoPublishObjectiveResults !== false;

    const updated = await this.repo.updateAttempt(attempt.id, {
      marksObtained: totalObtained,
      resultStatus: autoPublish ? 'PUBLISHED' : hasManualPending ? 'PENDING' : 'EVALUATED',
    });

    if (autoPublish) {
      const pct =
        attempt.totalMarks > 0
          ? Number(((totalObtained / attempt.totalMarks) * 100).toFixed(2))
          : 0;
      await this.repo.upsertExaminationResult({
        attemptId: attempt.id,
        studentId: attempt.studentId,
        totalMarks: attempt.totalMarks,
        marksObtained: totalObtained,
        percentage: pct,
        passStatus: totalObtained >= exam.passingMarks ? 'PASS' : 'FAIL',
        publishedAt: new Date(),
      });
    }

    await this.repo.appendExamAuditLog({
      examinationId: exam.id,
      actorUserId,
      action: status === 'AUTO_SUBMITTED' ? 'AUTO_SUBMIT_ATTEMPT' : 'SUBMIT_ATTEMPT',
      eventData: { attemptId: attempt.id, totalObtained },
    });

    return (await this.repo.getAttemptById(attempt.id)) ?? updated;
  }

  private async studentView(attempt: ExaminationAttemptRecord) {
    return this.sanitizeAttemptForStudent(attempt, await this.getExamination(attempt.examinationId));
  }

  /**
   * Scores are shown once a result is published. Answer keys, explanations and per-question marking
   * wait until the examination window has also closed, so that nobody (this student on another
   * attempt, or a classmate) can still sit the paper with the answers in hand.
   */
  private sanitizeAttemptForStudent(attempt: ExaminationAttemptRecord, exam: ExaminationRecord) {
    const isPublished = attempt.resultStatus === 'PUBLISHED';
    const answersReleased = isPublished && new Date() > exam.endAt;
    return {
      ...attempt,
      marksObtained: isPublished ? attempt.marksObtained : 0,
      result: isPublished ? attempt.result : null,
      answersReleased,
      answersReleaseAt: exam.endAt,
      questions: (attempt.questions ?? []).map((q) => {
        const snap = q.questionSnapshot as {
          questionType: QuestionType;
          questionText: string;
          questionData: Record<string, unknown>;
          options?: Array<{ optionText: string; sequenceNumber: number }>;
          explanation?: string | null;
        };
        // Option records carry free-form data of their own, which is never sent.
        const options = (snap.options ?? []).map(({ optionText, sequenceNumber }) => ({
          optionText,
          sequenceNumber,
        }));
        return {
          ...q,
          answer: q.answer && !answersReleased ? this.withoutMarking(q.answer) : q.answer,
          questionSnapshot: answersReleased
            ? { ...snap, options }
            : {
                questionType: snap.questionType,
                questionText: snap.questionText,
                questionData: this.validation.stripAnswerKeysForStudent(
                  snap.questionType,
                  snap.questionData ?? {},
                  q.id,
                ),
                options,
              },
        };
      }),
    };
  }

  private withoutMarking(answer: ExaminationAnswerRecord): ExaminationAnswerRecord {
    return { ...answer, awardedMarks: null, isCorrect: null, evaluatedAt: null };
  }

  private attemptLimit(exam: ExaminationRecord) {
    return Number(exam.examinationPolicy?.attemptLimit ?? 1);
  }

  private async assertStudentTargetedForExam(examId: string, studentId: string, purpose: 'read' | 'sit' = 'read') {
    const exam = await this.getExamination(examId);
    // A student who has left the course can no longer sit its examinations; one they have sat stays readable.
    if (exam.courseId && !(await this.courses.isUserEnrolledInCourse(studentId, exam.courseId))) {
      const sat =
        purpose === 'read' &&
        (await this.repo.listAttemptsByExamAndStudent(examId, studentId)).some((a) => a.submittedAt !== null);
      if (!sat) throw new ForbiddenException('You are no longer enrolled in the course for this examination.');
    }
    if (exam.status !== 'PUBLISHED' && exam.status !== 'LIVE' && exam.status !== 'RESULTS_PUBLISHED') {
      throw new ForbiddenException('Examination is not published.');
    }
    const targeted = (exam.targets ?? []).some(
      (t) => t.targetType === 'STUDENT' && t.targetId === studentId,
    );
    const enrolledExams = await this.repo.listExaminationsForStudent(studentId);
    const inEnrolledList = enrolledExams.some((e) => e.id === examId);

    if (!targeted && !inEnrolledList) {
      throw new ForbiddenException('You are not allocated to this examination.');
    }
    return exam;
  }

  // A tutor's reach is decided by their course assignment on record, never by an ID in the request.

  private async assertCourseScope(courseId: string | null | undefined, actor: AuthenticatedUser) {
    if (!courseId || this.isAdmin(actor)) return;
    if (!(await this.courses.isTutorAssignedToCourse(actor.userId, courseId))) {
      throw new ForbiddenException('You are not assigned to this course.');
    }
  }

  private async assertCanView(record: { courseId?: string | null; createdBy: string }, actor: AuthenticatedUser) {
    if (this.isAdmin(actor)) return;
    if (record.courseId) return this.assertCourseScope(record.courseId, actor);
    if (record.createdBy !== actor.userId) throw new ForbiddenException('You do not have access to this assessment.');
  }

  /** A tutor may use their own questions and the platform's. */
  private async assertUsableQuestion(question: { createdBy: string; questionBankId: string }, actor: AuthenticatedUser) {
    if (this.isAdmin(actor) || question.createdBy === actor.userId) return;
    const bank = await this.repo.getQuestionBankById(question.questionBankId);
    if (bank?.ownershipType !== 'PLATFORM') throw new ForbiddenException('You cannot use another tutor’s question.');
  }

  /** A tutor sets an examination for one of their courses, aimed only at that course or students enrolled on it. */
  private async assertExaminationScope(dto: CreateExaminationDto, actor: AuthenticatedUser) {
    if (this.isAdmin(actor)) return;
    const { courseId } = dto;
    if (!courseId) throw new ForbiddenException('Choose one of your courses for this examination.');
    await this.assertCourseScope(courseId, actor);
    for (const target of dto.targets ?? []) {
      const inCourse =
        (target.targetType === 'COURSE_ENROLMENT' && target.targetId === courseId) ||
        (target.targetType === 'STUDENT' && (await this.courses.isUserEnrolledInCourse(target.targetId, courseId)));
      if (!inCourse) throw new ForbiddenException('An examination can only be set for students of its course.');
    }
  }

  private isAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.has(r));
  }
}
