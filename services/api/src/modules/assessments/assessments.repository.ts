import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  AssessmentsRepository,
  AttemptStatus,
  DifficultyLevel,
  ExaminationAnswerRecord,
  ExaminationAttemptQuestionRecord,
  ExaminationAttemptRecord,
  ExaminationRecord,
  ExaminationResultRecord,
  ExaminationStatus,
  QuestionBankRecord,
  QuestionRecord,
  QuestionStatus,
  QuestionType,
  QuizRecord,
  QuizStatus,
} from './interfaces/assessments.interfaces';

@Injectable()
export class PrismaAssessmentsRepository implements AssessmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createQuestionBank(input: {
    name: string;
    description?: string | null;
    institutionId?: string | null;
    subjectId?: string | null;
    courseId?: string | null;
    ownershipType: string;
    createdBy: string;
  }): Promise<QuestionBankRecord> {
    return this.prisma.questionBank.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        institutionId: input.institutionId ?? null,
        subjectId: input.subjectId ?? null,
        courseId: input.courseId ?? null,
        ownershipType: input.ownershipType,
        createdBy: input.createdBy,
        status: 'ACTIVE',
      },
    });
  }

  async listQuestionBanks(createdBy?: string): Promise<QuestionBankRecord[]> {
    return this.prisma.questionBank.findMany({
      where: createdBy ? { createdBy } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getQuestionBankById(bankId: string): Promise<QuestionBankRecord | null> {
    return this.prisma.questionBank.findUnique({ where: { id: bankId } });
  }

  async createQuestion(input: {
    questionBankId: string;
    subjectId?: string | null;
    courseId?: string | null;
    academicUnitId?: string | null;
    learningObjectiveId?: string | null;
    questionType: QuestionType;
    difficultyLevel: DifficultyLevel;
    questionText: string;
    questionData: Record<string, unknown>;
    explanation?: string | null;
    defaultMarks: number;
    defaultNegativeMarks: number;
    languageCode: string;
    status: QuestionStatus;
    versionNumber: number;
    createdBy: string;
    options?: Array<{ optionText: string; optionData?: Record<string, unknown>; sequenceNumber: number }>;
  }): Promise<QuestionRecord> {
    const row = await this.prisma.question.create({
      data: {
        questionBankId: input.questionBankId,
        subjectId: input.subjectId ?? null,
        courseId: input.courseId ?? null,
        academicUnitId: input.academicUnitId ?? null,
        learningObjectiveId: input.learningObjectiveId ?? null,
        questionType: input.questionType,
        difficultyLevel: input.difficultyLevel,
        questionText: input.questionText,
        questionData: input.questionData as object,
        explanation: input.explanation ?? null,
        defaultMarks: input.defaultMarks,
        defaultNegativeMarks: input.defaultNegativeMarks,
        languageCode: input.languageCode,
        status: input.status,
        versionNumber: input.versionNumber,
        createdBy: input.createdBy,
        options: input.options
          ? {
              create: input.options.map((o) => ({
                optionText: o.optionText,
                optionData: (o.optionData ?? {}) as object,
                sequenceNumber: o.sequenceNumber,
              })),
            }
          : undefined,
      },
      include: { options: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return this.mapQuestion(row);
  }

  async getQuestionById(questionId: string): Promise<QuestionRecord | null> {
    const row = await this.prisma.question.findUnique({
      where: { id: questionId },
      include: { options: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return row ? this.mapQuestion(row) : null;
  }

  async listQuestionsByBank(bankId: string): Promise<QuestionRecord[]> {
    const rows = await this.prisma.question.findMany({
      where: { questionBankId: bankId },
      orderBy: { createdAt: 'desc' },
      include: { options: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return rows.map((r) => this.mapQuestion(r));
  }

  async updateQuestion(
    questionId: string,
    patch: Partial<{
      questionText: string;
      questionData: Record<string, unknown>;
      explanation: string | null;
      difficultyLevel: DifficultyLevel;
      defaultMarks: number;
      defaultNegativeMarks: number;
      status: QuestionStatus;
      versionNumber: number;
    }>,
    options?: Array<{ optionText: string; optionData?: Record<string, unknown>; sequenceNumber: number }>,
  ): Promise<QuestionRecord> {
    if (options) {
      await this.prisma.questionOption.deleteMany({ where: { questionId } });
    }
    const row = await this.prisma.question.update({
      where: { id: questionId },
      data: {
        questionText: patch.questionText,
        questionData: patch.questionData as object | undefined,
        explanation: patch.explanation,
        difficultyLevel: patch.difficultyLevel,
        defaultMarks: patch.defaultMarks,
        defaultNegativeMarks: patch.defaultNegativeMarks,
        status: patch.status,
        versionNumber: patch.versionNumber,
        options: options
          ? {
              create: options.map((o) => ({
                optionText: o.optionText,
                optionData: (o.optionData ?? {}) as object,
                sequenceNumber: o.sequenceNumber,
              })),
            }
          : undefined,
      },
      include: { options: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return this.mapQuestion(row);
  }

  async createQuestionReview(input: {
    questionId: string;
    reviewerId: string;
    reviewStatus: string;
    comments?: string | null;
  }): Promise<void> {
    await this.prisma.questionReview.create({
      data: {
        questionId: input.questionId,
        reviewerId: input.reviewerId,
        reviewStatus: input.reviewStatus,
        comments: input.comments ?? null,
      },
    });
  }

  async createQuiz(input: {
    title: string;
    description?: string | null;
    courseId?: string | null;
    subjectId?: string | null;
    quizType: string;
    durationMinutes: number;
    totalMarks: number;
    passingMarks: number;
    attemptLimit: number;
    randomiseQuestions: boolean;
    randomiseOptions: boolean;
    resultPolicy: string;
    status: QuizStatus;
    createdBy: string;
    questions: Array<{
      questionId: string;
      questionVersion: number;
      marks: number;
      negativeMarks: number;
      sequenceNumber: number;
    }>;
  }): Promise<QuizRecord> {
    const row = await this.prisma.quiz.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        courseId: input.courseId ?? null,
        subjectId: input.subjectId ?? null,
        quizType: input.quizType,
        durationMinutes: input.durationMinutes,
        totalMarks: input.totalMarks,
        passingMarks: input.passingMarks,
        attemptLimit: input.attemptLimit,
        randomiseQuestions: input.randomiseQuestions,
        randomiseOptions: input.randomiseOptions,
        resultPolicy: input.resultPolicy,
        status: input.status,
        createdBy: input.createdBy,
        questions: { create: input.questions },
      },
      include: { questions: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return this.mapQuiz(row);
  }

  async listQuizzes(createdBy?: string): Promise<QuizRecord[]> {
    const rows = await this.prisma.quiz.findMany({
      where: createdBy ? { createdBy } : undefined,
      orderBy: { createdAt: 'desc' },
      include: { questions: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return rows.map((r) => this.mapQuiz(r));
  }

  async getQuizById(quizId: string): Promise<QuizRecord | null> {
    const row = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: { questions: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return row ? this.mapQuiz(row) : null;
  }

  async updateQuiz(
    quizId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      durationMinutes: number;
      passingMarks: number;
      status: QuizStatus;
    }>,
  ): Promise<QuizRecord> {
    const row = await this.prisma.quiz.update({
      where: { id: quizId },
      data: patch,
      include: { questions: { orderBy: { sequenceNumber: 'asc' } } },
    });
    return this.mapQuiz(row);
  }

  async createExamination(input: {
    title: string;
    description?: string | null;
    courseId?: string | null;
    subjectId?: string | null;
    durationMinutes: number;
    startAt: Date;
    endAt: Date;
    totalMarks: number;
    passingMarks: number;
    examinationPolicy: Record<string, unknown>;
    status: ExaminationStatus;
    createdBy: string;
    institutionId?: string | null;
    targets: Array<{ targetType: string; targetId: string }>;
  }): Promise<ExaminationRecord> {
    const row = await this.prisma.examination.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        courseId: input.courseId ?? null,
        subjectId: input.subjectId ?? null,
        durationMinutes: input.durationMinutes,
        startAt: input.startAt,
        endAt: input.endAt,
        totalMarks: input.totalMarks,
        passingMarks: input.passingMarks,
        examinationPolicy: input.examinationPolicy as object,
        status: input.status,
        createdBy: input.createdBy,
        institutionId: input.institutionId ?? null,
        targets: { create: input.targets },
      },
      include: { targets: true },
    });
    return this.mapExam(row);
  }

  async listExaminations(createdBy?: string): Promise<ExaminationRecord[]> {
    const rows = await this.prisma.examination.findMany({
      where: createdBy ? { createdBy } : undefined,
      orderBy: { startAt: 'asc' },
      include: { targets: true },
    });
    return rows.map((r) => this.mapExam(r));
  }

  async listExaminationsForStudent(studentId: string): Promise<ExaminationRecord[]> {
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { studentId, status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] } },
      select: { courseId: true },
    });
    const courseIds = enrolments.map((e) => e.courseId);
    const targets = await this.prisma.examinationTarget.findMany({
      where: {
        OR: [
          { targetType: 'STUDENT', targetId: studentId },
          ...(courseIds.length > 0
            ? [{ targetType: 'COURSE_ENROLMENT', targetId: { in: courseIds } }]
            : []),
        ],
      },
      select: { examinationId: true },
    });
    const examIds = Array.from(new Set(targets.map((t) => t.examinationId)));
    if (examIds.length === 0) return [];
    const [rows, sat] = await Promise.all([
      this.prisma.examination.findMany({
        where: { id: { in: examIds }, status: { in: ['PUBLISHED', 'LIVE', 'SCHEDULED', 'RESULTS_PUBLISHED'] } },
        orderBy: { startAt: 'asc' },
        include: { targets: true },
      }),
      this.prisma.examinationAttempt.findMany({
        where: { studentId, examinationId: { in: examIds }, submittedAt: { not: null } },
        select: { examinationId: true },
        distinct: ['examinationId'],
      }),
    ]);
    // An examination of a course the student has left is no longer theirs to sit; one already sat stays listed.
    const history = new Set(sat.map((a) => a.examinationId));
    return rows
      .filter((r) => !r.courseId || courseIds.includes(r.courseId) || history.has(r.id))
      .map((r) => this.mapExam(r));
  }

  async getExaminationById(examId: string): Promise<ExaminationRecord | null> {
    const row = await this.prisma.examination.findUnique({
      where: { id: examId },
      include: { targets: true },
    });
    return row ? this.mapExam(row) : null;
  }

  async updateExamination(
    examId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      durationMinutes: number;
      startAt: Date;
      endAt: Date;
      totalMarks: number;
      passingMarks: number;
      examinationPolicy: Record<string, unknown>;
      status: ExaminationStatus;
    }>,
  ): Promise<ExaminationRecord> {
    const row = await this.prisma.examination.update({
      where: { id: examId },
      data: {
        ...patch,
        examinationPolicy: patch.examinationPolicy as object | undefined,
      },
      include: { targets: true },
    });
    return this.mapExam(row);
  }

  async createAttempt(input: {
    examinationId: string;
    studentId: string;
    attemptNumber: number;
    serverDeadlineAt: Date;
    totalMarks: number;
    questions: Array<{
      questionId: string;
      questionVersion: number;
      questionSnapshot: Record<string, unknown>;
      marks: number;
      negativeMarks: number;
      sequenceNumber: number;
    }>;
  }): Promise<ExaminationAttemptRecord> {
    const row = await this.prisma.examinationAttempt.create({
      data: {
        examinationId: input.examinationId,
        studentId: input.studentId,
        attemptNumber: input.attemptNumber,
        attemptStatus: 'IN_PROGRESS',
        serverDeadlineAt: input.serverDeadlineAt,
        totalMarks: input.totalMarks,
        marksObtained: 0,
        resultStatus: 'PENDING',
        questions: {
          create: input.questions.map((q) => ({
            questionId: q.questionId,
            questionVersion: q.questionVersion,
            questionSnapshot: q.questionSnapshot as object,
            marks: q.marks,
            negativeMarks: q.negativeMarks,
            sequenceNumber: q.sequenceNumber,
          })),
        },
      },
      include: {
        questions: { orderBy: { sequenceNumber: 'asc' }, include: { answer: true } },
        result: true,
      },
    });
    return this.mapAttempt(row);
  }

  async getAttemptById(attemptId: string): Promise<ExaminationAttemptRecord | null> {
    const row = await this.prisma.examinationAttempt.findUnique({
      where: { id: attemptId },
      include: {
        questions: { orderBy: { sequenceNumber: 'asc' }, include: { answer: true } },
        result: true,
      },
    });
    return row ? this.mapAttempt(row) : null;
  }

  async listAttemptsByExamAndStudent(
    examinationId: string,
    studentId: string,
  ): Promise<ExaminationAttemptRecord[]> {
    const rows = await this.prisma.examinationAttempt.findMany({
      where: { examinationId, studentId },
      orderBy: { attemptNumber: 'desc' },
      include: {
        questions: { orderBy: { sequenceNumber: 'asc' }, include: { answer: true } },
        result: true,
      },
    });
    return rows.map((r) => this.mapAttempt(r));
  }

  async listPendingEvaluationAttempts(examinationId: string): Promise<ExaminationAttemptRecord[]> {
    const rows = await this.prisma.examinationAttempt.findMany({
      where: {
        examinationId,
        attemptStatus: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
        resultStatus: 'PENDING',
      },
      include: {
        questions: { orderBy: { sequenceNumber: 'asc' }, include: { answer: true } },
        result: true,
      },
    });
    return rows.map((r) => this.mapAttempt(r));
  }

  async upsertAttemptAnswer(input: {
    attemptQuestionId: string;
    answerData: Record<string, unknown>;
  }): Promise<ExaminationAnswerRecord> {
    const row = await this.prisma.examinationAnswer.upsert({
      where: { attemptQuestionId: input.attemptQuestionId },
      create: {
        attemptQuestionId: input.attemptQuestionId,
        answerData: input.answerData as object,
        evaluationStatus: 'PENDING',
        savedAt: new Date(),
      },
      update: {
        answerData: input.answerData as object,
        savedAt: new Date(),
      },
    });
    return this.mapAnswer(row);
  }

  async updateAnswerEvaluation(input: {
    attemptQuestionId: string;
    awardedMarks: number;
    isCorrect: boolean | null;
    evaluationStatus: 'AUTO_EVALUATED' | 'MANUAL_EVALUATED';
  }): Promise<ExaminationAnswerRecord> {
    const row = await this.prisma.examinationAnswer.upsert({
      where: { attemptQuestionId: input.attemptQuestionId },
      create: {
        attemptQuestionId: input.attemptQuestionId,
        answerData: {},
        awardedMarks: input.awardedMarks,
        isCorrect: input.isCorrect,
        evaluationStatus: input.evaluationStatus,
        evaluatedAt: new Date(),
      },
      update: {
        awardedMarks: input.awardedMarks,
        isCorrect: input.isCorrect,
        evaluationStatus: input.evaluationStatus,
        evaluatedAt: new Date(),
      },
    });
    return this.mapAnswer(row);
  }

  async transitionAttempt(
    attemptId: string,
    when: { attemptStatus?: AttemptStatus[]; resultStatus?: Array<'PENDING' | 'EVALUATED' | 'PUBLISHED'> },
    patch: Partial<{
      attemptStatus: AttemptStatus;
      submittedAt: Date | null;
      resultStatus: 'PENDING' | 'EVALUATED' | 'PUBLISHED';
    }>,
  ): Promise<boolean> {
    const { count } = await this.prisma.examinationAttempt.updateMany({
      where: {
        id: attemptId,
        ...(when.attemptStatus ? { attemptStatus: { in: when.attemptStatus } } : {}),
        ...(when.resultStatus ? { resultStatus: { in: when.resultStatus } } : {}),
      },
      data: patch,
    });
    return count > 0;
  }

  async updateAttempt(
    attemptId: string,
    patch: Partial<{
      attemptStatus: AttemptStatus;
      submittedAt: Date | null;
      marksObtained: number;
      resultStatus: 'PENDING' | 'EVALUATED' | 'PUBLISHED';
    }>,
  ): Promise<ExaminationAttemptRecord> {
    const row = await this.prisma.examinationAttempt.update({
      where: { id: attemptId },
      data: patch,
      include: {
        questions: { orderBy: { sequenceNumber: 'asc' }, include: { answer: true } },
        result: true,
      },
    });
    return this.mapAttempt(row);
  }

  async upsertExaminationResult(input: {
    attemptId: string;
    studentId: string;
    totalMarks: number;
    marksObtained: number;
    percentage: number;
    passStatus: 'PASS' | 'FAIL';
    publishedAt: Date | null;
  }): Promise<ExaminationResultRecord> {
    const row = await this.prisma.examinationResult.upsert({
      where: { attemptId: input.attemptId },
      create: input,
      update: {
        totalMarks: input.totalMarks,
        marksObtained: input.marksObtained,
        percentage: input.percentage,
        passStatus: input.passStatus,
        publishedAt: input.publishedAt,
      },
    });
    return {
      id: row.id,
      attemptId: row.attemptId,
      studentId: row.studentId,
      totalMarks: Number(row.totalMarks),
      marksObtained: Number(row.marksObtained),
      percentage: Number(row.percentage),
      passStatus: row.passStatus as 'PASS' | 'FAIL',
      publishedAt: row.publishedAt,
      createdAt: row.createdAt,
    };
  }

  async appendExamAuditLog(input: {
    examinationId: string;
    actorUserId: string;
    action: string;
    eventData?: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.examinationAuditLog.create({
      data: {
        examinationId: input.examinationId,
        actorUserId: input.actorUserId,
        action: input.action,
        eventData: (input.eventData ?? {}) as object,
      },
    });
  }

  private mapQuestion(row: {
    id: string;
    questionBankId: string;
    subjectId: string | null;
    courseId: string | null;
    academicUnitId: string | null;
    learningObjectiveId: string | null;
    questionType: string;
    difficultyLevel: string;
    questionText: string;
    questionData: unknown;
    explanation: string | null;
    defaultMarks: unknown;
    defaultNegativeMarks: unknown;
    languageCode: string;
    status: string;
    versionNumber: number;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
    options?: Array<{
      id: string;
      questionId: string;
      optionText: string;
      optionData: unknown;
      sequenceNumber: number;
      createdAt: Date;
    }>;
  }): QuestionRecord {
    return {
      id: row.id,
      questionBankId: row.questionBankId,
      subjectId: row.subjectId,
      courseId: row.courseId,
      academicUnitId: row.academicUnitId,
      learningObjectiveId: row.learningObjectiveId,
      questionType: row.questionType as QuestionType,
      difficultyLevel: row.difficultyLevel as DifficultyLevel,
      questionText: row.questionText,
      questionData: (row.questionData as Record<string, unknown>) ?? {},
      explanation: row.explanation,
      defaultMarks: Number(row.defaultMarks),
      defaultNegativeMarks: Number(row.defaultNegativeMarks),
      languageCode: row.languageCode,
      status: row.status as QuestionStatus,
      versionNumber: row.versionNumber,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      options: row.options?.map((o) => ({
        id: o.id,
        questionId: o.questionId,
        optionText: o.optionText,
        optionData: (o.optionData as Record<string, unknown>) ?? {},
        sequenceNumber: o.sequenceNumber,
        createdAt: o.createdAt,
      })),
    };
  }

  private mapQuiz(row: {
    id: string;
    title: string;
    description: string | null;
    courseId: string | null;
    subjectId: string | null;
    quizType: string;
    durationMinutes: number;
    totalMarks: unknown;
    passingMarks: unknown;
    attemptLimit: number;
    randomiseQuestions: boolean;
    randomiseOptions: boolean;
    resultPolicy: string;
    status: string;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
    questions?: Array<{
      id: string;
      quizId: string;
      questionId: string;
      questionVersion: number;
      marks: unknown;
      negativeMarks: unknown;
      sequenceNumber: number;
    }>;
  }): QuizRecord {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      courseId: row.courseId,
      subjectId: row.subjectId,
      quizType: row.quizType,
      durationMinutes: row.durationMinutes,
      totalMarks: Number(row.totalMarks),
      passingMarks: Number(row.passingMarks),
      attemptLimit: row.attemptLimit,
      randomiseQuestions: row.randomiseQuestions,
      randomiseOptions: row.randomiseOptions,
      resultPolicy: row.resultPolicy,
      status: row.status as QuizStatus,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      questions: row.questions?.map((q) => ({
        id: q.id,
        quizId: q.quizId,
        questionId: q.questionId,
        questionVersion: q.questionVersion,
        marks: Number(q.marks),
        negativeMarks: Number(q.negativeMarks),
        sequenceNumber: q.sequenceNumber,
      })),
    };
  }

  private mapExam(row: {
    id: string;
    title: string;
    description: string | null;
    courseId: string | null;
    subjectId: string | null;
    durationMinutes: number;
    startAt: Date;
    endAt: Date;
    totalMarks: unknown;
    passingMarks: unknown;
    examinationPolicy: unknown;
    status: string;
    createdBy: string;
    institutionId: string | null;
    createdAt: Date;
    targets?: Array<{ id: string; examinationId: string; targetType: string; targetId: string }>;
  }): ExaminationRecord {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      courseId: row.courseId,
      subjectId: row.subjectId,
      durationMinutes: row.durationMinutes,
      startAt: row.startAt,
      endAt: row.endAt,
      totalMarks: Number(row.totalMarks),
      passingMarks: Number(row.passingMarks),
      examinationPolicy: (row.examinationPolicy as Record<string, unknown>) ?? {},
      status: row.status as ExaminationStatus,
      createdBy: row.createdBy,
      institutionId: row.institutionId,
      createdAt: row.createdAt,
      targets: row.targets,
    };
  }

  private mapAnswer(row: {
    id: string;
    attemptQuestionId: string;
    answerData: unknown;
    awardedMarks: unknown;
    isCorrect: boolean | null;
    evaluationStatus: string;
    savedAt: Date;
    evaluatedAt: Date | null;
  }): ExaminationAnswerRecord {
    return {
      id: row.id,
      attemptQuestionId: row.attemptQuestionId,
      answerData: (row.answerData as Record<string, unknown>) ?? {},
      awardedMarks: row.awardedMarks !== null ? Number(row.awardedMarks) : null,
      isCorrect: row.isCorrect,
      evaluationStatus: row.evaluationStatus as
        | 'PENDING'
        | 'AUTO_EVALUATED'
        | 'MANUAL_EVALUATED',
      savedAt: row.savedAt,
      evaluatedAt: row.evaluatedAt,
    };
  }

  private mapAttempt(row: {
    id: string;
    examinationId: string;
    studentId: string;
    attemptNumber: number;
    attemptStatus: string;
    startedAt: Date;
    submittedAt: Date | null;
    serverDeadlineAt: Date;
    totalMarks: unknown;
    marksObtained: unknown;
    resultStatus: string;
    createdAt: Date;
    questions?: Array<{
      id: string;
      attemptId: string;
      questionId: string;
      questionVersion: number;
      questionSnapshot: unknown;
      marks: unknown;
      negativeMarks: unknown;
      sequenceNumber: number;
      answer: {
        id: string;
        attemptQuestionId: string;
        answerData: unknown;
        awardedMarks: unknown;
        isCorrect: boolean | null;
        evaluationStatus: string;
        savedAt: Date;
        evaluatedAt: Date | null;
      } | null;
    }>;
    result?: {
      id: string;
      attemptId: string;
      studentId: string;
      totalMarks: unknown;
      marksObtained: unknown;
      percentage: unknown;
      passStatus: string;
      publishedAt: Date | null;
      createdAt: Date;
    } | null;
  }): ExaminationAttemptRecord {
    return {
      id: row.id,
      examinationId: row.examinationId,
      studentId: row.studentId,
      attemptNumber: row.attemptNumber,
      attemptStatus: row.attemptStatus as AttemptStatus,
      startedAt: row.startedAt,
      submittedAt: row.submittedAt,
      serverDeadlineAt: row.serverDeadlineAt,
      totalMarks: Number(row.totalMarks),
      marksObtained: Number(row.marksObtained),
      resultStatus: row.resultStatus as 'PENDING' | 'EVALUATED' | 'PUBLISHED',
      createdAt: row.createdAt,
      questions: row.questions?.map((q) => ({
        id: q.id,
        attemptId: q.attemptId,
        questionId: q.questionId,
        questionVersion: q.questionVersion,
        questionSnapshot: (q.questionSnapshot as Record<string, unknown>) ?? {},
        marks: Number(q.marks),
        negativeMarks: Number(q.negativeMarks),
        sequenceNumber: q.sequenceNumber,
        answer: q.answer ? this.mapAnswer(q.answer) : null,
      })),
      result: row.result
        ? {
            id: row.result.id,
            attemptId: row.result.attemptId,
            studentId: row.result.studentId,
            totalMarks: Number(row.result.totalMarks),
            marksObtained: Number(row.result.marksObtained),
            percentage: Number(row.result.percentage),
            passStatus: row.result.passStatus as 'PASS' | 'FAIL',
            publishedAt: row.result.publishedAt,
            createdAt: row.result.createdAt,
          }
        : null,
    };
  }
}
