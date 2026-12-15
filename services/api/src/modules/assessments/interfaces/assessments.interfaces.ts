export type QuestionType =
  | 'MCQ_SINGLE'
  | 'MCQ_MULTIPLE'
  | 'TRUE_FALSE'
  | 'SHORT_ANSWER'
  | 'LONG_ANSWER'
  | 'NUMERICAL'
  | 'FILL_BLANK'
  | 'MATCH_FOLLOWING'
  | 'ORDERING'
  | 'IMAGE_BASED'
  | 'AUDIO_BASED'
  | 'CASE_STUDY'
  | 'MATH_EQUATION';

export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';

export type QuestionStatus =
  | 'DRAFT'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'ARCHIVED'
  | 'REJECTED';

export type QuizStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ExaminationStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'LIVE'
  | 'CLOSED'
  | 'EVALUATION_PENDING'
  | 'RESULTS_PUBLISHED'
  | 'CANCELLED';

export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED' | 'EVALUATED';

export interface QuestionBankRecord {
  id: string;
  name: string;
  description: string | null;
  institutionId: string | null;
  subjectId: string | null;
  courseId: string | null;
  ownershipType: string;
  createdBy: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface QuestionOptionRecord {
  id: string;
  questionId: string;
  optionText: string;
  optionData: Record<string, unknown>;
  sequenceNumber: number;
  createdAt: Date;
}

export interface QuestionRecord {
  id: string;
  questionBankId: string;
  subjectId: string | null;
  courseId: string | null;
  academicUnitId: string | null;
  learningObjectiveId: string | null;
  questionType: QuestionType;
  difficultyLevel: DifficultyLevel;
  questionText: string;
  questionData: Record<string, unknown>;
  explanation: string | null;
  defaultMarks: number;
  defaultNegativeMarks: number;
  languageCode: string;
  status: QuestionStatus;
  versionNumber: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  options?: QuestionOptionRecord[];
}

export interface QuizQuestionRecord {
  id: string;
  quizId: string;
  questionId: string;
  questionVersion: number;
  marks: number;
  negativeMarks: number;
  sequenceNumber: number;
}

export interface QuizRecord {
  id: string;
  title: string;
  description: string | null;
  courseId: string | null;
  subjectId: string | null;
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
  createdAt: Date;
  updatedAt: Date;
  questions?: QuizQuestionRecord[];
}

export interface ExaminationTargetRecord {
  id: string;
  examinationId: string;
  targetType: string;
  targetId: string;
}

export interface ExaminationRecord {
  id: string;
  title: string;
  description: string | null;
  courseId: string | null;
  subjectId: string | null;
  durationMinutes: number;
  startAt: Date;
  endAt: Date;
  totalMarks: number;
  passingMarks: number;
  examinationPolicy: Record<string, unknown>;
  status: ExaminationStatus;
  createdBy: string;
  institutionId: string | null;
  createdAt: Date;
  targets?: ExaminationTargetRecord[];
}

export interface ExaminationAttemptQuestionRecord {
  id: string;
  attemptId: string;
  questionId: string;
  questionVersion: number;
  questionSnapshot: Record<string, unknown>;
  marks: number;
  negativeMarks: number;
  sequenceNumber: number;
  answer?: ExaminationAnswerRecord | null;
}

export interface ExaminationAnswerRecord {
  id: string;
  attemptQuestionId: string;
  answerData: Record<string, unknown>;
  awardedMarks: number | null;
  isCorrect: boolean | null;
  evaluationStatus: 'PENDING' | 'AUTO_EVALUATED' | 'MANUAL_EVALUATED';
  savedAt: Date;
  evaluatedAt: Date | null;
}

export interface ExaminationResultRecord {
  id: string;
  attemptId: string;
  studentId: string;
  totalMarks: number;
  marksObtained: number;
  percentage: number;
  passStatus: 'PASS' | 'FAIL';
  publishedAt: Date | null;
  createdAt: Date;
}

export interface ExaminationAttemptRecord {
  id: string;
  examinationId: string;
  studentId: string;
  attemptNumber: number;
  attemptStatus: AttemptStatus;
  startedAt: Date;
  submittedAt: Date | null;
  serverDeadlineAt: Date;
  totalMarks: number;
  marksObtained: number;
  resultStatus: 'PENDING' | 'EVALUATED' | 'PUBLISHED';
  createdAt: Date;
  questions?: ExaminationAttemptQuestionRecord[];
  result?: ExaminationResultRecord | null;
}

export interface AssessmentsRepository {
  createQuestionBank(input: {
    name: string;
    description?: string | null;
    institutionId?: string | null;
    subjectId?: string | null;
    courseId?: string | null;
    ownershipType: string;
    createdBy: string;
  }): Promise<QuestionBankRecord>;
  listQuestionBanks(createdBy?: string): Promise<QuestionBankRecord[]>;
  getQuestionBankById(bankId: string): Promise<QuestionBankRecord | null>;

