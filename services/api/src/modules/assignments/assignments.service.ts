import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { LearningContentRepository } from '../learning-content/interfaces/learning-content.interfaces';
import { LEARNING_CONTENT_REPOSITORY } from '../learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../learning-content/storage/private-object-storage.adapter';
import { SupabaseObjectStorage } from '../learning-content/storage/supabase-object-storage';
import {
  COMPLETE_GRACE_MS,
  SUBMISSION_ALLOWED_MIME,
  SUBMISSION_RESOURCE_TYPES,
  UPLOAD_WINDOW_MS,
  isSubmissionKey,
  submissionKeyPrefix,
} from './submission-upload.rules';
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
  SubmissionStatus,
} from './interfaces/assignments.interfaces';

export const ASSIGNMENTS_REPOSITORY = 'ASSIGNMENTS_REPOSITORY';

/** States of an attempt that has been handed in and not yet graded or returned. */
const HANDED_IN: SubmissionStatus[] = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];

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
    private readonly storage: PrivateObjectStorageAdapter,
    @Optional() private readonly objects?: SupabaseObjectStorage,
  ) {}

  // ---------------------------------------------------------------------------
  // Tutor Assignment Management
  // ---------------------------------------------------------------------------

  async createAssignment(dto: CreateAssignmentDto, actor: AuthenticatedUser) {
    await this.assertCanManageCourse(dto.courseId, actor);
    await this.assertTargetsInCourse(dto.courseId, dto.targets ?? [], actor);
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
    const list = await this.repo.listAssignments({
      createdBy: isAdmin ? undefined : actor.userId,
      courseId,
    });
    if (isAdmin) return list;
    // Writing an assignment does not keep access to it after the tutor leaves the course.
    // One lookup of the courses the tutor teaches, not one access check (several queries) per course.
    const teaching = new Set(await this.contentRepo.listTutorCourseIds(actor.userId));
    return list.filter((a) => teaching.has(a.courseId));
  }

  /**
   * Every attempt on the tutor's own published assignments, in the same shape as `listAssignmentSubmissions`, with
   * the assignment id on each. The tutor's assignments page used to fetch this one assignment at a time.
   */
  async listTutorSubmissions(actor: AuthenticatedUser) {
    // Always the caller's own assignments (an administrator is not handed every tutor's attempts here).
    const own = await this.repo.listAssignments({ createdBy: actor.userId });
    let visible = own;
    if (!this.isAdmin(actor)) {
      const teaching = new Set(await this.contentRepo.listTutorCourseIds(actor.userId));
      visible = own.filter((a) => teaching.has(a.courseId));
    }
    const ids = visible.filter((a) => a.status !== 'DRAFT' && a.status !== 'CANCELLED').map((a) => a.id);
    return this.repo.listSubmissionsByAssignments(ids);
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
    if (submission.submissionStatus === 'EVALUATED') {
      throw new ConflictException('This grade has already been released and cannot be changed here.');
    }
    if (!HANDED_IN.includes(submission.submissionStatus)) {
      throw new BadRequestException('Only submitted attempts can be evaluated.');
    }
    if (dto.marksObtained > assignment.maximumMarks) {
      throw new BadRequestException(
        `marksObtained (${dto.marksObtained}) cannot exceed maximumMarks (${assignment.maximumMarks}).`,
      );
    }

    const percentage = Number(((dto.marksObtained / assignment.maximumMarks) * 100).toFixed(2));
    const publish = dto.publish ?? true;

    const previous = submission.evaluations?.[0] ?? null;
    const evaluation = await this.repo.saveEvaluation({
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
    if (!evaluation) {
      throw new ConflictException('This grade has already been released and cannot be changed here.');
    }

    if (publish) {
      await this.repo.transitionSubmission(submissionId, HANDED_IN, { submissionStatus: 'EVALUATED' });
    }

    await this.repo.appendAuditLog({
      assignmentId: assignment.id,
      actorUserId: actor.userId,
      action: publish ? 'PUBLISH_EVALUATION' : 'SAVE_DRAFT_EVALUATION',
      previousData: previous
        ? { submissionId, marksObtained: previous.marksObtained, evaluationStatus: previous.evaluationStatus }
        : undefined,
      newData: { submissionId, marksObtained: dto.marksObtained, evaluationStatus: evaluation.evaluationStatus },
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

    // Claimed first, in one statement: a draft cannot be returned, and a double click returns it once.
    const returned = await this.repo.transitionSubmission(submissionId, [...HANDED_IN, 'EVALUATED'], {
      submissionStatus: 'RETURNED_FOR_REVISION',
    });
    if (!returned) {
      throw new ConflictException('Only work that has been handed in can be returned, and only once.');
    }
    const revision = await this.repo.createRevisionRequest({
      submissionId,
      evaluatorId: actor.userId,
      revisionInstructions: dto.revisionInstructions.trim(),
    });
    const updated = (await this.repo.getSubmissionById(submissionId)) ?? returned;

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
    const assignment = await this.assertStudentTargeted(assignmentId, actor.userId, 'read');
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
    await this.assertStudentTargeted(submission.assignmentId, actor.userId);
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

    const submitted = await this.repo.transitionSubmission(submissionId, ['IN_PROGRESS'], {
      submissionStatus: nextStatus,
      submittedAt: now,
      isLate,
    });
    if (!submitted) {
      throw new ConflictException('This submission attempt has already been submitted.');
    }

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
    // Only the newest handed-in attempt can be followed by another. A repeated request names an attempt
    // that has already been followed, so it cannot add a second one.
    const latest = attempts[0];
    if (!latest || latest.id !== previous.id || !previous.submittedAt) {
      throw new ConflictException('A newer attempt already exists, or this one has not been handed in. Reload to see it.');
    }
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
      attemptNumber: latest.attemptNumber + 1,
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
  // Private File Uploads for Assignments & Submissions
  // ---------------------------------------------------------------------------

  /**
   * Step 1 of a student's file upload: checks the student may attach a file to this assignment now, records a pending
   * resource and returns a signed, single-object upload address on private storage. The file itself goes straight to
   * storage and never through this process.
   */
  async initiateAssignmentUpload(dto: InitiateAssignmentUploadDto, actor: AuthenticatedUser) {
    const objects = this.requireObjectStorage();
    await this.assertCanUploadForAssignment(dto.assignmentId, actor);

    if (!(SUBMISSION_RESOURCE_TYPES as readonly string[]).includes(dto.resourceType)) {
      throw new BadRequestException('This kind of file cannot be attached to a submission.');
    }
    if (!SUBMISSION_ALLOWED_MIME.has(dto.mimeType.trim())) {
      throw new BadRequestException('This file type is not accepted. Use PDF, Word, JPG or PNG.');
    }
    // Extension, MIME-for-type and size limits are the platform's one set of upload rules.
    this.storage.validateUploadRequest({
      resourceType: dto.resourceType,
      title: dto.title,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      fileSizeBytes: dto.fileSizeBytes,
      accessLevel: 'ENROLLED',
      ownerUserId: actor.userId,
    });

    const safeName = dto.fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const uploadSessionId = randomUUID();
    const storageKey = `${submissionKeyPrefix(dto.assignmentId, actor.userId)}${uploadSessionId}-${safeName}`;
    const { uploadUrl } = await objects.createSignedUpload(storageKey);

    const resource = await this.contentRepo.createLearningResource({
      resourceType: dto.resourceType,
      title: dto.title.trim(),
      storageKey,
      mimeType: dto.mimeType.trim(),
      fileSizeBytes: dto.fileSizeBytes,
      scanStatus: 'PENDING',
      accessLevel: 'ENROLLED',
      ownerUserId: actor.userId,
      // Not READY until the complete step has seen the file in storage.
      status: 'DRAFT',
    });

    return {
      resource,
      upload: {
        uploadSessionId,
        uploadUrl,
        method: 'PUT' as const,
        requiredHeaders: { 'Content-Type': dto.mimeType.trim() },
        expiresAt: new Date(Date.now() + UPLOAD_WINDOW_MS).toISOString(),
      },
    };
  }

  /**
   * Step 3: the browser says it has sent the file. Nothing is trusted: the object must exist in private storage under
   * this student's own path, with the declared size and an allowed type whose first bytes match. Safe to repeat.
   */
  async completeAssignmentUpload(dto: CompleteAssignmentUploadDto, actor: AuthenticatedUser) {
    const objects = this.requireObjectStorage();
    const resource = await this.contentRepo.getLearningResourceById(dto.resourceId);
    // Someone else's upload looks the same as a missing one.
    if (!resource || resource.status === 'DELETED' || (resource.ownerUserId !== actor.userId && !this.isAdmin(actor))) {
      throw new NotFoundException('Upload not found.');
    }
    const key = resource.storageKey ?? '';
    if (!isSubmissionKey(key) || (!this.isAdmin(actor) && !key.includes(`/${actor.userId}/`))) {
      throw new NotFoundException('Upload not found.');
    }
    // A replayed completion returns the result it already produced.
    if (resource.scanStatus === 'CLEAN' && resource.status === 'READY') return { resource };
    if (resource.scanStatus === 'FAILED') {
      throw new BadRequestException('This file did not pass the checks. Please choose the file again.');
    }

    const assignmentId = key.split('/')[1];
    await this.assertCanUploadForAssignment(assignmentId, actor);

    const expired = Date.now() > resource.createdAt.getTime() + UPLOAD_WINDOW_MS + COMPLETE_GRACE_MS;
    const found = await objects.inspectObject(key);
    if (!found) {
      if (expired) {
        throw new BadRequestException('This upload has expired. Please upload the file again.');
      }
      throw new ConflictException('We have not received the file yet. Please try again.');
    }
    if (expired) {
      await this.rejectUpload(objects, actor.userId, resource.id, key, 'EXPIRED');
      throw new BadRequestException('This upload has expired. Please upload the file again.');
    }

    const declaredMime = (resource.mimeType ?? '').toLowerCase();
    const problem =
      found.sizeBytes !== Number(resource.fileSizeBytes)
        ? 'The uploaded file is not the size that was declared.'
        : found.contentType !== declaredMime
          ? 'The uploaded file is not the type that was declared.'
          : this.signatureProblem(found.head, declaredMime);
    if (problem) {
      await this.rejectUpload(objects, actor.userId, resource.id, key, 'REJECTED');
      throw new BadRequestException(`${problem} Please choose the file again.`);
    }

    const updated = await this.contentRepo.updateLearningResource(resource.id, {
      // "CLEAN" here means verified in storage (exists, size, type, content signature). No malware scanner is connected.
      scanStatus: 'CLEAN',
      status: 'READY',
    });
    await this.contentRepo.appendAuditLog({
      actorUserId: actor.userId,
      actionType: 'COMPLETE_SUBMISSION_UPLOAD',
      entityType: 'RESOURCE',
      entityId: resource.id,
      details: { assignmentId, sizeBytes: found.sizeBytes },
    });
    return { resource: updated };
  }

  private requireObjectStorage(): SupabaseObjectStorage {
    if (!this.objects || !this.objects.isConfigured()) {
      // No local-disk fallback: it would not survive on serverless hosting.
      throw new ServiceUnavailableException('File upload is not available right now. Please try again later.');
    }
    return this.objects;
  }

  private signatureProblem(head: Buffer, mimeType: string): string | null {
    try {
      // Reads only the first bytes, so a short file is checked against what is there.
      this.storage.validateFileSignature(head, mimeType);
      return null;
    } catch {
      return 'The file contents do not match its type.';
    }
  }

  private async rejectUpload(objects: SupabaseObjectStorage, actorUserId: string, resourceId: string, key: string, why: string): Promise<void> {
    await objects.deleteObject(key).catch(() => undefined);
    await this.contentRepo.updateLearningResource(resourceId, { scanStatus: 'FAILED', status: 'DRAFT' });
    await this.contentRepo.appendAuditLog({
      actorUserId,
      actionType: 'REJECT_SUBMISSION_UPLOAD',
      entityType: 'RESOURCE',
      entityId: resourceId,
      details: { why },
    });
  }

  /** The student must be targeted, the window open, the deadline and late rule respected, and an attempt available. */
  private async assertCanUploadForAssignment(assignmentId: string, actor: AuthenticatedUser): Promise<void> {
    const assignment = await this.assertStudentTargeted(assignmentId, actor.userId);
    this.assertAssignmentWindowStarted(assignment);
    if (new Date() > assignment.dueAt && !assignment.allowLateSubmission) {
      throw new BadRequestException('The deadline has passed and late submissions are not accepted.');
    }
    const attempts = await this.repo.listSubmissionsByStudentAndAssignment(actor.userId, assignmentId);
    const hasDraft = attempts.some((a) => a.submissionStatus === 'IN_PROGRESS');
    if (!hasDraft && attempts.length >= assignment.maximumAttempts) {
      throw new BadRequestException('Maximum submission attempts reached.');
    }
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
    // Having written the assignment is not enough: the tutor must still be assigned to its course.
    if (this.isAdmin(actor)) {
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

  /**
   * The assignment is aimed at this student. Doing work on it also needs a current enrolment on its course;
   * reading needs that or an attempt already made, so a student who left keeps their history.
   */
  private async assertStudentTargeted(
    assignmentId: string,
    studentId: string,
    purpose: 'work' | 'read' = 'work',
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
    if (!courseIds.includes(assignment.courseId)) {
      const history =
        purpose === 'read' &&
        (await this.repo.listSubmissionsByStudentAndAssignment(studentId, assignmentId)).some((s) => s.submittedAt !== null);
      if (!history) throw new ForbiddenException('You are no longer enrolled in the course for this assignment.');
    }
    return assignment;
  }

  /**
   * Work can be aimed only at people on the assignment's course: a student enrolled on it, the course itself,
   * or an academic group of that course. A class cannot be tied to a course here, so only an administrator
   * may aim work at one.
   */
  private async assertTargetsInCourse(
    courseId: string,
    targets: Array<{ targetType: string; targetId: string }>,
    actor: AuthenticatedUser,
  ): Promise<void> {
    const groups = await this.repo.getGroupCourseIds(
      targets.filter((t) => t.targetType === 'ACADEMIC_GROUP').map((t) => t.targetId),
    );
    // One query for every student target, not one per student.
    const enrolled = new Set(
      await this.contentRepo.listEnrolledUserIds(
        targets.filter((t) => t.targetType === 'STUDENT').map((t) => t.targetId),
        courseId,
      ),
    );
    for (const target of targets) {
      const inCourse =
        (target.targetType === 'STUDENT' && enrolled.has(target.targetId)) ||
        (target.targetType === 'COURSE_ENROLMENT' && target.targetId === courseId) ||
        (target.targetType === 'ACADEMIC_GROUP' && groups.get(target.targetId) === courseId) ||
        (target.targetType === 'CLASS' && this.isAdmin(actor));
      if (!inCourse) {
        throw new ForbiddenException('Assignments can only be set for students of their course.');
      }
    }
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
      // Until storage confirms that the file arrived and was checked, there is nothing to hand in.
      if (res.scanStatus !== 'CLEAN') {
        throw new BadRequestException(`"${res.title}" has not finished uploading and cannot be attached yet.`);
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
