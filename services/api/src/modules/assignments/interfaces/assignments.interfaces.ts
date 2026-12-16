export type AssignmentType =
  | 'WRITTEN_HOMEWORK'
  | 'MATH_PROBLEM_SOLVING'
  | 'SCIENCE_PRACTICAL'
  | 'MULTIPLE_FILE'
  | 'HANDWRITTEN_ANSWER'
  | 'IMAGE_BASED'
  | 'AUDIO_ANSWER'
  | 'VIDEO_RESPONSE'
  | 'DOCUMENT_BASED'
  | 'PROJECT_WORK';

export type AssignmentStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'ARCHIVED';

export type AssignmentTargetType = 'STUDENT' | 'ACADEMIC_GROUP' | 'CLASS' | 'COURSE_ENROLMENT';

export type SubmissionStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'LATE_SUBMITTED'
  | 'UNDER_REVIEW'
  | 'EVALUATED'
  | 'RETURNED_FOR_REVISION'
  | 'RESUBMITTED'
  | 'CANCELLED';

export type SubmissionFileCategory = 'DOCUMENT' | 'HANDWRITTEN_PAGE' | 'IMAGE' | 'AUDIO' | 'VIDEO';

export interface AssignmentRecord {
  id: string;
  courseId: string;
  courseVersionId: string | null;
  moduleId: string | null;
  lessonId: string | null;
  title: string;
  description: string | null;
  instructions: string | null;
  assignmentType: AssignmentType;
  maximumMarks: number;
  passingMarks: number | null;
  startAt: Date;
  dueAt: Date;
  allowLateSubmission: boolean;
  lateSubmissionPolicy: string;
  allowResubmission: boolean;
  maximumAttempts: number;
  status: AssignmentStatus;
  createdBy: string;
  institutionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssignmentTargetRecord {
  id: string;
  assignmentId: string;
  targetType: AssignmentTargetType;
  targetId: string;
  createdAt: Date;
}

export interface AssignmentResourceRecord {
  id: string;
  assignmentId: string;
  resourceId: string;
  displayTitle: string | null;
  sequenceNumber: number;
  createdAt: Date;
}

export interface AssignmentSubmissionFileRecord {
  id: string;
  submissionId: string;
  resourceId: string;
  fileCategory: SubmissionFileCategory;
  displayName: string;
  sequenceNumber: number;
  createdAt: Date;
}

export interface AssignmentEvaluationRecord {
  id: string;
  submissionId: string;
  evaluatorId: string;
  marksObtained: number;
  maximumMarks: number;
  percentage: number;
  feedback: string | null;
  privateNotes: string | null;
  evaluationStatus: 'DRAFT' | 'PUBLISHED';
  evaluatedAt: Date;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface AssignmentRevisionRequestRecord {
  id: string;
  submissionId: string;
  evaluatorId: string;
  revisionInstructions: string;
  requestedAt: Date;
  resolvedAt: Date | null;
  status: 'OPEN' | 'RESOLVED';
}

export interface AssignmentSubmissionRecord {
  id: string;
  assignmentId: string;
  studentId: string;
  attemptNumber: number;
  writtenAnswer: string | null;
  submissionComments: string | null;
  submissionStatus: SubmissionStatus;
  submittedAt: Date | null;
  isLate: boolean;
  createdAt: Date;
  updatedAt: Date;
  files?: AssignmentSubmissionFileRecord[];
  evaluations?: AssignmentEvaluationRecord[];
  revisionRequests?: AssignmentRevisionRequestRecord[];
}

export interface AssignmentAuditLogRecord {
  id: string;
  assignmentId: string;
  actorUserId: string;
  action: string;
  previousData: Record<string, unknown>;
  newData: Record<string, unknown>;
  createdAt: Date;
}

export interface AssignmentsRepository {
  createAssignment(input: {
    courseId: string;
    courseVersionId?: string | null;
    moduleId?: string | null;
    lessonId?: string | null;
    title: string;
    description?: string | null;
    instructions?: string | null;
    assignmentType: AssignmentType;
    maximumMarks: number;
    passingMarks?: number | null;
    startAt: Date;
    dueAt: Date;
    allowLateSubmission: boolean;
    lateSubmissionPolicy: string;
    allowResubmission: boolean;
    maximumAttempts: number;
    status: AssignmentStatus;
    createdBy: string;
    institutionId?: string | null;
  }): Promise<AssignmentRecord>;

