import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { LearningContentService } from '../learning-content.service';
import { PrivateObjectStorageAdapter } from '../storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from './in-memory-learning-content.repository';

describe('EDU-031: LearningContentService Unit Tests', () => {
  let repo: InMemoryLearningContentRepository;
  let storage: PrivateObjectStorageAdapter;
  let service: LearningContentService;

  const adminUser: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['ACADEMIC_MANAGER'],
    email: 'academic.manager@edu.test',
    mobileNumber: null,
  };
  const assignedTutor: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'tutor.assigned@edu.test',
    mobileNumber: null,
  };
  const otherTutor: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'tutor.other@edu.test',
    mobileNumber: null,
  };
  const enrolledStudent: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'student.enrolled@edu.test',
    mobileNumber: null,
  };
  const unenrolledStudent: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'student.unenrolled@edu.test',
    mobileNumber: null,
  };

  let courseId: string;

  beforeEach(() => {
    repo = new InMemoryLearningContentRepository();
    storage = new PrivateObjectStorageAdapter();
    service = new LearningContentService(repo, storage);

    const course = repo.seedCourse({
      courseName: 'Ruminant Nutrition & Dairy Management',
      pathwayName: 'Veterinary & Dairy Education',
      difficultyLevel: 'INTERMEDIATE',
      languageCode: 'en',
      status: 'PUBLISHED',
    });
    courseId = course.id;
    repo.seedTutorAssignment(assignedTutor.userId, courseId);
    repo.seedEnrolment(enrolledStudent.userId, courseId);
  });

  it('lets only a tutor of the course send its modules and lessons for review', async () => {
    const draft = await service.createDraftVersion(courseId, {}, assignedTutor);
    const mod = await service.createModule(
      courseId,
      { courseVersionId: draft.id, title: 'M', estimatedDurationMinutes: 1 },
      assignedTutor,
    );
    const outsider: AuthenticatedUser = { ...assignedTutor, userId: randomUUID() };

    await expect(service.submitForReview(mod.id, { contentType: 'MODULE' }, outsider)).rejects.toThrow(ForbiddenException);
    await expect(service.submitForReview(randomUUID(), { contentType: 'LESSON' }, outsider)).rejects.toThrow(NotFoundException);
    // A version id passed off as a module must not file a review that shadows the real one.
    await expect(service.submitForReview(draft.id, { contentType: 'MODULE' }, outsider)).rejects.toThrow(NotFoundException);
    await expect(service.submitForReview(mod.id, { contentType: 'MODULE' }, assignedTutor)).resolves.toMatchObject({ decision: 'PENDING' });
  });

  it('creates draft version, modules, lessons with sanitized content blocks, publishes, and enforces immutability', async () => {
    const draft = await service.createDraftVersion(
      courseId,
      { changeSummary: 'Initial syllabus' },
      assignedTutor,
    );
    expect(draft.status).toBe('DRAFT');

    const mod = await service.createModule(
      courseId,
      { courseVersionId: draft.id, title: 'Module 1: Rumen Physiology', estimatedDurationMinutes: 60 },
      assignedTutor,
    );

    const previewLesson = await service.createLesson(
      mod.id,
      {
        title: 'Lesson 1: Four Chambers Overview',
        lessonType: 'MIXED',
        isPreview: true,
        durationMinutes: 20,
        contentBlocks: [
          {
            blockType: 'RICH_TEXT',
            title: 'Intro',
            sequenceNumber: 1,
            contentPayload: { html: '<p>Rumen overview</p><script>alert(1)</script>' },
          },
        ],
      },
      assignedTutor,
    );
    expect(previewLesson.contentBlocks[0].contentPayload.html).toBe('<p>Rumen overview</p>');

    const lockedLesson = await service.createLesson(
      mod.id,
      {
        title: 'Lesson 2: Ration Balancing Calculations',
        lessonType: 'DOCUMENT',
        isPreview: false,
        durationMinutes: 35,
        contentBlocks: [
          {
            blockType: 'TEXT',
            sequenceNumber: 1,
            contentPayload: { text: 'Detailed ration formulas' },
          },
        ],
      },
      assignedTutor,
    );

    await service.submitForReview(draft.id, { contentType: 'VERSION' }, assignedTutor);
    await service.approveContent(draft.id, { reviewNotes: 'Approved by academic board' }, adminUser);
    const published = await service.publishCourseVersion(courseId, draft.id, {}, adminUser);
    expect(published.status).toBe('PUBLISHED');

    // Published version must be immutable
    await expect(
      service.updateModule(mod.id, { title: 'Tampered Title' }, assignedTutor),
    ).rejects.toThrow(ConflictException);

    // Clone published version into a new editable draft v2
    const v2 = await service.createDraftVersion(
      courseId,
      { changeSummary: 'v2 updates', cloneFromVersionId: draft.id },
      assignedTutor,
    );
    expect(v2.versionNumber).toBe(2);
    expect(v2.status).toBe('DRAFT');
    const v2Modules = await repo.listModulesByVersion(v2.id);
    expect(v2Modules).toHaveLength(1);

    // Unenrolled student can view preview lesson but is blocked from locked lesson
    const previewData = await service.getLesson(previewLesson.id, unenrolledStudent);
    expect(previewData.contentBlocks).toHaveLength(1);

    await expect(service.getLesson(lockedLesson.id, unenrolledStudent)).rejects.toThrow(
      ForbiddenException,
    );

    // Enrolled student can view locked lesson
    const enrolledData = await service.getLesson(lockedLesson.id, enrolledStudent);
    expect(enrolledData.contentBlocks).toHaveLength(1);
  });

  it('prevents unassigned tutors from editing course content', async () => {
    await expect(
      service.createDraftVersion(courseId, { changeSummary: 'Unauthorized edit' }, otherTutor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('validates MIME/extensions on upload, blocks infected files from download/publication, and issues signed URLs for CLEAN files', async () => {
    await expect(
      service.initiateResourceUpload(
        {
          resourceType: 'PDF',
          title: 'Malicious Script',
          fileName: 'payload.exe',
          mimeType: 'application/pdf',
          fileSizeBytes: 1024,
        },
        assignedTutor,
      ),
    ).rejects.toThrow(BadRequestException);

    const { resource, upload } = await service.initiateResourceUpload(
      {
        resourceType: 'PDF',
        title: 'Dairy Nutrition Handbook',
        fileName: 'dairy-handbook.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 204800,
        accessLevel: 'ENROLLED',
      },
      assignedTutor,
    );
    expect(upload.storageKey).toContain('private/learning-resources/');
    expect(resource.scanStatus).toBe('PENDING');

    // Cannot download PENDING resource
    await expect(service.getResource(resource.id, enrolledStudent)).rejects.toThrow(
      ForbiddenException,
    );

    // Complete upload with INFECTED scan blocks attachment & download
    await service.completeResourceUpload(
      { resourceId: resource.id, scanStatus: 'INFECTED' },
      assignedTutor,
    );
    await expect(service.getResource(resource.id, enrolledStudent)).rejects.toThrow(
      ForbiddenException,
    );

    // Mark CLEAN by admin -> signed expiring download URL is returned
    await service.updateResource(resource.id, { scanStatus: 'CLEAN' }, adminUser);
    repo.handouts.set(resource.id, { courseId, targetUserIds: [enrolledStudent.userId] });
    const fetched = await service.getResource(resource.id, enrolledStudent);
    expect(fetched.signedDownload?.downloadUrl).toContain('sig=');
  });
});
