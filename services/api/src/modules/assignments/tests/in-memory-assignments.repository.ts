import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  AssignmentAuditLogRecord,
  AssignmentEvaluationRecord,
  AssignmentRecord,
  AssignmentResourceRecord,
  AssignmentRevisionRequestRecord,
  AssignmentsRepository,
  AssignmentStatus,
  AssignmentSubmissionFileRecord,
  AssignmentSubmissionRecord,
  AssignmentTargetRecord,
  AssignmentTargetType,
  AssignmentType,
  SubmissionFileCategory,
  SubmissionStatus,
} from '../interfaces/assignments.interfaces';

export class InMemoryAssignmentsRepository implements AssignmentsRepository {
  public assignments = new Map<string, AssignmentRecord>();
  public targets = new Map<string, AssignmentTargetRecord[]>();
  public resources = new Map<string, AssignmentResourceRecord[]>();
  public submissions = new Map<string, AssignmentSubmissionRecord>();
  public submissionFiles = new Map<string, AssignmentSubmissionFileRecord[]>();
  public evaluations = new Map<string, AssignmentEvaluationRecord[]>();
  public revisions = new Map<string, AssignmentRevisionRequestRecord[]>();
  public auditLogs: AssignmentAuditLogRecord[] = [];

  public studentGroups = new Map<string, string[]>();
  public studentCourses = new Map<string, string[]>();
  public groupCourses = new Map<string, string | null>();

  seedGroupCourse(groupId: string, courseId: string | null): void {
    this.groupCourses.set(groupId, courseId);
  }

  seedStudentGroups(studentId: string, groupIds: string[]): void {
    this.studentGroups.set(studentId, groupIds);
  }

  seedStudentCourses(studentId: string, courseIds: string[]): void {
    this.studentCourses.set(studentId, courseIds);
  }

  async createAssignment(input: {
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
  }): Promise<AssignmentRecord> {
    const rec: AssignmentRecord = {
      id: randomUUID(),
      courseId: input.courseId,
      courseVersionId: input.courseVersionId ?? null,
      moduleId: input.moduleId ?? null,
      lessonId: input.lessonId ?? null,
      title: input.title,
      description: input.description ?? null,
      instructions: input.instructions ?? null,
      assignmentType: input.assignmentType,
      maximumMarks: input.maximumMarks,
      passingMarks: input.passingMarks ?? null,
      startAt: input.startAt,
      dueAt: input.dueAt,
      allowLateSubmission: input.allowLateSubmission,
      lateSubmissionPolicy: input.lateSubmissionPolicy,
      allowResubmission: input.allowResubmission,
      maximumAttempts: input.maximumAttempts,
      status: input.status,
      createdBy: input.createdBy,
      institutionId: input.institutionId ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.assignments.set(rec.id, rec);
    return rec;
  }

  async getAssignmentById(assignmentId: string): Promise<AssignmentRecord | null> {
    return this.assignments.get(assignmentId) ?? null;
  }

  async listAssignments(filter: {
    createdBy?: string;
    courseId?: string;
    status?: string;
  }): Promise<AssignmentRecord[]> {
    let list = Array.from(this.assignments.values());
    if (filter.createdBy) list = list.filter((a) => a.createdBy === filter.createdBy);
    if (filter.courseId) list = list.filter((a) => a.courseId === filter.courseId);
    if (filter.status) list = list.filter((a) => a.status === filter.status);
    return list;
  }

  async updateAssignment(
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
  ): Promise<AssignmentRecord> {
    const existing = this.assignments.get(assignmentId)!;
    const updated: AssignmentRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      updatedAt: new Date(),
    };
    this.assignments.set(assignmentId, updated);
    return updated;
  }

  async replaceAssignmentTargets(
    assignmentId: string,
    targets: Array<{ targetType: AssignmentTargetType; targetId: string }>,
  ): Promise<AssignmentTargetRecord[]> {
    const list: AssignmentTargetRecord[] = targets.map((t) => ({
      id: randomUUID(),
      assignmentId,
      targetType: t.targetType,
      targetId: t.targetId,
      createdAt: new Date(),
    }));
    this.targets.set(assignmentId, list);
    return list;
  }

  async listAssignmentTargets(assignmentId: string): Promise<AssignmentTargetRecord[]> {
    return this.targets.get(assignmentId) ?? [];
  }