  createQuestion(input: {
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
  }): Promise<QuestionRecord>;
  getQuestionById(questionId: string): Promise<QuestionRecord | null>;
  listQuestionsByBank(bankId: string): Promise<QuestionRecord[]>;
  updateQuestion(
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
  ): Promise<QuestionRecord>;
  createQuestionReview(input: {
    questionId: string;
    reviewerId: string;
    reviewStatus: string;
    comments?: string | null;
  }): Promise<void>;

  createQuiz(input: {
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
  }): Promise<QuizRecord>;
  listQuizzes(createdBy?: string): Promise<QuizRecord[]>;
  getQuizById(quizId: string): Promise<QuizRecord | null>;
  updateQuiz(
    quizId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      durationMinutes: number;
      passingMarks: number;
      status: QuizStatus;
    }>,
  ): Promise<QuizRecord>;

  createExamination(input: {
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
  }): Promise<ExaminationRecord>;
  listExaminations(createdBy?: string): Promise<ExaminationRecord[]>;
  listExaminationsForStudent(studentId: string): Promise<ExaminationRecord[]>;
  getExaminationById(examId: string): Promise<ExaminationRecord | null>;
  updateExamination(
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
  ): Promise<ExaminationRecord>;

  createAttempt(input: {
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
  }): Promise<ExaminationAttemptRecord>;
  getAttemptById(attemptId: string): Promise<ExaminationAttemptRecord | null>;
  listAttemptsByExamAndStudent(
    examinationId: string,
    studentId: string,
  ): Promise<ExaminationAttemptRecord[]>;
  listPendingEvaluationAttempts(examinationId: string): Promise<ExaminationAttemptRecord[]>;
  upsertAttemptAnswer(input: {
    attemptQuestionId: string;
    answerData: Record<string, unknown>;
  }): Promise<ExaminationAnswerRecord>;
  updateAnswerEvaluation(input: {
    attemptQuestionId: string;
    awardedMarks: number;
    isCorrect: boolean | null;
    evaluationStatus: 'AUTO_EVALUATED' | 'MANUAL_EVALUATED';
  }): Promise<ExaminationAnswerRecord>;
  updateAttempt(
    attemptId: string,
    patch: Partial<{
      attemptStatus: AttemptStatus;
      submittedAt: Date | null;
      marksObtained: number;
      resultStatus: 'PENDING' | 'EVALUATED' | 'PUBLISHED';
    }>,
  ): Promise<ExaminationAttemptRecord>;
  /**
   * Applies the patch only while the attempt is in the given states, in one statement, so two requests
   * cannot both act on the same state. Returns whether it applied.
   */
  transitionAttempt(
    attemptId: string,
    when: { attemptStatus?: AttemptStatus[]; resultStatus?: Array<'PENDING' | 'EVALUATED' | 'PUBLISHED'> },
    patch: Partial<{
      attemptStatus: AttemptStatus;
      submittedAt: Date | null;
      resultStatus: 'PENDING' | 'EVALUATED' | 'PUBLISHED';
    }>,
  ): Promise<boolean>;
  upsertExaminationResult(input: {
    attemptId: string;
    studentId: string;
    totalMarks: number;
    marksObtained: number;
    percentage: number;
    passStatus: 'PASS' | 'FAIL';
    publishedAt: Date | null;
  }): Promise<ExaminationResultRecord>;
  appendExamAuditLog(input: {
    examinationId: string;
    actorUserId: string;
    action: string;
    eventData?: Record<string, unknown>;
  }): Promise<void>;
}
