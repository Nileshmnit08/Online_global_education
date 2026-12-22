import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { InMemoryLearningContentRepository } from '../../learning-content/tests/in-memory-learning-content.repository';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { AssignmentsService } from '../assignments.service';
import { InMemoryAssignmentsRepository } from './in-memory-assignments.repository';

const user = (role: string): AuthenticatedUser => ({
  userId: randomUUID(),
  sessionId: randomUUID(),
  roles: [role],
  email: `${role.toLowerCase()}@edu.test`,
  mobileNumber: null,
});

describe('assignment file security', () => {
  const tutor = user('TUTOR');
  const studentA = user('STUDENT');
  const studentB = user('STUDENT');

  let repo: InMemoryAssignmentsRepository;
  let content: InMemoryLearningContentRepository;
  let service: AssignmentsService;
  let assignmentId: string;

  beforeEach(async () => {
    repo = new InMemoryAssignmentsRepository();
    content = new InMemoryLearningContentRepository();
    service = new AssignmentsService(
      repo,
      content,
      new PrivateObjectStorageAdapter(),
    );
    const courseId = content.seedCourse({ courseName: 'Files', status: 'PUBLISHED' }).id;
    content.seedTutorAssignment(tutor.userId, courseId);
    repo.seedStudentCourses(studentA.userId, [courseId]);
    repo.seedStudentCourses(studentB.userId, [courseId]);
    const assignment = await service.createAssignment(
      {
        courseId,
        title: 'Upload',
        assignmentType: 'DOCUMENT_BASED',
        maximumMarks: 10,
        startAt: new Date(Date.now() - 3600_000).toISOString(),
        dueAt: new Date(Date.now() + 3600_000).toISOString(),
        targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseId }],
      },
      tutor,
    );
    assignmentId = assignment.id;
    await service.publishAssignment(assignmentId, tutor);
  });

  // An upload storage has confirmed and checked (CLEAN), or one only started by the browser (PENDING).
  const upload = (owner: AuthenticatedUser, scanStatus: 'CLEAN' | 'PENDING' = 'CLEAN') =>
    content.createLearningResource({
      resourceType: 'PDF',
      title: 'work.pdf',
      storageKey: `private/${randomUUID()}`,
      mimeType: 'application/pdf',
      scanStatus,
      accessLevel: 'ENROLLED',
      ownerUserId: owner.userId,
      status: 'READY',
    });
  const attach = (resourceId: string) => ({
    writtenAnswer: 'Answer',
    files: [{ resourceId, fileCategory: 'DOCUMENT' as const, displayName: 'work.pdf', sequenceNumber: 1 }],
  });
  const attemptsOf = (who: AuthenticatedUser) =>
    repo.listSubmissionsByStudentAndAssignment(who.userId, assignmentId);

  it('lets a student attach their own file', async () => {
    const mine = await upload(studentA);
    const draft = await service.createOrSaveSubmissionDraft(assignmentId, attach(mine.id), studentA);
    expect(draft.files).toHaveLength(1);
  });

  it('refuses a file whose upload storage has not confirmed, writing nothing', async () => {
    const pending = await upload(studentA, 'PENDING');
    await expect(service.createOrSaveSubmissionDraft(assignmentId, attach(pending.id), studentA)).rejects.toThrow(
      BadRequestException,
    );
    expect(await attemptsOf(studentA)).toHaveLength(0);
  });

  it('refuses another student\u2019s file and an unknown file, writing nothing', async () => {
    const theirs = await upload(studentA);
    for (const id of [theirs.id, randomUUID()]) {
      await expect(
        service.createOrSaveSubmissionDraft(assignmentId, attach(id), studentB),
      ).rejects.toThrow(NotFoundException);
    }
    expect(await attemptsOf(studentB)).toHaveLength(0);
  });

  it('refuses another student\u2019s file when a draft is edited or resubmitted', async () => {
    const theirs = await upload(studentA);
    const draft = await service.createOrSaveSubmissionDraft(
      assignmentId,
      { writtenAnswer: 'First' },
      studentB,
    );
    await expect(service.updateSubmissionDraft(draft.id, attach(theirs.id), studentB)).rejects.toThrow(
      NotFoundException,
    );
    expect((await repo.getSubmissionById(draft.id))!.writtenAnswer).toBe('First');

    await service.submitSubmission(draft.id, studentB);
    await expect(service.resubmitSubmission(draft.id, attach(theirs.id), studentB)).rejects.toThrow(
      NotFoundException,
    );
    expect(await attemptsOf(studentB)).toHaveLength(1);
  });

  it('keeps one course\u2019s tutor out of another course\u2019s submissions', async () => {
    const mine = await upload(studentA);
    const draft = await service.createOrSaveSubmissionDraft(assignmentId, attach(mine.id), studentA);
    await service.submitSubmission(draft.id, studentA);
    const other = user('TUTOR');
    content.seedTutorAssignment(other.userId, content.seedCourse({ courseName: 'Other' }).id);

    expect(await service.listAssignmentSubmissions(assignmentId, tutor)).toHaveLength(1);
    await expect(service.listAssignmentSubmissions(assignmentId, other)).rejects.toThrow(ForbiddenException);
    await expect(service.getTutorSubmissionDetail(assignmentId, draft.id, other)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.evaluateSubmission(draft.id, { marksObtained: 1 }, other)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.returnSubmissionForRevision(draft.id, { revisionInstructions: 'again' }, other),
    ).rejects.toThrow(ForbiddenException);
  });

  it('does not let a tutor hand out a file that is not theirs', async () => {
    const theirs = await upload(studentA);
    const courseId = content.seedCourse({ courseName: 'Borrow' }).id;
    content.seedTutorAssignment(tutor.userId, courseId);
    await expect(
      service.createAssignment(
        {
          courseId,
          title: 'Borrowed',
          assignmentType: 'DOCUMENT_BASED',
          maximumMarks: 10,
          startAt: new Date().toISOString(),
          dueAt: new Date(Date.now() + 3600_000).toISOString(),
          resources: [{ resourceId: theirs.id, sequenceNumber: 1 }],
        },
        tutor,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('never marks a file as uploaded on the browser\u2019s word', async () => {
    // Storage is reachable but holds no file for this upload.
    const withStorage = new AssignmentsService(repo, content, new PrivateObjectStorageAdapter(), {
      isConfigured: () => true,
      inspectObject: async () => null,
    } as never);
    const mine = await content.createLearningResource({
      resourceType: 'PDF',
      title: 'work.pdf',
      storageKey: `submissions/${assignmentId}/${studentA.userId}/${randomUUID()}-work.pdf`,
      mimeType: 'application/pdf',
      fileSizeBytes: 1234,
      scanStatus: 'PENDING',
      accessLevel: 'ENROLLED',
      ownerUserId: studentA.userId,
      status: 'DRAFT',
    });
    await expect(withStorage.completeAssignmentUpload({ resourceId: mine.id }, studentA)).rejects.toThrow(
      ConflictException,
    );
    // Someone else's upload looks the same as a missing one.
    await expect(withStorage.completeAssignmentUpload({ resourceId: mine.id }, studentB)).rejects.toThrow(
      NotFoundException,
    );
    expect((await content.getLearningResourceById(mine.id))!.scanStatus).toBe('PENDING');
  });
});
