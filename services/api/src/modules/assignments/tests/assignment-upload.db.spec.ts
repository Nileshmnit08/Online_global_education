/**
 * EDU-ASSIGNMENT-UPLOAD-URL-FIX-001: the whole student attachment lifecycle over real HTTP, against a real PostgreSQL
 * schema and a LOCAL STAND-IN for Supabase Storage (fake-supabase-storage.ts). The file itself is PUT to the stand-in
 * with a real HTTP request, exactly as the browser does, and is read back by the tutor through the signed address.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { FAKE_SERVICE_KEY, FakeSupabaseStorage } from '../../learning-content/tests/fake-supabase-storage';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

interface User {
  id: string;
  token: string;
  email: string;
}

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('1 0 obj<<>>endobj\n'.repeat(20)), Buffer.from('%%EOF')]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

(url ? describe : describe.skip)('student assignment attachments (real database, stand-in storage)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const storage = new FakeSupabaseStorage();
  jest.setTimeout(120_000);
  const run = `up${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const HOUR = 3_600_000;

  let admin: User;
  let tutor: User;
  let otherTutor: User;
  let student: User;
  let other: User; // enrolled on the course but not targeted by the assignment
  let outsider: User; // on a different course
  let course: string;
  let otherCourse: string;
  let assignmentId: string;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`),
    post: (path: string, body: object = {}) => http().post(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    put: (path: string, body: object) => http().put(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
  });
  const ok = async (req: PromiseLike<request.Response>) => {
    const res = await req;
    if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  const register = async (name: string, role: string): Promise<User> => {
    const email = `${run}-${name}@example.test`;
    const data = await ok(http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }));
    return { id: data.user.id, token: data.accessToken, email };
  };
  const relogin = async (u: User) => {
    u.token = (await ok(http().post('/api/v1/identity/login').send({ identifier: u.email, password: PASSWORD }))).accessToken;
  };

  const published = async (title: string, students: User[], extra: object = {}) => {
    const made = await ok(
      as(tutor).post('/assignments', {
        courseId: course, title, assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 100,
        startAt: new Date(Date.now() - HOUR).toISOString(), dueAt: new Date(Date.now() + 24 * HOUR).toISOString(),
        targets: students.map((s) => ({ targetType: 'STUDENT', targetId: s.id })), ...extra,
      }),
    );
    await ok(as(tutor).post(`/assignments/${made.id}/publish`));
    return made.id as string;
  };

  const initiate = (u: User, body: Partial<Record<string, unknown>> = {}) =>
    as(u).post('/assignment-uploads/initiate', {
      assignmentId, title: 'essay.pdf', fileName: 'essay.pdf', mimeType: 'application/pdf', fileSizeBytes: PDF.length, resourceType: 'PDF', ...body,
    });
  /** The browser's step: a real HTTP PUT to the address and headers the API returned. */
  const putToStorage = (upload: { uploadUrl: string; requiredHeaders: Record<string, string> }, body: Buffer) =>
    fetch(upload.uploadUrl, { method: 'PUT', headers: upload.requiredHeaders, body: new Uint8Array(body) });
  const complete = (u: User, resourceId: string) => as(u).post('/assignment-uploads/complete', { resourceId });

  const uploaded = async (u: User, body: Buffer = PDF, extra: Partial<Record<string, unknown>> = {}) => {
    const started = await ok(initiate(u, { fileSizeBytes: body.length, ...extra }));
    const res = await putToStorage(started.upload, body);
    expect(res.status).toBe(200);
    return started as { resource: { id: string; storageKey: string }; upload: { uploadUrl: string; requiredHeaders: Record<string, string>; method: string; expiresAt: string } };
  };

  const savedEnv = { ...process.env };
  beforeAll(async () => {
    await storage.start();
    storage.buckets.set('student-assignment-submissions', { public: false });
    process.env.SUPABASE_STORAGE_URL = storage.url;
    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_SERVICE_KEY;
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';

    const { AppModule } = await import('../../../app.module');
    const { PrismaService } = await import('../../../database/prisma.service');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    admin = await register('admin', 'STUDENT');
    await prisma.userRole.deleteMany({ where: { userId: admin.id } });
    const superAdmin = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({ data: { userId: admin.id, roleId: superAdmin.id } });
    await relogin(admin);

    tutor = await register('tutor', 'TUTOR');
    otherTutor = await register('othertutor', 'TUTOR');
    for (const t of [tutor, otherTutor]) {
      await ok(as(t).post('/tutors/me/onboarding'));
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      await prisma.tutorProfile.update({ where: { id: profile.id }, data: { verificationStatus: 'SUBMITTED', submittedAt: new Date() } });
      await ok(as(admin).post(`/admin/tutors/${profile.id}/approve`, { reviewNotes: 'db test' }));
      await relogin(t);
    }

    const pathway = await prisma.educationPathway.findFirstOrThrow();
    const subject = await ok(as(admin).post('/admin/courses/subjects', { name: `${run} Mathematics` }));
    const level = await ok(as(admin).post('/admin/courses/levels', { name: `${run} Grade 6-7`, pathwayId: pathway.id }));
    const makeCourse = async (title: string, t: User) => {
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      const made = await ok(as(admin).post('/admin/courses', { title: `${run} ${title}`, subjectId: subject.id, educationLevelId: level.id, tutorId: profile.id }));
      const id = (made.id ?? made.courseId) as string;
      await ok(as(t).post(`/courses/${id}/modules`, { title: 'Module 1', sequenceNumber: 1 }));
      await prisma.course.update({ where: { id }, data: { status: 'PUBLISHED' } });
      await prisma.courseVersion.updateMany({ where: { courseId: id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
      return id;
    };
    course = await makeCourse('Mathematics', tutor);
    otherCourse = await makeCourse('Other', otherTutor);

    student = await register('student', 'STUDENT');
    other = await register('other', 'STUDENT');
    outsider = await register('outsider', 'STUDENT');
    for (const s of [student, other]) await ok(as(s).post('/enrolments/courses', { courseId: course }));
    await ok(as(outsider).post('/enrolments/courses', { courseId: otherCourse }));
    assignmentId = await published(`${run} upload`, [student], { maximumAttempts: 10 });
  }, 240_000);

  afterAll(async () => {
    if (app) await app.close();
    await storage.stop();
    // These variables must not leak into other spec files that run in the same process.
    for (const k of ['SUPABASE_STORAGE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
      if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k];
    }
  });

  describe('the complete lifecycle', () => {
    it('upload address → direct PUT to storage → verified completion → attach → submit → tutor reads the file', async () => {
      const started = await ok(initiate(student));
      expect(started.upload.method).toBe('PUT');
      expect(started.upload.uploadUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/upload\/sign\/student-assignment-submissions\/submissions\//);
      expect(started.upload.requiredHeaders).toEqual({ 'Content-Type': 'application/pdf' });
      expect(new Date(started.upload.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);
      expect(JSON.stringify(started)).not.toContain(FAKE_SERVICE_KEY);
      expect(started.resource.storageKey).toBe(`submissions/${assignmentId}/${student.id}/${started.upload.uploadSessionId}-essay.pdf`);
      // Pending, not trusted yet.
      expect(started.resource).toMatchObject({ scanStatus: 'PENDING', status: 'DRAFT' });

      expect((await putToStorage(started.upload, PDF)).status).toBe(200);
      const done = await ok(complete(student, started.resource.id));
      expect(done.resource).toMatchObject({ id: started.resource.id, scanStatus: 'CLEAN', status: 'READY' });

      const draft = await ok(as(student).post(`/assignments/${assignmentId}/submissions`, {
        writtenAnswer: 'See attached',
        files: [{ resourceId: started.resource.id, fileCategory: 'DOCUMENT', displayName: 'essay.pdf', sequenceNumber: 1 }],
      }));
      expect(draft.files).toHaveLength(1);
      const submitted = await ok(as(student).post(`/assignments/submissions/${draft.id}/submit`));
      expect(submitted.submissionStatus).toBe('SUBMITTED');

      // The tutor of the course gets a short-lived signed address and reads the exact bytes.
      const viewed = await ok(as(tutor).get(`/resources/${started.resource.id}`));
      expect(viewed.signedDownload.downloadUrl).toContain('/object/sign/student-assignment-submissions/');
      const bytes = Buffer.from(await (await fetch(viewed.signedDownload.downloadUrl)).arrayBuffer());
      expect(bytes.equals(PDF)).toBe(true);
      // The streaming route redirects to private storage instead of reading local disk.
      const redirect = await as(tutor).get(`/resources/${started.resource.id}/download`).redirects(0);
      expect(redirect.status).toBe(302);
      expect(redirect.headers.location).toContain('/object/sign/');
      // The owner can read it too.
      expect((await as(student).get(`/resources/${started.resource.id}`)).status).toBe(200);
    });

    it('the bucket is private and the storage service key never reached the browser-facing responses', async () => {
      expect(storage.buckets.get('student-assignment-submissions')?.public).toBe(false);
      expect(storage.requests.every((r) => !r.path.includes(FAKE_SERVICE_KEY))).toBe(true);
    });

    it('a replayed completion returns the same verified resource', async () => {
      const s = await uploaded(student);
      const first = await ok(complete(student, s.resource.id));
      const second = await ok(complete(student, s.resource.id));
      expect(second.resource).toMatchObject({ id: first.resource.id, scanStatus: 'CLEAN', status: 'READY' });
      const audits = await prisma.contentAuditLog.count({ where: { entityId: s.resource.id, actionType: 'COMPLETE_SUBMISSION_UPLOAD' } });
      expect(audits).toBe(1);
    });
  });

  describe('failure recovery', () => {
    it('completing before the file arrived is a retryable conflict, and works once the file is there', async () => {
      const started = await ok(initiate(student));
      const early = await complete(student, started.resource.id);
      expect(early.status).toBe(409);
      expect((await putToStorage(started.upload, PDF)).status).toBe(200);
      const retry = await complete(student, started.resource.id);
      expect(retry.status).toBe(201);
    });

    it('an interrupted upload can simply be started again with a new address', async () => {
      const first = await ok(initiate(student));
      const second = await ok(initiate(student));
      expect(second.upload.uploadUrl).not.toBe(first.upload.uploadUrl);
      expect((await putToStorage(second.upload, PDF)).status).toBe(200);
      expect((await complete(student, second.resource.id)).status).toBe(201);
    });

    it('an upload address cannot be used twice, and an expired one is refused by storage', async () => {
      const s = await uploaded(student);
      expect((await putToStorage(s.upload, PDF)).status).toBe(403); // token already used
      const fresh = await ok(initiate(student));
      storage.expireUploadTokens();
      expect((await putToStorage(fresh.upload, PDF)).status).toBe(403);
      expect((await complete(student, fresh.resource.id)).status).toBe(409);
    });

    it('storage failing while preparing the upload gives a clean 503 and creates nothing', async () => {
      const before = await prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int n from learning_resources where owner_user_id = $1::uuid`, student.id);
      storage.failNextWith = 500;
      const res = await initiate(student);
      expect(res.status).toBe(503);
      expect(JSON.stringify(res.body)).not.toMatch(/supabase|token|key/i);
      const after = await prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int n from learning_resources where owner_user_id = $1::uuid`, student.id);
      expect(after[0].n).toBe(before[0].n);
    });

    it('with storage not configured the API refuses instead of falling back to local disk', async () => {
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      try {
        expect((await initiate(student)).status).toBe(503);
      } finally {
        process.env.SUPABASE_SERVICE_ROLE_KEY = key;
      }
    });

    it('an upload that passes its window is rejected and its object removed', async () => {
      const s = await uploaded(student);
      await prisma.$executeRawUnsafe(`update learning_resources set created_at = now() - interval '30 minutes' where id = $1::uuid`, s.resource.id);
      const res = await complete(student, s.resource.id);
      expect(res.status).toBe(400);
      expect(storage.objects.has(`student-assignment-submissions/${s.resource.storageKey}`)).toBe(false);
    });
  });

  describe('verification before anything is registered', () => {
    it('a file of a different size than declared is rejected and deleted', async () => {
      const started = await ok(initiate(student, { fileSizeBytes: PDF.length }));
      await putToStorage(started.upload, Buffer.concat([PDF, Buffer.from('extra')]));
      const res = await complete(student, started.resource.id);
      expect(res.status).toBe(400);
      expect(storage.objects.has(`student-assignment-submissions/${started.resource.storageKey}`)).toBe(false);
      // Once rejected it can never be attached.
      expect((await complete(student, started.resource.id)).status).toBe(400);
      const draft = await as(student).post(`/assignments/${assignmentId}/submissions`, { files: [{ resourceId: started.resource.id, fileCategory: 'DOCUMENT', displayName: 'x.pdf', sequenceNumber: 1 }] });
      expect(draft.status).toBe(400);
    });

    it('content that does not match the declared type is rejected (a PNG sent as a PDF)', async () => {
      const started = await ok(initiate(student, { fileSizeBytes: PNG.length }));
      await putToStorage(started.upload, PNG);
      expect((await complete(student, started.resource.id)).status).toBe(400);
    });

    it('a file uploaded with another content type than declared is rejected', async () => {
      const started = await ok(initiate(student));
      await putToStorage({ ...started.upload, requiredHeaders: { 'Content-Type': 'image/png' } }, PDF);
      expect((await complete(student, started.resource.id)).status).toBe(400);
    });

    it('an attachment that was never verified cannot be attached to a submission', async () => {
      const started = await ok(initiate(student));
      const res = await as(student).post(`/assignments/${assignmentId}/submissions`, { files: [{ resourceId: started.resource.id, fileCategory: 'DOCUMENT', displayName: 'x.pdf', sequenceNumber: 1 }] });
      expect(res.status).toBe(400);
    });
  });

  describe('request validation', () => {
    it.each([
      ['an executable', { fileName: 'run.exe', mimeType: 'application/pdf' }],
      ['a script extension', { fileName: 'x.js', mimeType: 'application/pdf' }],
      ['a type that is not offered', { fileName: 'notes.txt', mimeType: 'text/plain', resourceType: 'PDF' }],
      ['a path in the file name', { fileName: '../../etc/passwd.pdf' }],
      ['an image larger than 15 MB', { fileName: 'big.png', mimeType: 'image/png', resourceType: 'IMAGE', fileSizeBytes: 16 * 1024 * 1024 }],
      ['a file larger than 50 MB', { fileSizeBytes: 51 * 1024 * 1024 }],
      ['a zero-byte file', { fileSizeBytes: 0 }],
      ['a video', { fileName: 'v.mp4', mimeType: 'video/mp4', resourceType: 'VIDEO' }],
    ])('refuses %s', async (_label, body) => {
      expect((await initiate(student, body)).status).toBe(400);
    });

    it('requires the assignment id and rejects unknown fields (a file URL from the browser is never accepted)', async () => {
      expect((await initiate(student, { assignmentId: undefined })).status).toBe(400);
      expect((await initiate(student, { uploadUrl: 'https://evil.example/x' })).status).toBe(400);
      expect((await as(student).post('/assignment-uploads/complete', { resourceId: 'not-a-uuid' })).status).toBe(400);
    });
  });

  describe('authorisation', () => {
    it('needs a signed-in student', async () => {
      expect((await http().post('/api/v1/assignment-uploads/initiate').send({})).status).toBe(401);
      expect((await initiate(tutor)).status).toBe(403);
    });

    it('refuses a student the assignment is not assigned to, and one on another course', async () => {
      expect((await initiate(other)).status).toBe(403);
      expect((await initiate(outsider)).status).toBe(403);
    });

    it('refuses an assignment that does not exist or is a draft', async () => {
      expect((await initiate(student, { assignmentId: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
      const draft = await ok(as(tutor).post('/assignments', {
        courseId: course, title: `${run} draft`, assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 10,
        startAt: new Date(Date.now() - HOUR).toISOString(), dueAt: new Date(Date.now() + HOUR).toISOString(),
        targets: [{ targetType: 'STUDENT', targetId: student.id }],
      }));
      expect((await initiate(student, { assignmentId: draft.id })).status).toBe(404);
    });

    it("another student cannot complete, read or attach someone else's upload", async () => {
      const s = await uploaded(student);
      await ok(complete(student, s.resource.id));
      expect((await complete(other, s.resource.id)).status).toBe(404);
      expect((await as(other).get(`/resources/${s.resource.id}`)).status).toBe(403);
      expect((await as(outsider).get(`/resources/${s.resource.id}/download`).redirects(0)).status).toBe(403);
      const attach = await as(other).post(`/assignments/${assignmentId}/submissions`, { files: [{ resourceId: s.resource.id, fileCategory: 'DOCUMENT', displayName: 'x.pdf', sequenceNumber: 1 }] });
      expect([403, 404]).toContain(attach.status);
    });

    it('a tutor of another course cannot read a submitted file; the course tutor can only once it is handed in', async () => {
      const s = await uploaded(student);
      await ok(complete(student, s.resource.id));
      // Not yet handed in: not shared with the tutor.
      expect((await as(tutor).get(`/resources/${s.resource.id}`)).status).toBe(403);
      const draft = await ok(as(student).post(`/assignments/${assignmentId}/submissions`, { files: [{ resourceId: s.resource.id, fileCategory: 'DOCUMENT', displayName: 'essay.pdf', sequenceNumber: 1 }] }));
      // A draft is still private to the student.
      expect((await as(tutor).get(`/resources/${s.resource.id}`)).status).toBe(403);
      await ok(as(student).post(`/assignments/submissions/${draft.id}/submit`));
      expect((await as(tutor).get(`/resources/${s.resource.id}`)).status).toBe(200);
      expect((await as(otherTutor).get(`/resources/${s.resource.id}`)).status).toBe(403);
    });

    it('the stand-in refuses anyone without the service key (storage is not public)', async () => {
      const s = await uploaded(student);
      const res = await fetch(`${storage.url}/object/authenticated/student-assignment-submissions/${s.resource.storageKey}`);
      expect(res.status).toBe(401);
    });
  });

  describe('deadlines and attempts (existing rules still apply to uploads)', () => {
    it('refuses an upload after the deadline when late work is not allowed', async () => {
      const id = await published(`${run} late`, [student], { allowLateSubmission: false });
      await prisma.$executeRawUnsafe(`update assignments set due_at = now() - interval '1 hour' where id = $1::uuid`, id);
      expect((await initiate(student, { assignmentId: id })).status).toBe(400);
    });

    it('allows an upload after the deadline when late work is allowed', async () => {
      const id = await published(`${run} late ok`, [student], { allowLateSubmission: true });
      await prisma.$executeRawUnsafe(`update assignments set due_at = now() - interval '1 hour' where id = $1::uuid`, id);
      expect((await initiate(student, { assignmentId: id })).status).toBe(201);
    });

    it('refuses an upload once every attempt has been handed in', async () => {
      const id = await published(`${run} attempts`, [student], { maximumAttempts: 1 });
      const draft = await ok(as(student).post(`/assignments/${id}/submissions`, { writtenAnswer: 'done' }));
      await ok(as(student).post(`/assignments/submissions/${draft.id}/submit`));
      expect((await initiate(student, { assignmentId: id })).status).toBe(400);
    });
  });

  describe('tutor uploads keep working', () => {
    it('the tutor material upload contract is unchanged (initiate returns the same fields)', async () => {
      const res = await as(tutor).post('/resources/upload/initiate', {
        resourceType: 'PDF', title: 'Notes', fileName: 'notes.pdf', mimeType: 'application/pdf', fileSizeBytes: 1000, accessLevel: 'ENROLLED',
      });
      expect(res.status).toBe(201);
      expect(res.body.data.upload).toEqual(expect.objectContaining({ uploadUrl: expect.any(String), storageKey: expect.any(String), uploadSessionId: expect.any(String) }));
    });
  });

  describe('clean-up of abandoned uploads', () => {
    it('removes old pending uploads and their objects, and never touches an attached file', async () => {
      const { cleanupAbandonedSubmissionUploads } = await import('../submission-upload.cleanup');
      const { SupabaseObjectStorage } = await import('../../learning-content/storage/supabase-object-storage');
      const abandoned = await uploaded(student); // sent but never completed
      const attached = await uploaded(student);
      await ok(complete(student, attached.resource.id));
      await ok(as(student).post(`/assignments/${assignmentId}/submissions`, { files: [{ resourceId: attached.resource.id, fileCategory: 'DOCUMENT', displayName: 'a.pdf', sequenceNumber: 1 }] }));
      await prisma.$executeRawUnsafe(`update learning_resources set created_at = now() - interval '2 days' where id = any($1::uuid[])`, [abandoned.resource.id, attached.resource.id]);

      const result = await cleanupAbandonedSubmissionUploads(prisma, new SupabaseObjectStorage());
      expect(result.failed).toBe(0);
      expect(result.removed).toBeGreaterThanOrEqual(1);
      expect(storage.objects.has(`student-assignment-submissions/${abandoned.resource.storageKey}`)).toBe(false);
      expect(await prisma.$queryRawUnsafe(`select 1 from learning_resources where id = $1::uuid`, abandoned.resource.id)).toHaveLength(0);
      expect(storage.objects.has(`student-assignment-submissions/${attached.resource.storageKey}`)).toBe(true);
      expect(await prisma.$queryRawUnsafe(`select 1 from learning_resources where id = $1::uuid`, attached.resource.id)).toHaveLength(1);
    });
  });
});