  async replaceAssignmentResources(
    assignmentId: string,
    resources: Array<{ resourceId: string; displayTitle?: string | null; sequenceNumber: number }>,
  ): Promise<AssignmentResourceRecord[]> {
    const list: AssignmentResourceRecord[] = resources.map((r) => ({
      id: randomUUID(),
      assignmentId,
      resourceId: r.resourceId,
      displayTitle: r.displayTitle ?? null,
      sequenceNumber: r.sequenceNumber,
      createdAt: new Date(),
    }));
    this.resources.set(assignmentId, list);
    return list;
  }

  async listAssignmentResources(assignmentId: string): Promise<AssignmentResourceRecord[]> {
    return this.resources.get(assignmentId) ?? [];
  }

  async getStudentGroupAndClassIds(studentId: string): Promise<string[]> {
    return this.studentGroups.get(studentId) ?? [];
  }

  async getStudentEnrolledCourseIds(studentId: string): Promise<string[]> {
    return this.studentCourses.get(studentId) ?? [];
  }

  async listAssignmentsForStudent(studentId: string): Promise<AssignmentRecord[]> {
    const groupIds = await this.getStudentGroupAndClassIds(studentId);
    const courseIds = await this.getStudentEnrolledCourseIds(studentId);
    const result: AssignmentRecord[] = [];
    for (const assignment of this.assignments.values()) {
      if (assignment.status !== 'PUBLISHED') continue;
      const tList = this.targets.get(assignment.id) ?? [];
      const matches = tList.some(
        (t) =>
          (t.targetType === 'STUDENT' && t.targetId === studentId) ||
          ((t.targetType === 'ACADEMIC_GROUP' || t.targetType === 'CLASS') &&
            groupIds.includes(t.targetId)) ||
          (t.targetType === 'COURSE_ENROLMENT' && courseIds.includes(t.targetId)),
      );
      const worked = Array.from(this.submissions.values()).some((s) => s.studentId === studentId && s.assignmentId === assignment.id && s.submittedAt !== null);
      if (matches && (courseIds.includes(assignment.courseId) || worked)) result.push(assignment);
    }
    return result;
  }

  async createSubmission(input: {
    assignmentId: string;
    studentId: string;
    attemptNumber: number;
    writtenAnswer?: string | null;
    submissionComments?: string | null;
    submissionStatus: SubmissionStatus;
    submittedAt?: Date | null;
    isLate: boolean;
  }): Promise<AssignmentSubmissionRecord> {
    const taken = Array.from(this.submissions.values()).some(
      (s) => s.assignmentId === input.assignmentId && s.studentId === input.studentId && s.attemptNumber === input.attemptNumber,
    );
    if (taken) throw new ConflictException('This attempt has already been created. Reload to see it.');
    const rec: AssignmentSubmissionRecord = {
      id: randomUUID(),
      assignmentId: input.assignmentId,
      studentId: input.studentId,
      attemptNumber: input.attemptNumber,
      writtenAnswer: input.writtenAnswer ?? null,
      submissionComments: input.submissionComments ?? null,
      submissionStatus: input.submissionStatus,
      submittedAt: input.submittedAt ?? null,
      isLate: input.isLate,
      createdAt: new Date(),
      updatedAt: new Date(),
      files: [],
      evaluations: [],
      revisionRequests: [],
    };
    this.submissions.set(rec.id, rec);
    return rec;
  }

  async getSubmissionById(submissionId: string): Promise<AssignmentSubmissionRecord | null> {
    const sub = this.submissions.get(submissionId);
    if (!sub) return null;
    return this.hydrateSubmission(sub);
  }

  async listSubmissionsByAssignment(assignmentId: string): Promise<AssignmentSubmissionRecord[]> {
    return Array.from(this.submissions.values())
      .filter((s) => s.assignmentId === assignmentId)
      .map((s) => this.hydrateSubmission(s));
  }

  async listSubmissionsByAssignments(assignmentIds: string[]): Promise<AssignmentSubmissionRecord[]> {
    const wanted = new Set(assignmentIds);
    return Array.from(this.submissions.values())
      .filter((s) => wanted.has(s.assignmentId))
      .map((s) => this.hydrateSubmission(s));
  }

  async listSubmissionsByStudentAndAssignment(
    studentId: string,
    assignmentId: string,
  ): Promise<AssignmentSubmissionRecord[]> {
    return Array.from(this.submissions.values())
      .filter((s) => s.studentId === studentId && s.assignmentId === assignmentId)
      .sort((a, b) => b.attemptNumber - a.attemptNumber)
      .map((s) => this.hydrateSubmission(s));
  }

