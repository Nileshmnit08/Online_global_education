import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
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
} from './interfaces/assignments.interfaces';

@Injectable()
export class PrismaAssignmentsRepository implements AssignmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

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
    const row = await this.prisma.assignment.create({
      data: {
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
      },
    });
    return this.mapAssignment(row);
  }

  async getAssignmentById(assignmentId: string): Promise<AssignmentRecord | null> {
    const row = await this.prisma.assignment.findUnique({ where: { id: assignmentId } });
    return row ? this.mapAssignment(row) : null;
  }

  async listAssignments(filter: {
    createdBy?: string;
    courseId?: string;
    status?: string;
  }): Promise<AssignmentRecord[]> {
    const where: Record<string, unknown> = {};
    if (filter.createdBy) where.createdBy = filter.createdBy;
    if (filter.courseId) where.courseId = filter.courseId;
    if (filter.status) where.status = filter.status;
    const rows = await this.prisma.assignment.findMany({
      where,
      orderBy: { dueAt: 'asc' },
    });
    return rows.map((r) => this.mapAssignment(r));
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
    const row = await this.prisma.assignment.update({
      where: { id: assignmentId },
      data: patch,
    });
    return this.mapAssignment(row);
  }

  async replaceAssignmentTargets(
    assignmentId: string,
    targets: Array<{ targetType: AssignmentTargetType; targetId: string }>,
  ): Promise<AssignmentTargetRecord[]> {
    await this.prisma.assignmentTarget.deleteMany({ where: { assignmentId } });
    if (targets.length === 0) return [];
    // One insert for all targets (it was one per target).
    const created = await this.prisma.assignmentTarget.createManyAndReturn({
      data: targets.map((t) => ({ assignmentId, targetType: t.targetType, targetId: t.targetId })),
    });
    return created.map((t) => ({
      id: t.id,
      assignmentId: t.assignmentId,
      targetType: t.targetType as AssignmentTargetType,
      targetId: t.targetId,
      createdAt: t.createdAt,
    }));
  }

  async listAssignmentTargets(assignmentId: string): Promise<AssignmentTargetRecord[]> {
    const rows = await this.prisma.assignmentTarget.findMany({ where: { assignmentId } });
    return rows.map((t) => ({
      id: t.id,
      assignmentId: t.assignmentId,
      targetType: t.targetType as AssignmentTargetType,
      targetId: t.targetId,
      createdAt: t.createdAt,
    }));
  }

  async replaceAssignmentResources(
    assignmentId: string,
    resources: Array<{ resourceId: string; displayTitle?: string | null; sequenceNumber: number }>,
  ): Promise<AssignmentResourceRecord[]> {
    await this.prisma.assignmentResource.deleteMany({ where: { assignmentId } });
    if (resources.length === 0) return [];
    const created = await Promise.all(
      resources.map((r) =>
        this.prisma.assignmentResource.create({
          data: {
            assignmentId,
            resourceId: r.resourceId,
            displayTitle: r.displayTitle ?? null,
            sequenceNumber: r.sequenceNumber,
          },
        }),
      ),
    );
    return created;
  }

  async listAssignmentResources(assignmentId: string): Promise<AssignmentResourceRecord[]> {
    return this.prisma.assignmentResource.findMany({
      where: { assignmentId },
      orderBy: { sequenceNumber: 'asc' },
    });
  }

  async getStudentGroupAndClassIds(studentId: string): Promise<string[]> {
    const [memberships, classAssignments] = await Promise.all([
      this.prisma.academicGroupMembership.findMany({
        where: { studentId, status: 'ACTIVE' },
        select: { groupId: true },
      }),
      this.prisma.studentClassAssignment.findMany({
        where: { studentEnrolment: { studentId }, status: 'ACTIVE' },
        select: { classId: true },
      }),
    ]);
    return Array.from(
      new Set([
        ...memberships.map((m) => m.groupId),
        ...classAssignments.map((c) => c.classId),
      ]),
    );
  }

  async getStudentEnrolledCourseIds(studentId: string): Promise<string[]> {
    const rows = await this.prisma.studentCourseEnrolment.findMany({
      where: {
        studentId,
        status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] },
      },
      select: { courseId: true },
    });
    return Array.from(new Set(rows.map((r) => r.courseId)));
  }

  async listAssignmentsForStudent(studentId: string): Promise<AssignmentRecord[]> {
    const [groupIds, courseIds] = await Promise.all([
      this.getStudentGroupAndClassIds(studentId),
      this.getStudentEnrolledCourseIds(studentId),
    ]);

    const targets = await this.prisma.assignmentTarget.findMany({
      where: {
        OR: [
          { targetType: 'STUDENT', targetId: studentId },
          ...(groupIds.length > 0
            ? [{ targetType: { in: ['ACADEMIC_GROUP', 'CLASS'] }, targetId: { in: groupIds } }]
            : []),
          ...(courseIds.length > 0
            ? [{ targetType: 'COURSE_ENROLMENT', targetId: { in: courseIds } }]
            : []),
        ],
      },
      select: { assignmentId: true },
    });

    const assignmentIds = Array.from(new Set(targets.map((t) => t.assignmentId)));
    if (assignmentIds.length === 0) return [];

    const [rows, worked] = await Promise.all([
      this.prisma.assignment.findMany({
        where: { id: { in: assignmentIds }, status: 'PUBLISHED' },
        orderBy: { dueAt: 'asc' },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { studentId, assignmentId: { in: assignmentIds }, submittedAt: { not: null } },
        select: { assignmentId: true },
        distinct: ['assignmentId'],
      }),
    ]);
    // Work for a course the student has left is no longer theirs to do; what they already handed in stays visible.
    const history = new Set(worked.map((w) => w.assignmentId));
    return rows.filter((r) => courseIds.includes(r.courseId) || history.has(r.id)).map((r) => this.mapAssignment(r));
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
    try {
      const row = await this.prisma.assignmentSubmission.create({
        data: {
          assignmentId: input.assignmentId,
          studentId: input.studentId,
          attemptNumber: input.attemptNumber,
          writtenAnswer: input.writtenAnswer ?? null,
          submissionComments: input.submissionComments ?? null,
          submissionStatus: input.submissionStatus,
          submittedAt: input.submittedAt ?? null,
          isLate: input.isLate,
        },
        include: { files: true, evaluations: true, revisionRequests: true },
      });
      return this.mapSubmission(row);
    } catch (error) {
      // Attempt numbers are unique per student and assignment: a second request for the same attempt lost the race.
      if (isUniqueViolation(error)) throw new ConflictException('This attempt has already been created. Reload to see it.');
      throw error;
    }
  }

  async transitionSubmission(
    submissionId: string,
    from: SubmissionStatus[],
    patch: Partial<{ submissionStatus: SubmissionStatus; submittedAt: Date | null; isLate: boolean }>,
  ): Promise<AssignmentSubmissionRecord | null> {
    const { count } = await this.prisma.assignmentSubmission.updateMany({
      where: { id: submissionId, submissionStatus: { in: from } },
      data: patch,
    });
    return count ? this.getSubmissionById(submissionId) : null;
  }

  async getGroupCourseIds(groupIds: string[]): Promise<Map<string, string | null>> {
    if (groupIds.length === 0) return new Map();
    const rows = await this.prisma.academicGroup.findMany({ where: { id: { in: groupIds } }, select: { id: true, courseId: true } });
    return new Map(rows.map((r) => [r.id, r.courseId]));
  }

  async getSubmissionById(submissionId: string): Promise<AssignmentSubmissionRecord | null> {
    const row = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: { files: true, evaluations: true, revisionRequests: true },
    });
    return row ? this.mapSubmission(row) : null;
  }

  async listSubmissionsByAssignment(assignmentId: string): Promise<AssignmentSubmissionRecord[]> {
    const rows = await this.prisma.assignmentSubmission.findMany({
      where: { assignmentId },
      orderBy: [{ updatedAt: 'desc' }],
      include: { files: true, evaluations: true, revisionRequests: true },
    });
    return rows.map((r) => this.mapSubmission(r));
  }

  async listSubmissionsByAssignments(assignmentIds: string[]): Promise<AssignmentSubmissionRecord[]> {
    if (!assignmentIds.length) return [];
    const rows = await this.prisma.assignmentSubmission.findMany({
      where: { assignmentId: { in: assignmentIds } },
      orderBy: [{ updatedAt: 'desc' }],
      include: { files: true, evaluations: true, revisionRequests: true },
    });
    return rows.map((r) => this.mapSubmission(r));
  }

  async listSubmissionsByStudentAndAssignment(
    studentId: string,
    assignmentId: string,
  ): Promise<AssignmentSubmissionRecord[]> {
    const rows = await this.prisma.assignmentSubmission.findMany({
      where: { studentId, assignmentId },
      orderBy: { attemptNumber: 'desc' },
      include: { files: true, evaluations: true, revisionRequests: true },
    });
    return rows.map((r) => this.mapSubmission(r));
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
    const row = await this.prisma.assignmentSubmission.update({
      where: { id: submissionId },
      data: patch,
      include: { files: true, evaluations: true, revisionRequests: true },
    });
    return this.mapSubmission(row);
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
    await this.prisma.assignmentSubmissionFile.deleteMany({ where: { submissionId } });
    if (files.length === 0) return [];
    const created = await Promise.all(
      files.map((f) =>
        this.prisma.assignmentSubmissionFile.create({
          data: {
            submissionId,
            resourceId: f.resourceId,
            fileCategory: f.fileCategory,
            displayName: f.displayName,
            sequenceNumber: f.sequenceNumber,
          },
        }),
      ),
    );
    return created.map((f) => ({
      id: f.id,
      submissionId: f.submissionId,
      resourceId: f.resourceId,
      fileCategory: f.fileCategory as SubmissionFileCategory,
      displayName: f.displayName,
      sequenceNumber: f.sequenceNumber,
      createdAt: f.createdAt,
    }));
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
    const data = {
      evaluatorId: input.evaluatorId,
      marksObtained: input.marksObtained,
      maximumMarks: input.maximumMarks,
      percentage: input.percentage,
      feedback: input.feedback ?? null,
      privateNotes: input.privateNotes ?? null,
      evaluationStatus: input.evaluationStatus,
      evaluatedAt: new Date(),
      publishedAt: input.publishedAt ?? null,
    };
    // The database holds one evaluation per submission. A draft is replaced in place; a released one never is.
    const { count } = await this.prisma.assignmentEvaluation.updateMany({
      where: { submissionId: input.submissionId, evaluationStatus: 'DRAFT' },
      data,
    });
    if (!count) {
      try {
        await this.prisma.assignmentEvaluation.create({ data: { submissionId: input.submissionId, ...data } });
      } catch (error) {
        // One already exists and is not a draft (released, or released by a simultaneous request).
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    }
    const row = await this.prisma.assignmentEvaluation.findFirstOrThrow({ where: { submissionId: input.submissionId } });
    return this.mapEvaluation(row);
  }

  async createRevisionRequest(input: {
    submissionId: string;
    evaluatorId: string;
    revisionInstructions: string;
  }): Promise<AssignmentRevisionRequestRecord> {
    const row = await this.prisma.assignmentRevisionRequest.create({
      data: {
        submissionId: input.submissionId,
        evaluatorId: input.evaluatorId,
        revisionInstructions: input.revisionInstructions,
        status: 'OPEN',
      },
    });
    return {
      id: row.id,
      submissionId: row.submissionId,
      evaluatorId: row.evaluatorId,
      revisionInstructions: row.revisionInstructions,
      requestedAt: row.requestedAt,
      resolvedAt: row.resolvedAt,
      status: row.status as 'OPEN' | 'RESOLVED',
    };
  }

  async appendAuditLog(input: {
    assignmentId: string;
    actorUserId: string;
    action: string;
    previousData?: Record<string, unknown>;
    newData?: Record<string, unknown>;
  }): Promise<AssignmentAuditLogRecord> {
    const row = await this.prisma.assignmentAuditLog.create({
      data: {
        assignmentId: input.assignmentId,
        actorUserId: input.actorUserId,
        action: input.action,
        previousData: (input.previousData ?? {}) as object,
        newData: (input.newData ?? {}) as object,
      },
    });
    return {
      id: row.id,
      assignmentId: row.assignmentId,
      actorUserId: row.actorUserId,
      action: row.action,
      previousData: (row.previousData as Record<string, unknown>) ?? {},
      newData: (row.newData as Record<string, unknown>) ?? {},
      createdAt: row.createdAt,
    };
  }

  private mapAssignment(row: {
    id: string;
    courseId: string;
    courseVersionId: string | null;
    moduleId: string | null;
    lessonId: string | null;
    title: string;
    description: string | null;
    instructions: string | null;
    assignmentType: string;
    maximumMarks: unknown;
    passingMarks: unknown;
    startAt: Date;
    dueAt: Date;
    allowLateSubmission: boolean;
    lateSubmissionPolicy: string;
    allowResubmission: boolean;
    maximumAttempts: number;
    status: string;
    createdBy: string;
    institutionId: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): AssignmentRecord {
    return {
      id: row.id,
      courseId: row.courseId,
      courseVersionId: row.courseVersionId,
      moduleId: row.moduleId,
      lessonId: row.lessonId,
      title: row.title,
      description: row.description,
      instructions: row.instructions,
      assignmentType: row.assignmentType as AssignmentType,
      maximumMarks: Number(row.maximumMarks),
      passingMarks: row.passingMarks !== null ? Number(row.passingMarks) : null,
      startAt: row.startAt,
      dueAt: row.dueAt,
      allowLateSubmission: row.allowLateSubmission,
      lateSubmissionPolicy: row.lateSubmissionPolicy,
      allowResubmission: row.allowResubmission,
      maximumAttempts: row.maximumAttempts,
      status: row.status as AssignmentStatus,
      createdBy: row.createdBy,
      institutionId: row.institutionId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapEvaluation(row: {
    id: string;
    submissionId: string;
    evaluatorId: string;
    marksObtained: unknown;
    maximumMarks: unknown;
    percentage: unknown;
    feedback: string | null;
    privateNotes: string | null;
    evaluationStatus: string;
    evaluatedAt: Date;
    publishedAt: Date | null;
    createdAt: Date;
  }): AssignmentEvaluationRecord {
    return {
      id: row.id,
      submissionId: row.submissionId,
      evaluatorId: row.evaluatorId,
      marksObtained: Number(row.marksObtained),
      maximumMarks: Number(row.maximumMarks),
      percentage: Number(row.percentage),
      feedback: row.feedback,
      privateNotes: row.privateNotes,
      evaluationStatus: row.evaluationStatus as 'DRAFT' | 'PUBLISHED',
      evaluatedAt: row.evaluatedAt,
      publishedAt: row.publishedAt,
      createdAt: row.createdAt,
    };
  }

  private mapSubmission(row: {
    id: string;
    assignmentId: string;
    studentId: string;
    attemptNumber: number;
    writtenAnswer: string | null;
    submissionComments: string | null;
    submissionStatus: string;
    submittedAt: Date | null;
    isLate: boolean;
    createdAt: Date;
    updatedAt: Date;
    files?: Array<{
      id: string;
      submissionId: string;
      resourceId: string;
      fileCategory: string;
      displayName: string;
      sequenceNumber: number;
      createdAt: Date;
    }>;
    evaluations?: Array<{
      id: string;
      submissionId: string;
      evaluatorId: string;
      marksObtained: unknown;
      maximumMarks: unknown;
      percentage: unknown;
      feedback: string | null;
      privateNotes: string | null;
      evaluationStatus: string;
      evaluatedAt: Date;
      publishedAt: Date | null;
      createdAt: Date;
    }>;
    revisionRequests?: Array<{
      id: string;
      submissionId: string;
      evaluatorId: string;
      revisionInstructions: string;
      requestedAt: Date;
      resolvedAt: Date | null;
      status: string;
    }>;
  }): AssignmentSubmissionRecord {
    return {
      id: row.id,
      assignmentId: row.assignmentId,
      studentId: row.studentId,
      attemptNumber: row.attemptNumber,
      writtenAnswer: row.writtenAnswer,
      submissionComments: row.submissionComments,
      submissionStatus: row.submissionStatus as SubmissionStatus,
      submittedAt: row.submittedAt,
      isLate: row.isLate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      files: row.files?.map((f) => ({
        id: f.id,
        submissionId: f.submissionId,
        resourceId: f.resourceId,
        fileCategory: f.fileCategory as SubmissionFileCategory,
        displayName: f.displayName,
        sequenceNumber: f.sequenceNumber,
        createdAt: f.createdAt,
      })),
      evaluations: row.evaluations?.map((e) => this.mapEvaluation(e)),
      revisionRequests: row.revisionRequests?.map((r) => ({
        id: r.id,
        submissionId: r.submissionId,
        evaluatorId: r.evaluatorId,
        revisionInstructions: r.revisionInstructions,
        requestedAt: r.requestedAt,
        resolvedAt: r.resolvedAt,
        status: r.status as 'OPEN' | 'RESOLVED',
      })),
    };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
