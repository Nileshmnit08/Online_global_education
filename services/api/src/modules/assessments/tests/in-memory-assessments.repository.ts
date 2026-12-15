import { randomUUID } from 'crypto';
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
} from '../interfaces/assessments.interfaces';

export class InMemoryAssessmentsRepository implements AssessmentsRepository {
  public banks = new Map<string, QuestionBankRecord>();
  public questions = new Map<string, QuestionRecord>();
  public quizzes = new Map<string, QuizRecord>();
  public exams = new Map<string, ExaminationRecord>();
  public attempts = new Map<string, ExaminationAttemptRecord>();
  public answers = new Map<string, ExaminationAnswerRecord>(); // attemptQuestionId -> answer
  public results = new Map<string, ExaminationResultRecord>(); // attemptId -> result

  async createQuestionBank(input: {
    name: string;
    description?: string | null;
    institutionId?: string | null;
    subjectId?: string | null;
    courseId?: string | null;
    ownershipType: string;
    createdBy: string;
  }): Promise<QuestionBankRecord> {
    const rec: QuestionBankRecord = {
      id: randomUUID(),
      name: input.name,
      description: input.description ?? null,
      institutionId: input.institutionId ?? null,
      subjectId: input.subjectId ?? null,
      courseId: input.courseId ?? null,
      ownershipType: input.ownershipType,
      createdBy: input.createdBy,
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.banks.set(rec.id, rec);
    return rec;
  }

  async listQuestionBanks(createdBy?: string): Promise<QuestionBankRecord[]> {
    const all = Array.from(this.banks.values());
    return createdBy ? all.filter((b) => b.createdBy === createdBy) : all;
  }

  async getQuestionBankById(bankId: string): Promise<QuestionBankRecord | null> {
    return this.banks.get(bankId) ?? null;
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
    const qId = randomUUID();
    const rec: QuestionRecord = {
      id: qId,
      questionBankId: input.questionBankId,
      subjectId: input.subjectId ?? null,
      courseId: input.courseId ?? null,
      academicUnitId: input.academicUnitId ?? null,
      learningObjectiveId: input.learningObjectiveId ?? null,
      questionType: input.questionType,
      difficultyLevel: input.difficultyLevel,
      questionText: input.questionText,
      questionData: input.questionData,
      explanation: input.explanation ?? null,
      defaultMarks: input.defaultMarks,
      defaultNegativeMarks: input.defaultNegativeMarks,
      languageCode: input.languageCode,
      status: input.status,
      versionNumber: input.versionNumber,
      createdBy: input.createdBy,
      createdAt: new Date(),
      updatedAt: new Date(),
      options: (input.options ?? []).map((o) => ({
        id: randomUUID(),
        questionId: qId,
        optionText: o.optionText,
        optionData: o.optionData ?? {},
        sequenceNumber: o.sequenceNumber,
        createdAt: new Date(),
      })),
    };
    this.questions.set(qId, rec);
    return rec;
  }

  async getQuestionById(questionId: string): Promise<QuestionRecord | null> {
    return this.questions.get(questionId) ?? null;
  }

  async listQuestionsByBank(bankId: string): Promise<QuestionRecord[]> {
    return Array.from(this.questions.values()).filter((q) => q.questionBankId === bankId);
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
    const existing = this.questions.get(questionId)!;
    const updated: QuestionRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      options: options
        ? options.map((o) => ({
            id: randomUUID(),
            questionId,
            optionText: o.optionText,
            optionData: o.optionData ?? {},
            sequenceNumber: o.sequenceNumber,
            createdAt: new Date(),
          }))
        : existing.options,
      updatedAt: new Date(),
    };
    this.questions.set(questionId, updated);
    return updated;
  }