  async updateSubmission(
    submissionId: string,
    patch: Partial<{
      writtenAnswer: string | null;
      submissionComments: string | null;
      submissionStatus: SubmissionStatus;
      submittedAt: Date | null;
      isLate: boolean;
    }>,
  ): Promise<AssignmentSubmissionRecord> {
    const existing = this.submissions.get(submissionId)!;
    const updated: AssignmentSubmissionRecord = {
      ...existing,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      updatedAt: new Date(),
    };
    this.submissions.set(submissionId, updated);
    return this.hydrateSubmission(updated);
  }

  async replaceSubmissionFiles(
    submissionId: string,
    files: Array<{
      resourceId: string;
      fileCategory: SubmissionFileCategory;
      displayName: string;
      sequenceNumber: number;
    }>,
  ): Promise<AssignmentSubmissionFileRecord[]> {
    const list: AssignmentSubmissionFileRecord[] = files.map((f) => ({
      id: randomUUID(),
      submissionId,
      resourceId: f.resourceId,
      fileCategory: f.fileCategory,
      displayName: f.displayName,
      sequenceNumber: f.sequenceNumber,
      createdAt: new Date(),
    }));
    this.submissionFiles.set(submissionId, list);
    return list;
  }

  async transitionSubmission(
    submissionId: string,
    from: SubmissionStatus[],
    patch: Partial<{ submissionStatus: SubmissionStatus; submittedAt: Date | null; isLate: boolean }>,
  ): Promise<AssignmentSubmissionRecord | null> {
    const existing = this.submissions.get(submissionId);
    if (!existing || !from.includes(existing.submissionStatus)) return null;
    return this.updateSubmission(submissionId, patch);
  }

  async getGroupCourseIds(groupIds: string[]): Promise<Map<string, string | null>> {
    return new Map(groupIds.filter((id) => this.groupCourses.has(id)).map((id) => [id, this.groupCourses.get(id)!]));
  }

  async saveEvaluation(input: {
    submissionId: string;
    evaluatorId: string;
    marksObtained: number;
    maximumMarks: number;
    percentage: number;
    feedback?: string | null;
    privateNotes?: string | null;
    evaluationStatus: 'DRAFT' | 'PUBLISHED';
    publishedAt?: Date | null;
  }): Promise<AssignmentEvaluationRecord | null> {
    const current = this.evaluations.get(input.submissionId)?.[0];
    if (current && current.evaluationStatus !== 'DRAFT') return null;
    const rec: AssignmentEvaluationRecord = {
      id: randomUUID(),
      submissionId: input.submissionId,
      evaluatorId: input.evaluatorId,
      marksObtained: input.marksObtained,
      maximumMarks: input.maximumMarks,
      percentage: input.percentage,
      feedback: input.feedback ?? null,
      privateNotes: input.privateNotes ?? null,
      evaluationStatus: input.evaluationStatus,
      evaluatedAt: new Date(),
      publishedAt: input.publishedAt ?? null,
      createdAt: new Date(),
    };
    // One evaluation per submission, as in the database.
    this.evaluations.set(input.submissionId, [rec]);
    return rec;
  }

  async createRevisionRequest(input: {
    submissionId: string;
    evaluatorId: string;
    revisionInstructions: string;
  }): Promise<AssignmentRevisionRequestRecord> {
    const rec: AssignmentRevisionRequestRecord = {
      id: randomUUID(),
      submissionId: input.submissionId,
      evaluatorId: input.evaluatorId,
      revisionInstructions: input.revisionInstructions,
      requestedAt: new Date(),
      resolvedAt: null,
      status: 'OPEN',
    };
    const list = this.revisions.get(input.submissionId) ?? [];
    list.push(rec);
    this.revisions.set(input.submissionId, list);
    return rec;
  }

  async appendAuditLog(input: {
    assignmentId: string;
    actorUserId: string;
    action: string;
    previousData?: Record<string, unknown>;
    newData?: Record<string, unknown>;
  }): Promise<AssignmentAuditLogRecord> {
    const rec: AssignmentAuditLogRecord = {
      id: randomUUID(),
      assignmentId: input.assignmentId,
      actorUserId: input.actorUserId,
      action: input.action,
      previousData: input.previousData ?? {},
      newData: input.newData ?? {},
      createdAt: new Date(),
    };
    this.auditLogs.push(rec);
    return rec;
  }

  private hydrateSubmission(sub: AssignmentSubmissionRecord): AssignmentSubmissionRecord {
    return {
      ...sub,
      files: this.submissionFiles.get(sub.id) ?? [],
      evaluations: this.evaluations.get(sub.id) ?? [],
      revisionRequests: this.revisions.get(sub.id) ?? [],
    };
  }
}
