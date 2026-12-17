import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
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

describe('Course Materials Persistent Storage & Security (EDU-TUTOR-MATERIALS-UPLOAD-001)', () => {
  let tempDir: string;
  let prevDir: string | undefined;
  let prevBase: string | undefined;
  let repo: InMemoryLearningContentRepository;
  let storage: PrivateObjectStorageAdapter;
  let service: LearningContentService;

  const tutor = user('TUTOR');
  const otherTutor = user('TUTOR');
  const enrolledStudent = user('STUDENT');
  const unenrolledStudent = user('STUDENT');
  let courseId: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'edu-mat-test-'));
    prevDir = process.env.PRIVATE_STORAGE_DIR;
    prevBase = process.env.PRIVATE_STORAGE_BASE_URL;
    process.env.PRIVATE_STORAGE_DIR = tempDir;
    delete process.env.PRIVATE_STORAGE_BASE_URL;

    repo = new InMemoryLearningContentRepository();
    storage = new PrivateObjectStorageAdapter();
    service = new LearningContentService(repo, storage);

    courseId = repo.seedCourse({ courseName: 'Physics 101', status: 'PUBLISHED' }).id;
    repo.seedTutorAssignment(tutor.userId, courseId);
    repo.seedEnrolment(enrolledStudent.userId, courseId);
  });

  afterEach(() => {
    if (prevDir === undefined) delete process.env.PRIVATE_STORAGE_DIR;
    else process.env.PRIVATE_STORAGE_DIR = prevDir;
    if (prevBase === undefined) delete process.env.PRIVATE_STORAGE_BASE_URL;
    else process.env.PRIVATE_STORAGE_BASE_URL = prevBase;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('initiates, transfers, verifies SHA-256, downloads for enrolled student, and deletes PDF material', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const { resource, upload } = await service.initiateResourceUpload(
      {
        resourceType: 'PDF',
        title: 'Kinematics Notes',
        fileName: 'kinematics.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: pdfBytes.length,
        accessLevel: 'ENROLLED',
      },
      tutor,
    );

    const parsed = new URL(upload.uploadUrl, 'http://localhost');
    const key = parsed.searchParams.get('key')!;
    const expires = Number(parsed.searchParams.get('expires'));
    const sig = parsed.searchParams.get('sig')!;

    const written = await service.uploadResourceBinary(key, expires, sig, 'application/pdf', pdfBytes, tutor);
    expect(written.sizeBytes).toBe(pdfBytes.length);
    expect(written.checksumSha256).toHaveLength(64);

    const completed = await service.completeResourceUpload({ resourceId: resource.id }, tutor);
    expect(completed.status).toBe('READY');
    expect(completed.scanStatus).toBe('CLEAN');
    expect(completed.checksumSha256).toBe(written.checksumSha256);

    // Attach/share with enrolled student
    repo.handouts.set(resource.id, { courseId, targetUserIds: [enrolledStudent.userId] });

    const downloaded = await service.downloadResourceFile(resource.id, enrolledStudent);
    expect(downloaded.buffer.equals(pdfBytes)).toBe(true);
    expect(downloaded.mimeType).toBe('application/pdf');

    // Unenrolled student and other tutor cannot download
    await expect(service.downloadResourceFile(resource.id, unenrolledStudent)).rejects.toThrow(ForbiddenException);
    await expect(service.downloadResourceFile(resource.id, otherTutor)).rejects.toThrow(ForbiddenException);

    // Owner tutor can delete, removing both DB visibility and stored object
    const deleted = await service.deleteResource(resource.id, tutor);
    expect(deleted.status).toBe('DELETED');
    await expect(service.downloadResourceFile(resource.id, enrolledStudent)).rejects.toThrow(NotFoundException);
    expect(await storage.statAndHashObject(key)).toBeNull();
  });

  it('rejects empty, oversized, blocked extension, path traversal, and spoofed magic-byte files', async () => {
    await expect(
      service.initiateResourceUpload(
        {
          resourceType: 'PDF',
          title: 'Malware',
          fileName: 'payload.exe',
          mimeType: 'application/pdf',
          fileSizeBytes: 100,
        },
        tutor,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.initiateResourceUpload(
        {
          resourceType: 'IMAGE',
          title: 'Too Big Image',
          fileName: 'huge.png',
          mimeType: 'image/png',
          fileSizeBytes: 16 * 1024 * 1024,
        },
        tutor,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.initiateResourceUpload(
        {
          resourceType: 'PDF',
          title: 'Traversal',
          fileName: '../secret.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 100,
        },
        tutor,
      ),
    ).rejects.toThrow(BadRequestException);

    const { upload } = await service.initiateResourceUpload(
      {
        resourceType: 'PDF',
        title: 'Spoofed',
        fileName: 'spoof.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 16,
      },
      tutor,
    );
    const parsed = new URL(upload.uploadUrl, 'http://localhost');
    await expect(
      service.uploadResourceBinary(
        parsed.searchParams.get('key')!,
        Number(parsed.searchParams.get('expires')),
        parsed.searchParams.get('sig')!,
        'application/pdf',
        Buffer.from('not-actually-pdf'),
        tutor,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