  async createQuestionReview(): Promise<void> {}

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
    const quizId = randomUUID();
    const rec: QuizRecord = {
      id: quizId,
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
      createdAt: new Date(),
      updatedAt: new Date(),
      questions: input.questions.map((q) => ({ id: randomUUID(), quizId, ...q })),
    };
    this.quizzes.set(quizId, rec);
    return rec;
  }

  async listQuizzes(createdBy?: string): Promise<QuizRecord[]> {
    const all = Array.from(this.quizzes.values());
    return createdBy ? all.filter((q) => q.createdBy === createdBy) : all;
  }

  async getQuizById(quizId: string): Promise<QuizRecord | null> {
    return this.quizzes.get(quizId) ?? null;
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
    const existing = this.quizzes.get(quizId)!;
    const updated: QuizRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      updatedAt: new Date(),
    };
    this.quizzes.set(quizId, updated);
    return updated;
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
    const examId = randomUUID();
    const rec: ExaminationRecord = {
      id: examId,
      title: input.title,
      description: input.description ?? null,
      courseId: input.courseId ?? null,
      subjectId: input.subjectId ?? null,
      durationMinutes: input.durationMinutes,
      startAt: input.startAt,
      endAt: input.endAt,
      totalMarks: input.totalMarks,
      passingMarks: input.passingMarks,
      examinationPolicy: input.examinationPolicy,
      status: input.status,
      createdBy: input.createdBy,
      institutionId: input.institutionId ?? null,
      createdAt: new Date(),
      targets: input.targets.map((t) => ({ id: randomUUID(), examinationId: examId, ...t })),
    };
    this.exams.set(examId, rec);
    return rec;
  }

  async listExaminations(createdBy?: string): Promise<ExaminationRecord[]> {
    const all = Array.from(this.exams.values());
    return createdBy ? all.filter((e) => e.createdBy === createdBy) : all;
  }

  async listExaminationsForStudent(studentId: string): Promise<ExaminationRecord[]> {
    return Array.from(this.exams.values()).filter(
      (e) =>
        (e.status === 'PUBLISHED' || e.status === 'LIVE' || e.status === 'RESULTS_PUBLISHED') &&
        (e.targets ?? []).some((t) => t.targetType === 'STUDENT' && t.targetId === studentId),
    );
  }

  async getExaminationById(examId: string): Promise<ExaminationRecord | null> {
    return this.exams.get(examId) ?? null;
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
    const existing = this.exams.get(examId)!;
    const updated: ExaminationRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
    };
    this.exams.set(examId, updated);
    return updated;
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
    const attemptId = randomUUID();
    const qs: ExaminationAttemptQuestionRecord[] = input.questions.map((q) => ({
      id: randomUUID(),
      attemptId,
      questionId: q.questionId,
      questionVersion: q.questionVersion,
      questionSnapshot: q.questionSnapshot,
      marks: q.marks,
      negativeMarks: q.negativeMarks,
      sequenceNumber: q.sequenceNumber,
      answer: null,
    }));
    const rec: ExaminationAttemptRecord = {
      id: attemptId,
      examinationId: input.examinationId,
      studentId: input.studentId,
      attemptNumber: input.attemptNumber,
      attemptStatus: 'IN_PROGRESS',
      startedAt: new Date(),
      submittedAt: null,
      serverDeadlineAt: input.serverDeadlineAt,
      totalMarks: input.totalMarks,
      marksObtained: 0,
      resultStatus: 'PENDING',
      createdAt: new Date(),
      questions: qs,
      result: null,
    };
    this.attempts.set(attemptId, rec);
    return rec;
  }

  async getAttemptById(attemptId: string): Promise<ExaminationAttemptRecord | null> {
    const att = this.attempts.get(attemptId);
    if (!att) return null;
    return {
      ...att,
      questions: (att.questions ?? []).map((q) => ({
        ...q,
        answer: this.answers.get(q.id) ?? null,
      })),
      result: this.results.get(attemptId) ?? null,
    };
  }

  async listAttemptsByExamAndStudent(
    examinationId: string,
    studentId: string,
  ): Promise<ExaminationAttemptRecord[]> {
    const list: ExaminationAttemptRecord[] = [];
    for (const att of this.attempts.values()) {
      if (att.examinationId === examinationId && att.studentId === studentId) {
        list.push((await this.getAttemptById(att.id))!);
      }
    }
    return list.sort((a, b) => b.attemptNumber - a.attemptNumber);
  }

  async listPendingEvaluationAttempts(examinationId: string): Promise<ExaminationAttemptRecord[]> {
    const list: ExaminationAttemptRecord[] = [];
    for (const att of this.attempts.values()) {
      if (
        att.examinationId === examinationId &&
        (att.attemptStatus === 'SUBMITTED' || att.attemptStatus === 'AUTO_SUBMITTED') &&
        att.resultStatus === 'PENDING'
      ) {
        list.push((await this.getAttemptById(att.id))!);
      }
    }
    return list;
  }

  async upsertAttemptAnswer(input: {
    attemptQuestionId: string;
    answerData: Record<string, unknown>;
  }): Promise<ExaminationAnswerRecord> {
    const existing = this.answers.get(input.attemptQuestionId);
    const rec: ExaminationAnswerRecord = {
      id: existing?.id ?? randomUUID(),
      attemptQuestionId: input.attemptQuestionId,
      answerData: input.answerData,
      awardedMarks: existing?.awardedMarks ?? null,
      isCorrect: existing?.isCorrect ?? null,
      evaluationStatus: existing?.evaluationStatus ?? 'PENDING',
      savedAt: new Date(),
      evaluatedAt: existing?.evaluatedAt ?? null,
    };
    this.answers.set(input.attemptQuestionId, rec);
    return rec;
  }

  async updateAnswerEvaluation(input: {
    attemptQuestionId: string;
    awardedMarks: number;
    isCorrect: boolean | null;
    evaluationStatus: 'AUTO_EVALUATED' | 'MANUAL_EVALUATED';
  }): Promise<ExaminationAnswerRecord> {
    const existing = this.answers.get(input.attemptQuestionId);
    const rec: ExaminationAnswerRecord = {
      id: existing?.id ?? randomUUID(),
      attemptQuestionId: input.attemptQuestionId,
      answerData: existing?.answerData ?? {},
      awardedMarks: input.awardedMarks,
      isCorrect: input.isCorrect,
      evaluationStatus: input.evaluationStatus,
      savedAt: existing?.savedAt ?? new Date(),
      evaluatedAt: new Date(),
    };
    this.answers.set(input.attemptQuestionId, rec);
    return rec;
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
    const existing = this.attempts.get(attemptId);
    if (!existing) return false;
    if (when.attemptStatus && !when.attemptStatus.includes(existing.attemptStatus)) return false;
    if (when.resultStatus && !when.resultStatus.includes(existing.resultStatus)) return false;
    await this.updateAttempt(attemptId, patch);
    return true;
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
    const existing = this.attempts.get(attemptId)!;
    const updated: ExaminationAttemptRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
    };
    this.attempts.set(attemptId, updated);
    return (await this.getAttemptById(attemptId))!;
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
    const rec: ExaminationResultRecord = {
      id: randomUUID(),
      ...input,
      createdAt: new Date(),
    };
    this.results.set(input.attemptId, rec);
    return rec;
  }

  async appendExamAuditLog(): Promise<void> {}
}
