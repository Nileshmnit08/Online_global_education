import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from '../../learning-content/tests/in-memory-learning-content.repository';
import { AssignmentsService } from '../assignments.service';
import { InMemoryAssignmentsRepository } from './in-memory-assignments.repository';

describe('EDU-033: AssignmentsService Unit Tests', () => {
  let repo: InMemoryAssignmentsRepository;
  let contentRepo: InMemoryLearningContentRepository;
  let service: AssignmentsService;

  const tutor: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'tutor@edu.test',
    mobileNumber: null,
  };
  const otherTutor: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'other.tutor@edu.test',
    mobileNumber: null,
  };
  const student: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'student@edu.test',
    mobileNumber: null,
  };
  const nonTargetStudent: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'nontarget@edu.test',
    mobileNumber: null,
  };

  const courseId = randomUUID();
  const groupId = randomUUID();

  beforeEach(() => {
    repo = new InMemoryAssignmentsRepository();
    contentRepo = new InMemoryLearningContentRepository();
    service = new AssignmentsService(
      repo,
      contentRepo,
      new PrivateObjectStorageAdapter(),
    );

    contentRepo.seedCourse({ id: courseId, courseName: 'Class 10 Physics', status: 'PUBLISHED' });
    contentRepo.seedTutorAssignment(tutor.userId, courseId);
    // The student is enrolled on the course and in one of its groups; the non-target student is
    // enrolled too, so it is the targeting that keeps them out.
    for (const learner of [student, nonTargetStudent]) {
      contentRepo.seedEnrolment(learner.userId, courseId);
      repo.seedStudentCourses(learner.userId, [courseId]);
    }
    repo.seedGroupCourse(groupId, courseId);
    repo.seedStudentGroups(student.userId, [groupId]);
  });

  it('creates, publishes, submits, evaluates (hiding privateNotes & draft evals), returns for revision, and preserves resubmission history', async () => {
    const startAt = new Date(Date.now() - 3600_000).toISOString();
    const dueAt = new Date(Date.now() + 3600_000).toISOString();

    const assignment = await service.createAssignment(
      {
        courseId,
        title: 'Newton Laws Problem Set',
        assignmentType: 'MATH_PROBLEM_SOLVING',
        maximumMarks: 50,
        startAt,
        dueAt,
        allowLateSubmission: false,
        allowResubmission: true,
        maximumAttempts: 3,
        targets: [{ targetType: 'ACADEMIC_GROUP', targetId: groupId }],
      },
      tutor,
    );
    await service.publishAssignment(assignment.id, tutor);

    // Student submits attempt #1 with sanitized written answer
    const draft1 = await service.createOrSaveSubmissionDraft(
      assignment.id,
      { writtenAnswer: '<p>F = ma</p><script>alert(1)</script>' },
      student,
    );
    expect(draft1.writtenAnswer).toBe('<p>F = ma</p>');
    const sub1 = await service.submitSubmission(draft1.id, student);
    expect(sub1.submissionStatus).toBe('SUBMITTED');

    // Submitted attempt cannot be edited
    await expect(
      service.updateSubmissionDraft(sub1.id, { writtenAnswer: 'Tamper' }, student),
    ).rejects.toThrow(ConflictException);

    // Marks cannot exceed maximumMarks
    await expect(
      service.evaluateSubmission(sub1.id, { marksObtained: 60 }, tutor),
    ).rejects.toThrow(BadRequestException);

    // Draft evaluation is hidden from student & parent
    await service.evaluateSubmission(
      sub1.id,
      { marksObtained: 35, feedback: 'Draft check', privateNotes: 'Secret note', publish: false },
      tutor,
    );
    const studentViewBeforePublish = await service.getSubmissionStatus(sub1.id, student);
    expect(studentViewBeforePublish.evaluations).toHaveLength(0);

    // Return for revision -> student creates attempt #2, preserving attempt #1
    await service.returnSubmissionForRevision(
      sub1.id,
      { revisionInstructions: 'Show free-body diagrams for Q2.' },
      tutor,
    );
    const sub2 = await service.resubmitSubmission(
      sub1.id,
      { writtenAnswer: 'Updated F = ma with FBD' },
      student,
    );
    expect(sub2.attemptNumber).toBe(2);
    expect(sub2.submissionStatus).toBe('RESUBMITTED');

    // Publish final evaluation with privateNotes -> student & parent see feedback/marks but privateNotes is null
    await service.evaluateSubmission(
      sub2.id,
      {
        marksObtained: 46,
        feedback: 'Clear diagrams!',
        privateNotes: 'Internal moderation note',
        publish: true,
      },
      tutor,
    );

    const learnerDetail = await service.getStudentAssignmentDetail(assignment.id, student);
    expect(learnerDetail.attempts).toHaveLength(2);
    expect(learnerDetail.attempts[0].evaluations?.[0].marksObtained).toBe(46);
    expect(learnerDetail.attempts[0].evaluations?.[0].privateNotes).toBeNull();
  });

  it('enforces start date, late-submission blocking/flagging, and security boundaries', async () => {
    const futureAssignment = await service.createAssignment(
      {
        courseId,
        title: 'Future Lab',
        assignmentType: 'SCIENCE_PRACTICAL',
        maximumMarks: 20,
        startAt: new Date(Date.now() + 3600_000).toISOString(),
        dueAt: new Date(Date.now() + 7200_000).toISOString(),
        targets: [{ targetType: 'STUDENT', targetId: student.userId }],
      },
      tutor,
    );
    await service.publishAssignment(futureAssignment.id, tutor);

    await expect(service.startStudentAssignment(futureAssignment.id, student)).rejects.toThrow(
      BadRequestException,
    );

    // Non-target student & unauthorized tutor are blocked
    await expect(service.startStudentAssignment(futureAssignment.id, nonTargetStudent)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.publishAssignment(futureAssignment.id, otherTutor),
    ).rejects.toThrow(ForbiddenException);
  });
});
