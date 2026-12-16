import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from '../../learning-content/tests/in-memory-learning-content.repository';
import { AssignmentsService } from '../assignments.service';
import { InMemoryAssignmentsRepository } from './in-memory-assignments.repository';

/** EDU-PERF-004: one request lists every attempt on a tutor's own published assignments. */
describe('AssignmentsService.listTutorSubmissions', () => {
  const user = (roles: string[]): AuthenticatedUser => ({ userId: randomUUID(), sessionId: randomUUID(), roles, email: `${randomUUID()}@edu.test`, mobileNumber: null });
  const tutor = user(['TUTOR']);
  const otherTutor = user(['TUTOR']);
  const admin = user(['PLATFORM_ADMIN']);
  const courseId = randomUUID();
  const otherCourseId = randomUUID();
  const learners = [user(['STUDENT']), user(['STUDENT']), user(['STUDENT'])];

  let repo: InMemoryAssignmentsRepository;
  let contentRepo: InMemoryLearningContentRepository;
  let service: AssignmentsService;

  const assign = async (actor: AuthenticatedUser, forCourse: string, title: string, publish: boolean) => {
    const a = await service.createAssignment(
      {
        courseId: forCourse, title, assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 10,
        startAt: new Date(Date.now() - 3600_000).toISOString(), dueAt: new Date(Date.now() + 3600_000).toISOString(),
        targets: learners.map((l) => ({ targetType: 'STUDENT' as const, targetId: l.userId })),
      },
      actor,
    );
    if (publish) await service.publishAssignment(a.id, actor);
    return a;
  };
  const handIn = async (assignmentId: string, learner: AuthenticatedUser) => {
    const d = await service.createOrSaveSubmissionDraft(assignmentId, { writtenAnswer: 'answer' }, learner);
    return service.submitSubmission(d.id, learner);
  };

  beforeEach(() => {
    repo = new InMemoryAssignmentsRepository();
    contentRepo = new InMemoryLearningContentRepository();
    service = new AssignmentsService(repo, contentRepo, new PrivateObjectStorageAdapter());
    contentRepo.seedCourse({ id: courseId, courseName: 'Physics', status: 'PUBLISHED' });
    contentRepo.seedCourse({ id: otherCourseId, courseName: 'Chemistry', status: 'PUBLISHED' });
    contentRepo.seedTutorAssignment(tutor.userId, courseId);
    contentRepo.seedTutorAssignment(tutor.userId, otherCourseId);
    contentRepo.seedTutorAssignment(otherTutor.userId, otherCourseId);
    for (const l of learners) {
      for (const c of [courseId, otherCourseId]) contentRepo.seedEnrolment(l.userId, c);
      repo.seedStudentCourses(l.userId, [courseId, otherCourseId]);
    }
  });

  it('returns the attempts of every published assignment of the tutor, in one repository call', async () => {
    const a1 = await assign(tutor, courseId, 'A1', true);
    const a2 = await assign(tutor, otherCourseId, 'A2', true);
    const s1 = await handIn(a1.id, learners[0]);
    const s2 = await handIn(a2.id, learners[1]);
    const s3 = await handIn(a2.id, learners[2]);
    const many = jest.spyOn(repo, 'listSubmissionsByAssignments');
    const one = jest.spyOn(repo, 'listSubmissionsByAssignment');

    const rows = await service.listTutorSubmissions(tutor);

    expect(rows.map((r) => r.id).sort()).toEqual([s1.id, s2.id, s3.id].sort());
    expect(rows.every((r) => [a1.id, a2.id].includes(r.assignmentId))).toBe(true);
    expect(many).toHaveBeenCalledTimes(1);
    expect(one).not.toHaveBeenCalled();
  });

  it('is exactly what asking assignment by assignment returned', async () => {
    const a1 = await assign(tutor, courseId, 'A1', true);
    const a2 = await assign(tutor, otherCourseId, 'A2', true);
    await handIn(a1.id, learners[0]);
    await handIn(a2.id, learners[1]);
    const perAssignment = [...(await service.listAssignmentSubmissions(a1.id, tutor)), ...(await service.listAssignmentSubmissions(a2.id, tutor))];
    const all = await service.listTutorSubmissions(tutor);
    expect(all.map((r) => r.id).sort()).toEqual(perAssignment.map((r) => r.id).sort());
  });

  it('leaves out drafts and cancelled assignments', async () => {
    const live = await assign(tutor, courseId, 'live', true);
    const draft = await assign(tutor, courseId, 'draft', false);
    const cancelled = await assign(tutor, courseId, 'cancelled', true);
    const kept = await handIn(live.id, learners[0]);
    await handIn(cancelled.id, learners[1]);
    await service.cancelAssignment(cancelled.id, tutor);
    const rows = await service.listTutorSubmissions(tutor);
    expect(rows.map((r) => r.id)).toEqual([kept.id]);
    expect(rows.some((r) => r.assignmentId === draft.id)).toBe(false);
  });

  it('never shows one tutor the attempts on another tutor’s assignments', async () => {
    const mine = await assign(tutor, courseId, 'mine', true);
    const theirs = await assign(otherTutor, otherCourseId, 'theirs', true);
    await handIn(mine.id, learners[0]);
    await handIn(theirs.id, learners[1]);
    expect((await service.listTutorSubmissions(otherTutor)).map((r) => r.assignmentId)).toEqual([theirs.id]);
    expect((await service.listTutorSubmissions(tutor)).map((r) => r.assignmentId)).toEqual([mine.id]);
  });

  it('shows a tutor nothing from a course they no longer teach', async () => {
    const a = await assign(tutor, courseId, 'was mine', true);
    await handIn(a.id, learners[0]);
    contentRepo.tutorAssignments.get(tutor.userId)!.delete(courseId);
    expect(await service.listTutorSubmissions(tutor)).toEqual([]);
  });

  it('asks the database nothing for a tutor with no published assignments', async () => {
    const many = jest.spyOn(repo, 'listSubmissionsByAssignments');
    expect(await service.listTutorSubmissions(tutor)).toEqual([]);
    expect(many).toHaveBeenCalledWith([]);
  });

  it('gives an administrator only the assignments they wrote themselves', async () => {
    const a = await assign(tutor, courseId, 'tutor owned', true);
    await handIn(a.id, learners[0]);
    expect(await service.listTutorSubmissions(admin)).toEqual([]);
  });
});