  getAssignmentById(assignmentId: string): Promise<AssignmentRecord | null>;
  listAssignments(filter: {
    createdBy?: string;
    courseId?: string;
    status?: string;
  }): Promise<AssignmentRecord[]>;
  updateAssignment(
    assignmentId: string,
    patch: Partial<{
      title: string;
      description: string | null;
      instructions: string | null;
      maximumMarks: number;
      passingMarks: number | null;
      startAt: Date;
      dueAt: Date;
      allowLateSubmission: boolean;
      lateSubmissionPolicy: string;
      allowResubmission: boolean;
      maximumAttempts: number;
      status: AssignmentStatus;
    }>,
  ): Promise<AssignmentRecord>;

  replaceAssignmentTargets(
    assignmentId: string,
    targets: Array<{ targetType: AssignmentTargetType; targetId: string }>,
  ): Promise<AssignmentTargetRecord[]>;
  listAssignmentTargets(assignmentId: string): Promise<AssignmentTargetRecord[]>;

  replaceAssignmentResources(
    assignmentId: string,
    resources: Array<{ resourceId: string; displayTitle?: string | null; sequenceNumber: number }>,
  ): Promise<AssignmentResourceRecord[]>;
  listAssignmentResources(assignmentId: string): Promise<AssignmentResourceRecord[]>;

  // Target resolution
  getStudentGroupAndClassIds(studentId: string): Promise<string[]>;
  getStudentEnrolledCourseIds(studentId: string): Promise<string[]>;
  listAssignmentsForStudent(studentId: string): Promise<AssignmentRecord[]>;

  // Submissions
  createSubmission(input: {
    assignmentId: string;
    studentId: string;
    attemptNumber: number;
    writtenAnswer?: string | null;
    submissionComments?: string | null;
    submissionStatus: SubmissionStatus;
    submittedAt?: Date | null;
    isLate: boolean;
  }): Promise<AssignmentSubmissionRecord>;
  getSubmissionById(submissionId: string): Promise<AssignmentSubmissionRecord | null>;
  listSubmissionsByAssignment(assignmentId: string): Promise<AssignmentSubmissionRecord[]>;
  /** Attempts on several assignments in a fixed number of queries. */
  listSubmissionsByAssignments(assignmentIds: string[]): Promise<AssignmentSubmissionRecord[]>;
  listSubmissionsByStudentAndAssignment(
    studentId: string,
    assignmentId: string,
  ): Promise<AssignmentSubmissionRecord[]>;
  updateSubmission(
    submissionId: string,
    patch: Partial<{
      writtenAnswer: string | null;
      submissionComments: string | null;
      submissionStatus: SubmissionStatus;
      submittedAt: Date | null;
      isLate: boolean;
    }>,
  ): Promise<AssignmentSubmissionRecord>;
  replaceSubmissionFiles(
    submissionId: string,
    files: Array<{
      resourceId: string;
      fileCategory: SubmissionFileCategory;
      displayName: string;
      sequenceNumber: number;
    }>,
  ): Promise<AssignmentSubmissionFileRecord[]>;

  /**
   * Applies the patch only while the submission is in one of `from`, in one statement, so two
   * requests cannot both act on the same state. Returns null when it was not in one of them.
   */
  transitionSubmission(
    submissionId: string,
    from: SubmissionStatus[],
    patch: Partial<{ submissionStatus: SubmissionStatus; submittedAt: Date | null; isLate: boolean }>,
  ): Promise<AssignmentSubmissionRecord | null>;

  /** Course of each academic group, or null for a group without one. Unknown groups are left out. */
  getGroupCourseIds(groupIds: string[]): Promise<Map<string, string | null>>;

  // Evaluations & Revisions
  /**
   * The one evaluation of a submission: creates it, or replaces it while it is still a draft.
   * Returns null if it has already been released, so a released grade is never overwritten.
   */
  saveEvaluation(input: {
    submissionId: string;
    evaluatorId: string;
    marksObtained: number;
    maximumMarks: number;
    percentage: number;
    feedback?: string | null;
    privateNotes?: string | null;
    evaluationStatus: 'DRAFT' | 'PUBLISHED';
    publishedAt?: Date | null;
  }): Promise<AssignmentEvaluationRecord | null>;

  createRevisionRequest(input: {
    submissionId: string;
    evaluatorId: string;
    revisionInstructions: string;
  }): Promise<AssignmentRevisionRequestRecord>;

  appendAuditLog(input: {
    assignmentId: string;
    actorUserId: string;
    action: string;
    previousData?: Record<string, unknown>;
    newData?: Record<string, unknown>;
  }): Promise<AssignmentAuditLogRecord>;
}
