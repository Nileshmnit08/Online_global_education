import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { LearningContentRepository } from '../learning-content/interfaces/learning-content.interfaces';
import { LEARNING_CONTENT_REPOSITORY } from '../learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../learning-content/storage/private-object-storage.adapter';
import { LearningDeliveryRepository } from '../learning-delivery/interfaces/learning-delivery.interfaces';
import { LEARNING_DELIVERY_REPOSITORY } from '../learning-delivery/learning-delivery.service';
import {
  CompleteAssignmentUploadDto,
  CreateAssignmentDto,
  EvaluateSubmissionDto,
  InitiateAssignmentUploadDto,
  ReturnForRevisionDto,
  UpdateAssignmentDto,
  UpsertSubmissionDraftDto,
} from './dto/assignments.dto';
import {
  AssignmentRecord,
  AssignmentsRepository,
  AssignmentSubmissionRecord,
} from './interfaces/assignments.interfaces';

export const ASSIGNMENTS_REPOSITORY = 'ASSIGNMENTS_REPOSITORY';

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'ACADEMIC_MANAGER',
  'CONTENT_MANAGER',
  'INSTITUTION_ADMIN',
]);

@Injectable()
export class AssignmentsService {
  constructor(
    @Inject(ASSIGNMENTS_REPOSITORY)
    private readonly repo: AssignmentsRepository,
    @Inject(LEARNING_CONTENT_REPOSITORY)
    private readonly contentRepo: LearningContentRepository,
    @Inject(LEARNING_DELIVERY_REPOSITORY)
    private readonly deliveryRepo: LearningDeliveryRepository,
    private readonly storage: PrivateObjectStorageAdapter,
  ) {}

  // ---------------------------------------------------------------------------
  // Tutor Assignment Management
  // ---------------------------------------------------------------------------

  async createAssignment(dto: CreateAssignmentDto, actor: AuthenticatedUser) {
    await this.assertCanManageCourse(dto.courseId, actor);
    const startAt = new Date(dto.startAt);
    const dueAt = new Date(dto.dueAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime()) || dueAt <= startAt) {
      throw new BadRequestException('dueAt must be a valid timestamp strictly after startAt.');
    }

    // Handing a file out shares it, so it has to be yours to share.
    if (!this.isAdmin(actor)) {
      for (const { resourceId } of dto.resources ?? []) {
        const resource = await this.contentRepo.getLearningResourceById(resourceId);
        if (!resource || resource.ownerUserId !== actor.userId) {
          throw new NotFoundException(`Resource ${resourceId} not found.`);
        }
      }
    }

    const assignment = await this.repo.createAssignment({
      courseId: dto.courseId,
      courseVersionId: dto.courseVersionId ?? null,
      moduleId: dto.moduleId ?? null,
      lessonId: dto.lessonId ?? null,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      instructions: dto.instructions?.trim() ?? null,
      assignmentType: dto.assignmentType,
      maximumMarks: dto.maximumMarks,
      passingMarks: dto.passingMarks ?? null,
      startAt,
      dueAt,
      allowLateSubmission: dto.allowLateSubmission ?? false,
      lateSubmissionPolicy: dto.lateSubmissionPolicy ?? 'BLOCK',
      allowResubmission: dto.allowResubmission ?? true,
      maximumAttempts: dto.maximumAttempts ?? 3,
      status: 'DRAFT',
      createdBy: actor.userId,
      institutionId: dto.institutionId ?? null,
    });

    const targets = dto.targets
      ? await this.repo.replaceAssignmentTargets(assignment.id, dto.targets)
      : [];
    const resources = dto.resources
      ? await this.repo.replaceAssignmentResources(
          assignment.id,
          dto.resources.map((r, i) => ({
            resourceId: r.resourceId,
            displayTitle: r.displayTitle ?? null,
            sequenceNumber: r.sequenceNumber ?? i + 1,
          })),
        )
      : [];

    await this.repo.appendAuditLog({
      assignmentId: assignment.id,
      actorUserId: actor.userId,
      action: 'CREATE_ASSIGNMENT',
      newData: { title: assignment.title, status: assignment.status },
    });

