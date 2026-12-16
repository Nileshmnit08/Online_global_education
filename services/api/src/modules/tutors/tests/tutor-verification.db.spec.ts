/**
 * The tutor verification submission workflow over HTTP against the real schema (EDU-TUTOR-VERIFY-001).
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { writeFileSync } from 'fs';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

interface User { id: string; token: string; email: string; tutorId?: string }
interface Row { group: string; name: string; result: 'PASS' | 'FAIL'; detail?: string }
type M = 'get' | 'post' | 'put' | 'delete';

(url ? describe : describe.skip)('tutor verification submission (real database, HTTP)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(240_000);
  const run = `tv${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const log: Row[] = [];
  let group = '';
  let admin: User; let student: User; let parent: User;
  let pathway: string; let subject: string; let categoryCode: string;

  const http = () => request(app.getHttpServer());
  const call = (u: User | null, method: M, path: string, body?: object) => {
    let r = http()[method](`/api/v1${path}`);
    if (u) r = r.set('Authorization', `Bearer ${u.token}`);
    return body ? r.send(body) : r;
  };
  const ok = async (req: PromiseLike<request.Response>) => {
    const res = await req;
    if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  /** Records a named expectation in the evidence file, then lets jest enforce it. */
  const expectStatus = async (name: string, u: User | null, method: M, path: string, want: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    const wanted = Array.isArray(want) ? want : [want];
    log.push({ group, name, result: wanted.includes(res.status) ? 'PASS' : 'FAIL', detail: `${method.toUpperCase()} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')} -> ${res.status} (wanted ${wanted.join('|')})` });
    expect(wanted).toContain(res.status);
    return res;
  };
  const register = async (name: string, role: string): Promise<User> => {
    const email = `${run}-${name}@example.test`;
    const d = await ok(http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }));
    return { id: d.user.id, token: d.accessToken, email };
  };
  const relogin = async (u: User) => { u.token = (await ok(http().post('/api/v1/identity/login').send({ identifier: u.email, password: PASSWORD }))).accessToken; };
  const status = (u: User) => ok(call(u, 'get', '/tutors/me/verification-status'));
  const dbProfile = (u: User) => prisma.tutorProfile.findUniqueOrThrow({ where: { userId: u.id } });
  const docBody = (u: User, file: string, over: Record<string, unknown> = {}) => ({
    documentType: 'DEGREE_CERTIFICATE', documentName: file, storageReference: `private/tutors/${u.tutorId}/${file}`, mimeType: 'application/pdf', fileSize: 2048, ...over,
  });
  const newTutor = async (name: string) => {
    const u = await register(name, 'TUTOR');
    const p = await ok(call(u, 'get', '/tutors/me/profile'));
    u.tutorId = p.profile.id;
    return u;
  };
  /** Gives a tutor everything the platform requires, one real API call at a time. */
  const complete = async (u: User, only?: { skip?: string }) => {
    if (only?.skip !== 'tutor_categories') await ok(call(u, 'post', '/tutors/me/onboarding', { categoryCodes: [categoryCode] }));
    if (only?.skip !== 'professionalDisplayName_and_headline') await ok(call(u, 'put', '/tutors/me/profile', { professionalDisplayName: `Tutor ${u.email.slice(0, 12)}`, headline: 'Science teacher' }));
    if (only?.skip !== 'qualifications') await ok(call(u, 'post', '/tutors/me/qualifications', { qualificationName: 'MSc Physics', institutionName: 'State University', completionYear: 2014 }));
    if (only?.skip !== 'subject_expertise') await ok(call(u, 'post', '/tutors/me/expertise', { educationPathwayId: pathway, subjectId: subject, experienceYears: 5 }));
    if (only?.skip !== 'teaching_languages') await ok(call(u, 'put', '/tutors/me/languages', { languages: [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }] }));
    if (only?.skip !== 'verification_documents') await ok(call(u, 'post', '/tutors/me/documents', docBody(u, 'degree.pdf')));
  };
  const met = (s: { requirements: { mandatory: { code: string; met: boolean }[] } }) => Object.fromEntries(s.requirements.mandatory.map((r) => [r.code, r.met]));

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';
    const { AppModule } = await import('../../../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get((await import('../../../database/prisma.service')).PrismaService);

    admin = await register('admin', 'STUDENT');
    await prisma.userRole.deleteMany({ where: { userId: admin.id } });
    await prisma.userRole.create({ data: { userId: admin.id, roleId: (await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } })).id } });
    await relogin(admin);
    student = await register('student', 'STUDENT');
    parent = await register('parent', 'PARENT');

    pathway = (await prisma.educationPathway.findFirstOrThrow()).id;
    subject = (await prisma.subject.create({ data: { code: `${run}-phys`, name: `${run} Physics`, subjectCategory: 'Sciences', isActive: true } })).id;
    const cat = (await prisma.tutorCategory.findFirst({ where: { isActive: true } }))
      ?? (await prisma.tutorCategory.create({ data: { categoryCode: `${run}-CAT`, categoryName: `${run} category` } }));
    categoryCode = cat.categoryCode;
  }, 300_000);

  afterAll(async () => {
    if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify({ run, rows: log }, null, 2));
    if (app) await app.close();
  });

  describe('1. who may use it', () => {
    beforeAll(() => { group = 'access'; });
    it('refuses a visitor, a student and a parent, and creates no tutor record for them', async () => {
      for (const [path, method] of [['/tutors/me/verification-status', 'get'], ['/tutors/me/submit', 'post'], ['/tutors/me/documents', 'get']] as const) {
        await expectStatus(`visitor ${method} ${path}`, null, method, path, 401, method === 'post' ? { declarationAccepted: true } : undefined);
        await expectStatus(`student ${method} ${path}`, student, method, path, 403, method === 'post' ? { declarationAccepted: true } : undefined);
        await expectStatus(`parent ${method} ${path}`, parent, method, path, 403, method === 'post' ? { declarationAccepted: true } : undefined);
      }
      expect(await prisma.tutorProfile.findUnique({ where: { userId: student.id } })).toBeNull();
      expect(await prisma.tutorProfile.findUnique({ where: { userId: parent.id } })).toBeNull();
    });
  });

  describe('2. a new tutor with an incomplete profile', () => {
    let a: User;
    beforeAll(async () => { group = 'incomplete'; a = await newTutor('a'); });

    it('shows Not submitted, every mandatory item unmet, and cannot submit', async () => {
      const s = await status(a);
      expect(s).toMatchObject({ verificationStatus: 'DRAFT', canSubmit: false, submittedAt: null, verifiedAt: null, feedback: null });
      expect(Object.values(met(s)).every((m) => m === false)).toBe(true);
      expect(s.requirements.mandatory.map((r: { code: string }) => r.code)).toEqual([
        'professionalDisplayName_and_headline', 'tutor_categories', 'qualifications', 'subject_expertise', 'teaching_languages', 'verification_documents',
      ]);
      expect(s.requirements.optional.map((r: { code: string }) => r.code)).toEqual(['teaching_experience', 'professional_biography', 'profile_photo']);
      expect(JSON.stringify(s)).not.toMatch(/reviewNotes|reviewerUserId/);
    });

    it('refuses a submission without the declaration, and one that is incomplete, naming what is missing, and changes nothing', async () => {
      await expectStatus('no declaration', a, 'post', '/tutors/me/submit', 400, { declarationAccepted: false });
      const res = await expectStatus('incomplete', a, 'post', '/tutors/me/submit', 400, { declarationAccepted: true });
      expect(res.body.error.message).toMatch(/verification_documents/);
      const row = await dbProfile(a);
      expect(row.verificationStatus).toBe('DRAFT');
      expect(row.submittedAt).toBeNull();
    });

    it('flips each requirement as the matching item is added, and refuses while only the document is missing', async () => {
      await ok(call(a, 'post', '/tutors/me/onboarding', { categoryCodes: [categoryCode] }));
      expect(met(await status(a)).tutor_categories).toBe(true);
      await ok(call(a, 'put', '/tutors/me/profile', { professionalDisplayName: 'Asha Rao', headline: 'Physics' }));
      expect(met(await status(a)).professionalDisplayName_and_headline).toBe(true);
      await ok(call(a, 'post', '/tutors/me/qualifications', { qualificationName: 'MSc Physics', institutionName: 'State University' }));
      expect(met(await status(a)).qualifications).toBe(true);
      await ok(call(a, 'post', '/tutors/me/expertise', { educationPathwayId: pathway, subjectId: subject }));
      expect(met(await status(a)).subject_expertise).toBe(true);
      await ok(call(a, 'put', '/tutors/me/languages', { languages: [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }] }));
      const s = await status(a);
      expect(met(s).teaching_languages).toBe(true);
      expect(met(s).verification_documents).toBe(false);
      expect(s.canSubmit).toBe(false);
      const res = await expectStatus('only the document missing', a, 'post', '/tutors/me/submit', 400, { declarationAccepted: true });
      expect(res.body.error.message).toMatch(/verification_documents/);
    });

    it('does not make the optional items mandatory: a document alone makes it submittable', async () => {
      await ok(call(a, 'post', '/tutors/me/documents', docBody(a, 'degree.pdf')));
      const s = await status(a);
      expect(s.canSubmit).toBe(true);
      expect(s.requirements.optional.every((r: { met: boolean }) => r.met === false)).toBe(true);
    });
  });

  describe('3. submitting, duplicates and concurrency', () => {
    let b: User; let c: User;
    beforeAll(async () => { group = 'submit'; b = await newTutor('b'); await complete(b); c = await newTutor('c'); await complete(c); });

    it('records the submission once, with its time, and shows it as pending', async () => {
      const first = await expectStatus('submit', b, 'post', '/tutors/me/submit', 201, { declarationAccepted: true });
      expect(first.body.data).toMatchObject({ verificationStatus: 'SUBMITTED', alreadySubmitted: false });
      const row = await dbProfile(b);
      expect(row.verificationStatus).toBe('SUBMITTED');
      expect(row.submittedAt?.toISOString()).toBe(first.body.data.submittedAt);
      const s = await status(b);
      expect(s).toMatchObject({ verificationStatus: 'SUBMITTED', canSubmit: false });
      expect(s.submittedAt).toBe(first.body.data.submittedAt);
    });

    it('treats a second click or a retried request as the same submission: same time, nothing rewritten', async () => {
      const before = await dbProfile(b);
      const again = await expectStatus('duplicate submit', b, 'post', '/tutors/me/submit', 201, { declarationAccepted: true });
      expect(again.body.data).toMatchObject({ verificationStatus: 'SUBMITTED', alreadySubmitted: true });
      const after = await dbProfile(b);
      expect(after.submittedAt?.toISOString()).toBe(before.submittedAt?.toISOString());
      expect(after.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());
    });

    it('answers a retried request the same way even after the profile changed, rather than calling it incomplete', async () => {
      // A request that was sent, answered and lost in the network is retried later; meanwhile a qualification was removed.
      await prisma.tutorQualification.deleteMany({ where: { tutorId: b.tutorId! } });
      expect((await status(b)).requirements.mandatory.find((r: { code: string }) => r.code === 'qualifications').met).toBe(false);
      const again = await expectStatus('retry after a requirement was removed', b, 'post', '/tutors/me/submit', 201, { declarationAccepted: true });
      expect(again.body.data).toMatchObject({ verificationStatus: 'SUBMITTED', alreadySubmitted: true });
      expect((await dbProfile(b)).verificationStatus).toBe('SUBMITTED');
    });

    it('lets exactly one of eight simultaneous submissions win; the others are told it is already submitted', async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => call(c, 'post', '/tutors/me/submit', { declarationAccepted: true })));
      log.push({ group, name: 'eight concurrent submits', result: results.every((r) => r.status === 201) ? 'PASS' : 'FAIL', detail: results.map((r) => r.status).join(',') });
      expect(results.map((r) => r.status)).toEqual(Array(8).fill(201));
      const fresh = results.filter((r) => r.body.data.alreadySubmitted === false);
      expect(fresh).toHaveLength(1);
      const times = new Set(results.map((r) => r.body.data.submittedAt));
      expect(times.size).toBe(1);
      expect((await dbProfile(c)).submittedAt?.toISOString()).toBe([...times][0]);
    });

    it('keeps editing allowed while pending, and does not let the tutor set any decision field', async () => {
      await ok(call(b, 'put', '/tutors/me/profile', { headline: 'Physics and mathematics' }));
      expect((await dbProfile(b)).verificationStatus).toBe('SUBMITTED');
      await expectStatus('verificationStatus in profile', b, 'put', '/tutors/me/profile', 400, { verificationStatus: 'APPROVED' });
      await expectStatus('verifiedAt in profile', b, 'put', '/tutors/me/profile', 400, { verifiedAt: new Date().toISOString() });
      await expectStatus('status in submit body', b, 'post', '/tutors/me/submit', 400, { declarationAccepted: true, verificationStatus: 'APPROVED' });
      expect((await dbProfile(b)).verificationStatus).toBe('SUBMITTED');
    });
  });

  describe('4. one tutor cannot see or act on another', () => {
    let a1: User; let a2: User;
    beforeAll(async () => { group = 'isolation'; a1 = await newTutor('iso1'); await complete(a1); a2 = await newTutor('iso2'); await ok(call(a1, 'post', '/tutors/me/submit', { declarationAccepted: true })); });

    it('returns each tutor only their own status and documents, whatever the request asks for', async () => {
      const s1 = await status(a1);
      const s2 = await ok(call(a2, 'get', `/tutors/me/verification-status?tutorId=${a1.tutorId}`));
      expect(s1.tutorId).toBe(a1.tutorId);
      expect(s2.tutorId).toBe(a2.tutorId);
      expect(s2.verificationStatus).toBe('DRAFT');
      const docs1 = await ok(call(a1, 'get', '/tutors/me/documents'));
      const docs2 = await ok(call(a2, 'get', '/tutors/me/documents'));
      expect(docs1.documents).toHaveLength(1);
      expect(docs2.documents).toHaveLength(0);
    });

    it('does not let a tutor approve, reject, send back or suspend anyone, themselves included', async () => {
      for (const action of ['approve', 'reject', 'request-information', 'suspend']) {
        await expectStatus(`tutor ${action} own`, a1, 'post', `/admin/tutors/${a1.tutorId}/${action}`, 403, {});
        await expectStatus(`tutor ${action} another`, a2, 'post', `/admin/tutors/${a1.tutorId}/${action}`, 403, {});
        await expectStatus(`student ${action}`, student, 'post', `/admin/tutors/${a1.tutorId}/${action}`, 403, {});
        await expectStatus(`visitor ${action}`, null, 'post', `/admin/tutors/${a1.tutorId}/${action}`, 401, {});
      }
      for (const path of [`/admin/tutors/applications`, `/admin/tutors/${a1.tutorId}/review`, `/admin/tutors/${a1.tutorId}/verification-history`]) {
        await expectStatus(`tutor reads ${path.split('/').pop()}`, a2, 'get', path, 403);
      }
      expect((await dbProfile(a1)).verificationStatus).toBe('SUBMITTED');
    });

    it('does not let someone who is both a tutor and an administrator decide their own application', async () => {
      const both = await newTutor('both');
      await complete(both);
      await prisma.userRole.create({ data: { userId: both.id, roleId: (await prisma.role.findFirstOrThrow({ where: { code: 'PLATFORM_ADMIN' } })).id } });
      await relogin(both);
      await ok(call(both, 'post', '/tutors/me/submit', { declarationAccepted: true }));
      for (const action of ['approve', 'reject', 'request-information', 'suspend']) {
        await expectStatus(`admin-tutor ${action} own`, both, 'post', `/admin/tutors/${both.tutorId}/${action}`, 403, { reviewNotes: 'self' });
      }
      expect((await dbProfile(both)).verificationStatus).toBe('SUBMITTED');
    });
  });

  describe('5. the review, the feedback and resubmission', () => {
    let t: User;
    const decide = (action: string, id: string, body: object) => call(admin, 'post', `/admin/tutors/${id}/${action}`, body);
    beforeAll(async () => { group = 'review'; t = await newTutor('rv'); await complete(t); });

    it('shows the correction message, hides the reviewers\' own notes, and allows resubmission', async () => {
      await ok(call(t, 'post', '/tutors/me/submit', { declarationAccepted: true }));
      const first = await dbProfile(t);
      await ok(decide('request-information', t.tutorId!, { reviewNotes: 'INTERNAL-NOTE-do-not-show', additionalInformationRequested: 'Please upload your teaching licence.' }));
      const s = await status(t);
      expect(s.verificationStatus).toBe('ADDITIONAL_INFORMATION_REQUIRED');
      expect(s.feedback).toMatchObject({ decision: 'ADDITIONAL_INFORMATION_REQUIRED', message: 'Please upload your teaching licence.' });
      expect(JSON.stringify(s)).not.toContain('INTERNAL-NOTE');
      expect(JSON.stringify(await ok(call(t, 'get', '/tutors/me/profile')))).not.toContain('INTERNAL-NOTE');
      expect(s.canSubmit).toBe(true);

      await ok(call(t, 'post', '/tutors/me/documents', docBody(t, 'licence.pdf')));
      await new Promise((r) => setTimeout(r, 15));
      const re = await expectStatus('resubmit after changes requested', t, 'post', '/tutors/me/submit', 201, { declarationAccepted: true });
      expect(re.body.data).toMatchObject({ verificationStatus: 'SUBMITTED', alreadySubmitted: false });
      expect(new Date(re.body.data.submittedAt).getTime()).toBeGreaterThan(first.submittedAt!.getTime());
      expect((await status(t)).feedback).toBeNull();
    });

    it('shows a rejection with its reason, keeps the notes private, and follows the existing rule that a rejected tutor may correct and resubmit', async () => {
      await ok(decide('reject', t.tutorId!, { reviewNotes: 'INTERNAL-REJECT-NOTE', additionalInformationRequested: 'The licence does not match your name.' }));
      const s = await status(t);
      expect(s.verificationStatus).toBe('REJECTED');
      expect(s.feedback).toMatchObject({ decision: 'REJECTED', message: 'The licence does not match your name.' });
      expect(JSON.stringify(s)).not.toContain('INTERNAL-REJECT-NOTE');
      expect(s.canSubmit).toBe(true);
      await expectStatus('resubmit after rejection', t, 'post', '/tutors/me/submit', 201, { declarationAccepted: true });
      expect((await dbProfile(t)).verificationStatus).toBe('SUBMITTED');
    });

    it('verifies on approval, shows the date, and refuses any further submission without touching the record', async () => {
      const res = await ok(decide('approve', t.tutorId!, { reviewNotes: 'ok' }));
      expect(res.verificationStatus).toBe('APPROVED');
      const before = await dbProfile(t);
      const s = await status(t);
      expect(s).toMatchObject({ verificationStatus: 'APPROVED', canSubmit: false, feedback: null });
      expect(s.verifiedAt).toBe(before.verifiedAt!.toISOString());
      await expectStatus('submit when verified', t, 'post', '/tutors/me/submit', 409, { declarationAccepted: true });
      const after = await dbProfile(t);
      expect(after.verificationStatus).toBe('APPROVED');
      expect(after.submittedAt?.toISOString()).toBe(before.submittedAt?.toISOString());
      expect(after.verifiedAt?.toISOString()).toBe(before.verifiedAt?.toISOString());
    });

    it('blocks a suspended tutor from submitting, and lists the application for the reviewers', async () => {
      await ok(decide('suspend', t.tutorId!, { reviewNotes: 'hold' }));
      await expectStatus('submit when suspended', t, 'post', '/tutors/me/submit', 403, { declarationAccepted: true });
      const list = await ok(call(admin, 'get', '/admin/tutors/applications?status=SUSPENDED'));
      expect(list.applications.map((x: { id: string }) => x.id)).toContain(t.tutorId);
      const detail = await ok(call(admin, 'get', `/admin/tutors/${t.tutorId}/review`));
      expect(detail.reviews.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('6. documents', () => {
    let u: User; let other: User;
    beforeAll(async () => { group = 'documents'; u = await newTutor('doc'); other = await newTutor('docother'); });

    it('only accepts a file in the tutor\'s own private folder, of an allowed type and size', async () => {
      await expectStatus('another tutor\'s folder', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { storageReference: `private/tutors/${other.tutorId}/x.pdf` }));
      await expectStatus('no folder', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { storageReference: 'private/tutors/x.pdf' }));
      await expectStatus('climbing out of the folder', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { storageReference: `private/tutors/${u.tutorId}/../${other.tutorId}/x.pdf` }));
      await expectStatus('nested path', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { storageReference: `private/tutors/${u.tutorId}/a/b.pdf` }));
      await expectStatus('public url', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { storageReference: 'https://example.com/x.pdf' }));
      await expectStatus('too large', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { fileSize: 10 * 1024 * 1024 + 1 }));
      await expectStatus('empty file', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { fileSize: 0 }));
      await expectStatus('executable type', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.exe', { mimeType: 'application/x-msdownload' }));
      await expectStatus('tutor-set review state', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { verificationStatus: 'VERIFIED' }));
      await expectStatus('tutor-set reviewer', u, 'post', '/tutors/me/documents', 400, docBody(u, 'x.pdf', { reviewedBy: u.id }));
      expect(await prisma.tutorDocument.count({ where: { tutorId: u.tutorId } })).toBe(0);
    });

    it('records a document as pending review, once, and never shows its storage path or reviewer to the tutor', async () => {
      const first = await expectStatus('add', u, 'post', '/tutors/me/documents', 201, docBody(u, 'degree.pdf'));
      const again = await expectStatus('add again', u, 'post', '/tutors/me/documents', 201, docBody(u, 'degree.pdf'));
      expect(again.body.data.id).toBe(first.body.data.id);
      expect(first.body.data.verificationStatus).toBe('PENDING');
      const list = await ok(call(u, 'get', '/tutors/me/documents'));
      expect(list.documents).toHaveLength(1);
      expect(JSON.stringify([first.body.data, list])).not.toMatch(/storageReference|private\/tutors|reviewedBy/);
      const row = await prisma.tutorDocument.findFirstOrThrow({ where: { tutorId: u.tutorId! } });
      expect(row.verificationStatus).toBe('PENDING');
      expect(row.reviewedBy).toBeNull();
    });

    it('keeps the list bounded at twenty documents', async () => {
      for (let i = 1; i < 20; i += 1) await ok(call(u, 'post', '/tutors/me/documents', docBody(u, `file-${i}.pdf`)));
      expect(await prisma.tutorDocument.count({ where: { tutorId: u.tutorId } })).toBe(20);
      await expectStatus('the twenty-first', u, 'post', '/tutors/me/documents', 400, docBody(u, 'one-too-many.pdf'));
      expect(await prisma.tutorDocument.count({ where: { tutorId: u.tutorId } })).toBe(20);
    });
  });

  describe('7. cost: the status and the submission read counts, not rows', () => {
    it('answers the status in at most three database statements and a submission in at most four, whatever the profile holds', async () => {
      const { PrismaClient } = await import('@prisma/client');
      const { TutorsRepository } = await import('../tutors.repository');
      const { TutorsService } = await import('../tutors.service');
      const counting = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: 'event', level: 'query' }] });
      const sql: string[] = [];
      (counting as unknown as { $on: (e: string, cb: (q: { query: string }) => void) => void }).$on('query', (q) => sql.push(q.query));
      const svc = new TutorsService(new TutorsRepository(counting as never), {} as never, {} as never);
      try {
        group = 'cost';
        const t = await newTutor('cost'); await complete(t);
        for (let i = 1; i < 12; i += 1) await ok(call(t, 'post', '/tutors/me/documents', docBody(t, `extra-${i}.pdf`)));
        const real = (q: string[]) => q.filter((s) => /^\s*(SELECT|UPDATE|INSERT|DELETE)/i.test(s));
        sql.length = 0;
        const s = await svc.getVerificationStatus(t.id);
        const statusStatements = real(sql).length;
        sql.length = 0;
        const first = await svc.submitApplication(t.id, { declarationAccepted: true });
        const submitStatements = real(sql).length;
        sql.length = 0;
        const dup = await svc.submitApplication(t.id, { declarationAccepted: true });
        const duplicateStatements = real(sql).length;
        log.push({ group, name: 'statements', result: 'PASS', detail: `status ${statusStatements}, first submit ${submitStatements}, duplicate submit ${duplicateStatements}; 12 documents on file` });
        expect(s.canSubmit).toBe(true);
        expect(first.alreadySubmitted).toBe(false);
        expect(dup.alreadySubmitted).toBe(true);
        expect(statusStatements).toBeLessThanOrEqual(3);
        expect(submitStatements).toBeLessThanOrEqual(4);
        expect(duplicateStatements).toBeLessThanOrEqual(2);
      } finally {
        await counting.$disconnect();
      }
    });
  });

  describe('8. what already worked still works', () => {
    let r: User;
    beforeAll(async () => { group = 'regression'; r = await newTutor('reg'); });
    it('edits the profile, qualifications, experience and languages as before', async () => {
      const saved = await ok(call(r, 'put', '/tutors/me/profile', { professionalDisplayName: 'Ravi', headline: 'Maths', professionalBio: 'Ten years.', experienceYears: 10 }));
      expect(saved.profile).toMatchObject({ professionalDisplayName: 'Ravi', headline: 'Maths', experienceYears: 10, verificationStatus: 'DRAFT' });
      const q = await ok(call(r, 'post', '/tutors/me/qualifications', { qualificationName: 'BEd', institutionName: 'College' }));
      await ok(call(r, 'put', `/tutors/me/qualifications/${q.id}`, { qualificationName: 'BEd (Hons)' }));
      await ok(call(r, 'post', '/tutors/me/experience', { organisationName: 'School', designation: 'Teacher', startDate: '2015-06-01', currentlyWorking: true }));
      await ok(call(r, 'put', '/tutors/me/languages', { languages: [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }] }));
      const s = await status(r);
      expect(met(s).qualifications).toBe(true);
      expect(s.requirements.optional.find((o: { code: string }) => o.code === 'teaching_experience').met).toBe(true);
      expect(s.requirements.optional.find((o: { code: string }) => o.code === 'professional_biography').met).toBe(true);
      expect((await ok(call(r, 'get', '/tutors/me/profile'))).completion.percentage).toBe(s.profileCompletionPercentage);
    });
  });
});
