import { createHmac, randomUUID } from 'crypto';
import { NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { LearningContentService } from '../learning-content.service';
import { PrivateObjectStorageAdapter } from '../storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from './in-memory-learning-content.repository';

const tutor = (): AuthenticatedUser => ({
  userId: randomUUID(),
  sessionId: randomUUID(),
  roles: ['TUTOR'],
  email: 't@edu.test',
  mobileNumber: null,
});

describe('a tutor cannot share what is not theirs', () => {
  it('refuses to attach another person\u2019s file to a lesson', async () => {
    const repo = new InMemoryLearningContentRepository();
    const service = new LearningContentService(repo, new PrivateObjectStorageAdapter());
    const me = tutor();
    const courseId = repo.seedCourse({ courseName: 'Mine', status: 'DRAFT' }).id;
    repo.seedTutorAssignment(me.userId, courseId);
    await service.createDraftVersion(courseId, { changeSummary: 'v1' }, me);
    const mod = await service.createModule(courseId, { title: 'M' }, me);
    const lesson = await service.createLesson(mod.id, { title: 'L', lessonType: 'TEXT' }, me);
    const theirs = await repo.createLearningResource({
      resourceType: 'PDF',
      title: 'theirs.pdf',
      storageKey: 'private/theirs',
      mimeType: 'application/pdf',
      scanStatus: 'CLEAN',
      accessLevel: 'ENROLLED',
      ownerUserId: tutor().userId,
      status: 'READY',
    });
    await expect(service.attachResourceToLesson(lesson.id, { resourceId: theirs.id }, me)).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('link signing secret', () => {
  it('never falls back to a value written in the code', () => {
    const before = process.env.STORAGE_SIGNING_SECRET;
    delete process.env.STORAGE_SIGNING_SECRET;
    try {
      const link = new PrivateObjectStorageAdapter().createSignedDownloadUrl('id', 'key', null, 'CLEAN');
      // Without PRIVATE_STORAGE_BASE_URL the link is relative to the API, so give it a base to parse against.
      const url = new URL(link.downloadUrl, 'http://localhost');
      const published = createHmac('sha256', 'edu-dev-private-storage-signing-secret')
        .update(`GET:key:${url.searchParams.get('expires')}`)
        .digest('hex');
      expect(url.searchParams.get('sig')).not.toBe(published);
    } finally {
      if (before !== undefined) process.env.STORAGE_SIGNING_SECRET = before;
    }
  });
});