    return { ...assignment, targets, resources };
  }

  async listTutorAssignments(actor: AuthenticatedUser, courseId?: string) {
    const isAdmin = this.isAdmin(actor);
    return this.repo.listAssignments({
      createdBy: isAdmin ? undefined : actor.userId,
      courseId,
    });
  }

  async getTutorAssignmentDetail(assignmentId: string, actor: AuthenticatedUser) {
    const assignment = await this.assertCanManageAssignment(assignmentId, actor);
    const [targets, resources] = await Promise.all([
      this.repo.listAssignmentTargets(assignmentId),
      this.repo.listAssignmentResources(assignmentId),
    ]);
    return { ...assignment, targets, resources };
  }

  async updateAssignment(
    assignmentId: string,
    dto: UpdateAssignmentDto,
    actor: AuthenticatedUser,
  ) {
    const existing = await this.assertCanManageAssignment(assignmentId, actor);
    if (existing.status === 'PUBLISHED') {
      const subs = await this.repo.listSubmissionsByAssignment(assignmentId);
      if (subs.length > 0 && (dto.title || dto.maximumMarks || dto.instructions)) {
        throw new ConflictException(
          'Published assignments with active student submissions cannot alter title, instructions, or maximum marks.',
        );
      }
    }

    const nextStart = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const nextDue = dto.dueAt ? new Date(dto.dueAt) : existing.dueAt;
    if (nextDue <= nextStart) {
      throw new BadRequestException('dueAt must be strictly after startAt.');
    }

    const updated = await this.repo.updateAssignment(assignmentId, {
      title: dto.title?.trim(),
      description: dto.description !== undefined ? dto.description.trim() : undefined,
      instructions: dto.instructions !== undefined ? dto.instructions.trim() : undefined,
      maximumMarks: dto.maximumMarks,
      startAt: dto.startAt ? nextStart : undefined,
      dueAt: dto.dueAt ? nextDue : undefined,
      allowLateSubmission: dto.allowLateSubmission,
      lateSubmissionPolicy: dto.lateSubmissionPolicy,
    });

    await this.repo.appendAuditLog({
      assignmentId,
      actorUserId: actor.userId,
      action: 'UPDATE_ASSIGNMENT',
      previousData: { title: existing.title, dueAt: existing.dueAt },
      newData: { title: updated.title, dueAt: updated.dueAt },
    });

    return updated;
  }

  async publishAssignment(assignmentId: string, actor: AuthenticatedUser) {
    const existing = await this.assertCanManageAssignment(assignmentId, actor);
    if (existing.status === 'PUBLISHED') {
      throw new ConflictException('Assignment is already published.');
    }
    const targets = await this.repo.listAssignmentTargets(assignmentId);
    if (targets.length === 0) {
      throw new BadRequestException('Assign at least one student, group, class, or course target before publishing.');
    }

    const published = await this.repo.updateAssignment(assignmentId, { status: 'PUBLISHED' });
    await this.repo.appendAuditLog({
      assignmentId,
      actorUserId: actor.userId,
      action: 'PUBLISH_ASSIGNMENT',
      previousData: { status: existing.status },
      newData: { status: 'PUBLISHED' },
    });
    return published;
  }

  async cancelAssignment(assignmentId: string, actor: AuthenticatedUser) {
    const existing = await this.assertCanManageAssignment(assignmentId, actor);
    const cancelled = await this.repo.updateAssignment(assignmentId, { status: 'CANCELLED' });
    await this.repo.appendAuditLog({
      assignmentId,
      actorUserId: actor.userId,
      action: 'CANCEL_ASSIGNMENT',
      previousData: { status: existing.status },
      newData: { status: 'CANCELLED' },
    });
    return cancelled;
  }

  async listAssignmentSubmissions(assignmentId: string, actor: AuthenticatedUser) {
    await this.assertCanManageAssignment(assignmentId, actor);
    return this.repo.listSubmissionsByAssignment(assignmentId);
  }

  async getTutorSubmissionDetail(
    assignmentId: string,
    submissionId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertCanManageAssignment(assignmentId, actor);
    const submission = await this.repo.getSubmissionById(submissionId);
    if (!submission || submission.assignmentId !== assignmentId) {
      throw new NotFoundException(`Submission ${submissionId} not found for this assignment.`);
    }
    return submission;
  }

  async evaluateSubmission(
    submissionId: string,
    dto: EvaluateSubmissionDto,
    actor: AuthenticatedUser,
  ) {
    const submission = await this.repo.getSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundException(`Submission ${submissionId} not found.`);
    }
    const assignment = await this.assertCanManageAssignment(submission.assignmentId, actor);
    if (
      submission.submissionStatus !== 'SUBMITTED' &&
      submission.submissionStatus !== 'LATE_SUBMITTED' &&
      submission.submissionStatus !== 'RESUBMITTED' &&
      submission.submissionStatus !== 'UNDER_REVIEW'
    ) {
      throw new BadRequestException('Only submitted attempts can be evaluated.');
    }
    if (dto.marksObtained > assignment.maximumMarks) {
      throw new BadRequestException(
        `marksObtained (${dto.marksObtained}) cannot exceed maximumMarks (${assignment.maximumMarks}).`,
      );
    }

    const percentage = Number(((dto.marksObtained / assignment.maximumMarks) * 100).toFixed(2));
    const publish = dto.publish ?? true;

    const evaluation = await this.repo.createEvaluation({
      submissionId,
      evaluatorId: actor.userId,
      marksObtained: dto.marksObtained,
      maximumMarks: assignment.maximumMarks,
      percentage,
      feedback: dto.feedback?.trim() ?? null,
      privateNotes: dto.privateNotes?.trim() ?? null,
      evaluationStatus: publish ? 'PUBLISHED' : 'DRAFT',
      publishedAt: publish ? new Date() : null,
    });

    if (publish) {
      await this.repo.updateSubmission(submissionId, { submissionStatus: 'EVALUATED' });
    }

    await this.repo.appendAuditLog({
      assignmentId: assignment.id,
      actorUserId: actor.userId,
      action: publish ? 'PUBLISH_EVALUATION' : 'SAVE_DRAFT_EVALUATION',
      newData: { submissionId, marksObtained: dto.marksObtained },
    });

    return evaluation;
  }

  async returnSubmissionForRevision(
    submissionId: string,
    dto: ReturnForRevisionDto,
    actor: AuthenticatedUser,
  ) {
    const submission = await this.repo.getSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundException(`Submission ${submissionId} not found.`);
    }
    const assignment = await this.assertCanManageAssignment(submission.assignmentId, actor);

    const revision = await this.repo.createRevisionRequest({
      submissionId,
      evaluatorId: actor.userId,
      revisionInstructions: dto.revisionInstructions.trim(),
    });
    const updated = await this.repo.updateSubmission(submissionId, {
      submissionStatus: 'RETURNED_FOR_REVISION',
    });

    await this.repo.appendAuditLog({
      assignmentId: assignment.id,
      actorUserId: actor.userId,
      action: 'RETURN_FOR_REVISION',
      newData: { submissionId },
    });

    return { submission: updated, revision };
  }

  // ---------------------------------------------------------------------------
  // Student Assignment & Submission Flows
  // ---------------------------------------------------------------------------

  async listStudentAssignments(actor: AuthenticatedUser) {
    const assignments = await this.repo.listAssignmentsForStudent(actor.userId);
    return Promise.all(
      assignments.map(async (assignment) => {
        const attempts = await this.repo.listSubmissionsByStudentAndAssignment(
          actor.userId,
          assignment.id,
        );
        const latest = attempts[0] ?? null;
        return {
          ...assignment,
          latestSubmission: latest ? this.sanitizeSubmissionForLearner(latest) : null,
        };
      }),
    );
  }

  async getStudentAssignmentDetail(assignmentId: string, actor: AuthenticatedUser) {
    const assignment = await this.assertStudentTargeted(assignmentId, actor.userId);
    const [resources, attempts] = await Promise.all([
      this.repo.listAssignmentResources(assignmentId),
      this.repo.listSubmissionsByStudentAndAssignment(actor.userId, assignmentId),
    ]);
    return {
      ...assignment,
      resources,
      attempts: attempts.map((a) => this.sanitizeSubmissionForLearner(a)),
    };
  }

  async startStudentAssignment(assignmentId: string, actor: AuthenticatedUser) {
    const assignment = await this.assertStudentTargeted(assignmentId, actor.userId);
    this.assertAssignmentWindowStarted(assignment);

    const attempts = await this.repo.listSubmissionsByStudentAndAssignment(
      actor.userId,
      assignmentId,
    );
    const inProgress = attempts.find((a) => a.submissionStatus === 'IN_PROGRESS');
    if (inProgress) return this.sanitizeSubmissionForLearner(inProgress);

    const created = await this.repo.createSubmission({
      assignmentId,
      studentId: actor.userId,
      attemptNumber: attempts.length + 1,
      submissionStatus: 'IN_PROGRESS',
      isLate: false,
    });
    return this.sanitizeSubmissionForLearner(created);
  }

  async createOrSaveSubmissionDraft(
    assignmentId: string,
    dto: UpsertSubmissionDraftDto,
    actor: AuthenticatedUser,
  ) {
    const assignment = await this.assertStudentTargeted(assignmentId, actor.userId);
    this.assertAssignmentWindowStarted(assignment);
    await this.validateAttachmentResources(dto.files, actor);

    const attempts = await this.repo.listSubmissionsByStudentAndAssignment(
      actor.userId,
      assignmentId,
    );
    let draft = attempts.find((a) => a.submissionStatus === 'IN_PROGRESS');
    if (!draft) {
      if (attempts.length >= assignment.maximumAttempts) {
        throw new BadRequestException('Maximum submission attempts reached.');
      }
      draft = await this.repo.createSubmission({
        assignmentId,
        studentId: actor.userId,
        attemptNumber: attempts.length + 1,
        writtenAnswer: dto.writtenAnswer ? this.storage.sanitizeText(dto.writtenAnswer) : null,
        submissionComments: dto.submissionComments
          ? this.storage.sanitizeText(dto.submissionComments)
          : null,
        submissionStatus: 'IN_PROGRESS',
        isLate: false,
      });
    } else {
      draft = await this.repo.updateSubmission(draft.id, {
        writtenAnswer:
          dto.writtenAnswer !== undefined ? this.storage.sanitizeText(dto.writtenAnswer) : undefined,
        submissionComments:
          dto.submissionComments !== undefined
            ? this.storage.sanitizeText(dto.submissionComments)
            : undefined,
      });
    }

    if (dto.files) {
      const files = await this.repo.replaceSubmissionFiles(draft.id, dto.files);
      draft.files = files;
    }

    return this.sanitizeSubmissionForLearner(draft);
  }

  async updateSubmissionDraft(
    submissionId: string,
    dto: UpsertSubmissionDraftDto,
    actor: AuthenticatedUser,
  ) {
    const submission = await this.repo.getSubmissionById(submissionId);
    if (!submission || submission.studentId !== actor.userId) {
      throw new ForbiddenException('You can only edit your own submission draft.');
    }
    if (submission.submissionStatus !== 'IN_PROGRESS') {
      throw new ConflictException('Submitted attempts are immutable and cannot be modified.');
    }
    await this.validateAttachmentResources(dto.files, actor);

    const updated = await this.repo.updateSubmission(submissionId, {
      writtenAnswer:
        dto.writtenAnswer !== undefined ? this.storage.sanitizeText(dto.writtenAnswer) : undefined,
      submissionComments:
        dto.submissionComments !== undefined
          ? this.storage.sanitizeText(dto.submissionComments)
          : undefined,
    });

    if (dto.files) {
      updated.files = await this.repo.replaceSubmissionFiles(submissionId, dto.files);
    }

    return this.sanitizeSubmissionForLearner(updated);
  }

  async submitSubmission(submissionId: string, actor: AuthenticatedUser) {
    const submission = await this.repo.getSubmissionById(submissionId);
    if (!submission || submission.studentId !== actor.userId) {
      throw new ForbiddenException('You can only submit your own assignment attempt.');
    }
    if (submission.submissionStatus !== 'IN_PROGRESS') {
      throw new ConflictException('This submission attempt has already been submitted.');
    }

    const assignment = await this.assertStudentTargeted(submission.assignmentId, actor.userId);
    this.assertAssignmentWindowStarted(assignment);

    const now = new Date();
    const isLate = now > assignment.dueAt;
    if (isLate && !assignment.allowLateSubmission) {
      throw new BadRequestException(
        'Assignment deadline has passed and late submissions are not permitted.',
      );
    }

    const hasPreviousSubmittedAttempt =
      submission.attemptNumber > 1 &&
      (await this.repo.listSubmissionsByStudentAndAssignment(actor.userId, assignment.id)).some(
        (a) => a.attemptNumber < submission.attemptNumber && a.submittedAt !== null,
      );

    const nextStatus = isLate
      ? 'LATE_SUBMITTED'
      : hasPreviousSubmittedAttempt
        ? 'RESUBMITTED'
        : 'SUBMITTED';

    const submitted = await this.repo.updateSubmission(submissionId, {
      submissionStatus: nextStatus,
      submittedAt: now,
      isLate,
    });

    return this.sanitizeSubmissionForLearner(submitted);
  }

  async getSubmissionStatus(submissionId: string, actor: AuthenticatedUser) {
    const submission = await this.repo.getSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundException(`Submission ${submissionId} not found.`);
    }
    if (submission.studentId !== actor.userId && !this.isAdmin(actor)) {
      throw new ForbiddenException('Cross-student submission access is denied.');
    }
    return this.sanitizeSubmissionForLearner(submission);
  }

  async resubmitSubmission(
    submissionId: string,
    dto: UpsertSubmissionDraftDto,
    actor: AuthenticatedUser,
  ) {
    const previous = await this.repo.getSubmissionById(submissionId);
    if (!previous || previous.studentId !== actor.userId) {
      throw new ForbiddenException('You can only resubmit your own assignment.');
    }
    const assignment = await this.assertStudentTargeted(previous.assignmentId, actor.userId);
    if (!assignment.allowResubmission) {
      throw new ForbiddenException('Resubmission is not enabled for this assignment.');
    }

    const attempts = await this.repo.listSubmissionsByStudentAndAssignment(
      actor.userId,
      assignment.id,
    );
    if (attempts.length >= assignment.maximumAttempts) {
      throw new BadRequestException('Maximum submission attempts reached.');
    }

    const now = new Date();
    const isLate = now > assignment.dueAt;
    if (isLate && !assignment.allowLateSubmission) {
      throw new BadRequestException('Deadline has passed and late resubmissions are blocked.');
    }
    await this.validateAttachmentResources(dto.files, actor);

    const nextAttempt = await this.repo.createSubmission({
      assignmentId: assignment.id,
      studentId: actor.userId,
      attemptNumber: Math.max(...attempts.map((a) => a.attemptNumber)) + 1,
      writtenAnswer: dto.writtenAnswer ? this.storage.sanitizeText(dto.writtenAnswer) : null,
      submissionComments: dto.submissionComments
        ? this.storage.sanitizeText(dto.submissionComments)
        : null,
      submissionStatus: 'RESUBMITTED',
      submittedAt: now,
      isLate,
    });

    if (dto.files) {
      nextAttempt.files = await this.repo.replaceSubmissionFiles(nextAttempt.id, dto.files);
    }

    return this.sanitizeSubmissionForLearner(nextAttempt);
  }

  // ---------------------------------------------------------------------------
  // Parent Assignment Monitoring
  // ---------------------------------------------------------------------------

  async listParentChildAssignments(studentId: string, actor: AuthenticatedUser) {
    const authorized = await this.deliveryRepo.isParentAuthorizedForStudent(actor.userId, studentId);
    if (!authorized) {
      throw new ForbiddenException('Active guardian relationship is required.');
    }
    const assignments = await this.repo.listAssignmentsForStudent(studentId);
    return Promise.all(
      assignments.map(async (assignment) => {
        const attempts = await this.repo.listSubmissionsByStudentAndAssignment(
          studentId,
          assignment.id,
        );
        const latest = attempts[0] ?? null;
        return {
          ...assignment,
          latestSubmission: latest ? this.sanitizeSubmissionForLearner(latest) : null,
        };
      }),
    );
  }

  async getParentChildAssignmentDetail(
    studentId: string,
    assignmentId: string,
    actor: AuthenticatedUser,
  ) {
    const authorized = await this.deliveryRepo.isParentAuthorizedForStudent(actor.userId, studentId);
    if (!authorized) {
      throw new ForbiddenException('Active guardian relationship is required.');
    }
    const assignment = await this.assertStudentTargeted(assignmentId, studentId);
    const attempts = await this.repo.listSubmissionsByStudentAndAssignment(studentId, assignmentId);
    return {
      ...assignment,
      attempts: attempts.map((a) => this.sanitizeSubmissionForLearner(a)),
    };
  }

  // ---------------------------------------------------------------------------
  // Private File Uploads for Assignments & Submissions
  // ---------------------------------------------------------------------------

  async initiateAssignmentUpload(dto: InitiateAssignmentUploadDto, actor: AuthenticatedUser) {
    const upload = this.storage.createPresignedUpload({
      resourceType: dto.resourceType,
      title: dto.title,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      fileSizeBytes: dto.fileSizeBytes,
      accessLevel: 'ENROLLED',
      ownerUserId: actor.userId,
    });

    const resource = await this.contentRepo.createLearningResource({
      resourceType: dto.resourceType,
      title: dto.title.trim(),
      storageKey: upload.storageKey,
      mimeType: dto.mimeType.trim(),
      fileSizeBytes: dto.fileSizeBytes,
      scanStatus: 'PENDING',
      accessLevel: 'ENROLLED',
      ownerUserId: actor.userId,
      status: 'ACTIVE',
    });

    return { resource, upload };
  }

  async completeAssignmentUpload(dto: CompleteAssignmentUploadDto, actor: AuthenticatedUser) {
    const resource = await this.contentRepo.getLearningResourceById(dto.resourceId);
    if (!resource) {
      throw new NotFoundException(`Resource ${dto.resourceId} not found.`);
    }
    if (resource.ownerUserId !== actor.userId && !this.isAdmin(actor)) {
      throw new ForbiddenException('You do not own this upload.');
    }
    // No storage is connected, so the server cannot check that a file arrived or is safe.
    // Nothing is marked as uploaded on the browser's word.
    throw new ConflictException(
      'This upload cannot be confirmed: file storage is not available yet.',
    );
  }

  // ---------------------------------------------------------------------------
  // Helpers & Guards
  // ---------------------------------------------------------------------------

  private isAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.some((r) => ADMIN_ROLES.has(r));
  }

  private async assertCanManageCourse(courseId: string, actor: AuthenticatedUser): Promise<void> {
    if (this.isAdmin(actor)) return;
    const isAssigned = await this.contentRepo.isTutorAssignedToCourse(actor.userId, courseId);
    if (!isAssigned) {
      throw new ForbiddenException('You are not assigned to manage assignments for this course.');
    }
  }

  private async assertCanManageAssignment(
    assignmentId: string,
    actor: AuthenticatedUser,
  ): Promise<AssignmentRecord> {
    const assignment = await this.repo.getAssignmentById(assignmentId);
    if (!assignment) {
      throw new NotFoundException(`Assignment ${assignmentId} not found.`);
    }
    if (this.isAdmin(actor) || assignment.createdBy === actor.userId) {
      return assignment;
    }
    const isAssigned = await this.contentRepo.isTutorAssignedToCourse(
      actor.userId,
      assignment.courseId,
    );
    if (!isAssigned) {
      throw new ForbiddenException('You are not authorized to manage or grade this assignment.');
    }
    return assignment;
  }

  private async assertStudentTargeted(
    assignmentId: string,
    studentId: string,
  ): Promise<AssignmentRecord> {
    const assignment = await this.repo.getAssignmentById(assignmentId);
    if (!assignment || assignment.status !== 'PUBLISHED') {
      throw new NotFoundException(`Published assignment ${assignmentId} not found.`);
    }
    const [targets, groupIds, courseIds] = await Promise.all([
      this.repo.listAssignmentTargets(assignmentId),
      this.repo.getStudentGroupAndClassIds(studentId),
      this.repo.getStudentEnrolledCourseIds(studentId),
    ]);

    const isTargeted = targets.some(
      (t) =>
        (t.targetType === 'STUDENT' && t.targetId === studentId) ||
        ((t.targetType === 'ACADEMIC_GROUP' || t.targetType === 'CLASS') &&
          groupIds.includes(t.targetId)) ||
        (t.targetType === 'COURSE_ENROLMENT' && courseIds.includes(t.targetId)),
    );

    if (!isTargeted) {
      throw new ForbiddenException('This assignment is not assigned to you.');
    }
    return assignment;
  }

  private assertAssignmentWindowStarted(assignment: AssignmentRecord): void {
    if (new Date() < assignment.startAt) {
      throw new BadRequestException('Submissions are not open before the assignment start date.');
    }
  }

  /** A student may only attach their own uploads. Another person's file looks the same as a missing one. */
  private async validateAttachmentResources(
    files: UpsertSubmissionDraftDto['files'],
    actor: AuthenticatedUser,
  ): Promise<void> {
    for (const { resourceId: rid } of files ?? []) {
      const res = await this.contentRepo.getLearningResourceById(rid);
      if (!res || res.ownerUserId !== actor.userId || res.status === 'DELETED') {
        throw new NotFoundException(`Resource ${rid} not found.`);
      }
      if (res.scanStatus === 'INFECTED' || res.scanStatus === 'FAILED') {
        throw new BadRequestException(
          `Resource "${res.title}" cannot be attached (scanStatus: ${res.scanStatus}).`,
        );
      }
    }
  }

  private sanitizeSubmissionForLearner(
    submission: AssignmentSubmissionRecord,
  ): AssignmentSubmissionRecord {
    const publishedEvaluations = (submission.evaluations ?? [])
      .filter((e) => e.evaluationStatus === 'PUBLISHED')
      .map((e) => ({
        ...e,
        privateNotes: null,
      }));
    return {
      ...submission,
      evaluations: publishedEvaluations,
    };
  }
}
