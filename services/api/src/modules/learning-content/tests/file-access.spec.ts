import { randomUUID } from 'crypto';
import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { LearningContentService } from '../learning-content.service';
import { PrivateObjectStorageAdapter } from '../storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from './in-memory-learning-content.repository';

const user = (role: string): AuthenticatedUser => ({
  userId: randomUUID(),
  sessionId: randomUUID(),
  roles: [role],
  email: `${role.toLowerCase()}@edu.test`,
  mobileNumber: null,
});

describe('file download access', () => {
  const studentA = user('STUDENT');
  const studentB = user('STUDENT');
  const tutor = user('TUTOR');
  const otherTutor = user('TUTOR');
  const admin = user('PLATFORM_ADMIN');

  let repo: InMemoryLearningContentRepository;
  let service: LearningContentService;
  let courseId: string;

  beforeEach(() => {
    repo = new InMemoryLearningContentRepository();
    service = new LearningContentService(repo, new PrivateObjectStorageAdapter());
    courseId = repo.seedCourse({ courseName: 'Files', status: 'PUBLISHED' }).id;
    repo.seedTutorAssignment(tutor.userId, courseId);
    repo.seedEnrolment(studentA.userId, courseId);
    repo.seedEnrolment(studentB.userId, courseId);
  });

  const file = (owner: AuthenticatedUser) =>
    repo.createLearningResource({
      resourceType: 'PDF',
      title: 'file.pdf',
      storageKey: `private/${randomUUID()}`,
      mimeType: 'application/pdf',
      scanStatus: 'CLEAN',
      accessLevel: 'ENROLLED',
      ownerUserId: owner.userId,
      status: 'READY',
    });

  const reads = async (id: string, actor: AuthenticatedUser) => {
    try {
      return Boolean((await service.getResource(id, actor)).signedDownload);
    } catch (e) {
      if (e instanceof ForbiddenException) return false;
      throw e;
    }
  };

  it('lets the owner and an administrator read a file nothing else shares', async () => {
    const { id } = await file(studentA);
    expect(await reads(id, studentA)).toBe(true);
    expect(await reads(id, admin)).toBe(true);
    expect(await reads(id, studentB)).toBe(false);
    expect(await reads(id, tutor)).toBe(false);
  });

  it('refuses an unattached staff file to students and unrelated tutors', async () => {
    const { id } = await file(tutor);
    expect(await reads(id, studentA)).toBe(false);
    expect(await reads(id, otherTutor)).toBe(false);
  });

  it('shows handed-in work to the course tutor only, even if it is also linked elsewhere', async () => {
    const { id } = await file(studentA);
    repo.submittedFiles.set(id, { studentId: studentA.userId, courseId });
    repo.handouts.set(id, { courseId, targetUserIds: [studentB.userId] });
    expect(await reads(id, tutor)).toBe(true);
    expect(await reads(id, studentB)).toBe(false);
    expect(await reads(id, otherTutor)).toBe(false);
  });

  it('gives a handout to targeted students only', async () => {
    const { id } = await file(tutor);
    repo.handouts.set(id, { courseId, targetUserIds: [studentA.userId] });
    expect(await reads(id, studentA)).toBe(true);
    expect(await reads(id, studentB)).toBe(false);
  });

  it('gives a lesson file to enrolled students only once the lesson is published', async () => {
    const { id } = await file(tutor);
    const version = await service.createDraftVersion(courseId, { changeSummary: 'v1' }, tutor);
    const mod = await service.createModule(courseId, { title: 'Module' }, tutor);
    const lesson = await service.createLesson(mod.id, { title: 'Lesson', lessonType: 'TEXT' }, tutor);
    await service.attachResourceToLesson(lesson.id, { resourceId: id }, tutor);
    expect(await reads(id, studentA)).toBe(false);

    repo.versions.get(version.id)!.status = 'PUBLISHED';
    expect(await reads(id, studentA)).toBe(true);
    const outsider = user('STUDENT');
    expect(await reads(id, outsider)).toBe(false);
  });
});
