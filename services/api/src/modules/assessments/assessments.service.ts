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
  ExaminationAttemptRecord,
  QuestionType,
} from './interfaces/assessments.interfaces';
import { AnswerEvaluationService } from './services/answer-evaluation.service';
import { QuestionValidationService } from './services/question-validation.service';

export const ASSESSMENTS_REPOSITORY = 'ASSESSMENTS_REPOSITORY';

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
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
  ) {}

  // ---------------------------------------------------------------------------
  // Question Bank & Questions
  // ---------------------------------------------------------------------------

  async createQuestionBank(dto: CreateQuestionBankDto, actor: AuthenticatedUser) {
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
    const quizQuestions = [];
    let totalMarks = 0;
    for (const item of dto.questions) {
      const q = await this.repo.getQuestionById(item.questionId);
      if (!q) throw new NotFoundException(`Question ${item.questionId} not found.`);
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

  async publishQuiz(quizId: string, actor: AuthenticatedUser) {
    const quiz = await this.getQuiz(quizId);
    if (!this.isAdmin(actor) && quiz.createdBy !== actor.userId) {
      throw new ForbiddenException('You do not own this quiz.');
    }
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

    const questionDefs = [];
    let totalMarks = 0;
    for (const item of dto.questions) {
      const q = await this.repo.getQuestionById(item.questionId);
      if (!q) throw new NotFoundException(`Question ${item.questionId} not found.`);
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
    return this.repo.updateExamination(examId, { status: 'CANCELLED' });
  }

  async listStudentExaminations(actor: AuthenticatedUser) {
    return this.repo.listExaminationsForStudent(actor.userId);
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
    const exam = await this.assertStudentTargetedForExam(examId, actor.userId);
    const now = new Date();
    if (now < exam.startAt || now > exam.endAt) {
      throw new BadRequestException('Examination is outside its scheduled availability window.');
    }

    const attempts = await this.repo.listAttemptsByExamAndStudent(examId, actor.userId);
    const activeAttempt = attempts.find((a) => a.attemptStatus === 'IN_PROGRESS');
    if (activeAttempt) {
      // Reconnection returns existing attempt and serverDeadlineAt (never resets timer!)
      return this.sanitizeAttemptForStudent(activeAttempt);
    }

    const attemptLimit = Number(exam.examinationPolicy?.attemptLimit ?? 1);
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

    return this.sanitizeAttemptForStudent(attempt);
  }

  async getAttemptForStudent(attemptId: string, actor: AuthenticatedUser) {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt) throw new NotFoundException(`Attempt ${attemptId} not found.`);
    if (attempt.studentId !== actor.userId && !this.isAdmin(actor)) {
      throw new ForbiddenException('Cross-student examination attempt access is denied.');
    }

    if (attempt.attemptStatus === 'IN_PROGRESS' && new Date() > attempt.serverDeadlineAt) {
      const autoSubmitted = await this.finalizeSubmission(attempt, 'AUTO_SUBMITTED', actor.userId);
      return this.sanitizeAttemptForStudent(autoSubmitted);
    }

    return this.sanitizeAttemptForStudent(attempt);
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

    return this.repo.upsertAttemptAnswer({
      attemptQuestionId: attemptQuestion.id,
      answerData: {
        ...dto.answerData,
        markedForReview: dto.markedForReview ?? false,
      },
    });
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
    return this.sanitizeAttemptForStudent(finalized);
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
    return attempt;
  }

  async listPendingEvaluations(examId: string, actor: AuthenticatedUser) {
    const exam = await this.getExamination(examId);
    if (!this.isAdmin(actor) && exam.createdBy !== actor.userId) {
      throw new ForbiddenException('Only assigned examiner or admin can view pending evaluations.');
    }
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

    for (const item of dto.evaluations) {
      const aq = (attempt.questions ?? []).find((q) => q.id === item.attemptQuestionId);
      if (!aq) throw new NotFoundException(`Attempt question ${item.attemptQuestionId} not found.`);
      if (item.awardedMarks > aq.marks) {
        throw new BadRequestException(
          `Awarded marks (${item.awardedMarks}) cannot exceed question marks (${aq.marks}).`,
        );
      }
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
    const updated = await this.repo.updateAttempt(attemptId, {
      marksObtained: totalObtained,
      resultStatus: 'EVALUATED',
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

    const percentage =
      attempt.totalMarks > 0
        ? Number(((attempt.marksObtained / attempt.totalMarks) * 100).toFixed(2))
        : 0;
    const passStatus = attempt.marksObtained >= exam.passingMarks ? 'PASS' : 'FAIL';
    const now = new Date();

    const result = await this.repo.upsertExaminationResult({
      attemptId: attempt.id,
      studentId: attempt.studentId,
      totalMarks: attempt.totalMarks,
      marksObtained: attempt.marksObtained,
      percentage,
      passStatus,
      publishedAt: now,
    });

    await this.repo.updateAttempt(attemptId, {
      attemptStatus: 'EVALUATED',
      resultStatus: 'PUBLISHED',
    });

    await this.repo.appendExamAuditLog({
      examinationId: exam.id,
      actorUserId: actor.userId,
      action: 'PUBLISH_RESULT',
      eventData: { attemptId, marksObtained: attempt.marksObtained, passStatus },
    });

    return result;
  }

  private async finalizeSubmission(
    attempt: ExaminationAttemptRecord,
    status: 'SUBMITTED' | 'AUTO_SUBMITTED',
    actorUserId: string,
  ): Promise<ExaminationAttemptRecord> {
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
      attemptStatus: status,
      submittedAt: new Date(),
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

  private sanitizeAttemptForStudent(attempt: ExaminationAttemptRecord): ExaminationAttemptRecord {
    const isPublished = attempt.resultStatus === 'PUBLISHED';
    return {
      ...attempt,
      marksObtained: isPublished ? attempt.marksObtained : 0,
      questions: (attempt.questions ?? []).map((q) => {
        const snap = q.questionSnapshot as {
          questionType: QuestionType;
          questionText: string;
          questionData: Record<string, unknown>;
          options: unknown[];
          explanation?: string | null;
        };
        return {
          ...q,
          questionSnapshot: isPublished
            ? snap
            : {
                questionType: snap.questionType,
                questionText: snap.questionText,
                questionData: this.validation.stripAnswerKeysForStudent(
                  snap.questionType,
                  snap.questionData ?? {},
                ),
                options: snap.options,
              },
        };
      }),
    };
  }

  private async assertStudentTargetedForExam(examId: string, studentId: string) {
    const exam = await this.getExamination(examId);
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

  private isAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.has(r));
  }
}
