/**
 * EDU-COURSE-003: tutor course → review → approval → publication → student discovery over real HTTP and the real schema.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 *
 * `check` asserts. `probe` records PASS/FAIL against the intended policy WITHOUT failing the suite, so that real gaps in the
 * existing lifecycle are reported rather than hidden. EVIDENCE_FILE (optional) receives the sanitised request log.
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

interface User { id: string; token: string; email: string }
interface Row { kind: 'check' | 'probe'; name: string; method: string; path: string; expected: string; actual: number; result: 'PASS' | 'FAIL'; note?: string }
type M = 'get' | 'post' | 'patch' | 'put';

(url ? describe : describe.skip)('course lifecycle (real database, HTTP)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(180_000);
  const run = `cl${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const log: Row[] = [];

  let admin: User; let admin2: User; let tutorA: User; let tutorB: User; let studentA: User; let studentB: User; let studentC: User;
  let math: string; let physics: string; let chem: string; let level: string; let pathway: string;
  let mathVersion: string; let mathLesson: string; let mathModule: string; let physicsVersion: string; let physicsLesson: string;

  const boot = async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';
    const { AppModule } = await import('../../../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    const a = moduleRef.createNestApplication();
    a.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await a.init();
    return a;
  };
  const http = () => request(app.getHttpServer());
  const call = (u: User | null, method: M, path: string, body?: object) => {
    let r = http()[method](`/api/v1${path}`);
    if (u) r = r.set('Authorization', `Bearer ${u.token}`);
    return body ? r.send(body) : r;
  };
  const rec = (kind: Row['kind'], name: string, method: string, path: string, want: number[], res: request.Response, note?: string) => {
    log.push({
      kind, name, method: method.toUpperCase(), path: path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id'),
      expected: want.join('|'), actual: res.status, result: want.includes(res.status) ? 'PASS' : 'FAIL',
      note: res.status >= 400 ? String(res.body?.error?.message ?? res.body?.message ?? '').slice(0, 160) : note,
    });
  };
  const check = async (name: string, u: User | null, method: M, path: string, expected: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    const want = Array.isArray(expected) ? expected : [expected];
    rec('check', name, method, path, want, res);
    expect(want).toContain(res.status);
    return res;
  };
  const probe = async (name: string, u: User | null, method: M, path: string, policy: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    rec('probe', name, method, path, Array.isArray(policy) ? policy : [policy], res);
    return res;
  };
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
  const relogin = async (u: User) => { u.token = (await ok(http().post('/api/v1/identity/login').send({ identifier: u.email, password: PASSWORD }))).accessToken; };
  const makeAdmin = async (u: User) => {
    await prisma.userRole.deleteMany({ where: { userId: u.id } });
    const role = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({ data: { userId: u.id, roleId: role.id } });
    await relogin(u);
  };
  const catalogueIds = async (u: User | null) => ((await call(u, 'get', '/courses/catalogue?limit=100')).body.data?.items ?? []).map((c: { id: string }) => c.id) as string[];
  const draftBody = (title: string, subjectId: string, withContent = false) => ({
    title, subjectId, educationLevelId: level, description: 'A complete synthetic course description for testing.',
    learningOutcomes: ['Understand the basics'], modules: [{ title: 'Module 1', lessons: [{ title: 'Lesson 1', ...(withContent ? { summary: 'Written lesson content from the builder.' } : {}), durationMinutes: 20 }] }],
  });
  /** Resolves the ids a tutor would read from the content tree; the tree itself is fetched over HTTP by the tutor. */
  const ids = async (courseId: string) => {
    const v = await prisma.courseVersion.findFirstOrThrow({ where: { courseId }, orderBy: { versionNumber: 'desc' } });
    const m = await prisma.courseModule.findFirstOrThrow({ where: { courseVersionId: v.id } });
    const l = await prisma.courseLesson.findFirstOrThrow({ where: { moduleId: m.id } });
    return { version: v.id, module: m.id, lesson: l.id };
  };
  const addContent = (u: User, lessonId: string) =>
    call(u, 'patch', `/lessons/${lessonId}`, { contentBlocks: [{ blockType: 'TEXT', title: 'Intro', contentPayload: { text: 'Welcome to the course.' }, sequenceNumber: 1 }] });

  beforeAll(async () => {
    app = await boot();
    prisma = app.get((await import('../../../database/prisma.service')).PrismaService);
    admin = await register('admin', 'STUDENT'); await makeAdmin(admin);
    admin2 = await register('admin2', 'STUDENT'); await makeAdmin(admin2);
    tutorA = await register('tutor-a', 'TUTOR'); tutorB = await register('tutor-b', 'TUTOR');
    for (const t of [tutorA, tutorB]) {
      await ok(call(t, 'post', '/tutors/me/onboarding'));
      const p = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      // SETUP: an application is approved only once submitted (EDU-TUTOR-VERIFY-001 / ADMIN-USERS-002).
      await prisma.tutorProfile.update({ where: { id: p.id }, data: { verificationStatus: 'SUBMITTED', submittedAt: new Date() } });
      await ok(call(admin, 'post', `/admin/tutors/${p.id}/approve`, { reviewNotes: 'db test' }));
      await relogin(t);
    }
    pathway = (await prisma.educationPathway.findFirstOrThrow()).id;
    const subj = async (n: string) => (await ok(call(admin, 'post', '/admin/courses/subjects', { name: `${run} ${n}` }))).id as string;
    const [mathS, physS, chemS] = [await subj('Mathematics'), await subj('Physics'), await subj('Chemistry')];
    level = (await ok(call(admin, 'post', '/admin/courses/levels', { name: `${run} Grade 10`, pathwayId: pathway }))).id;
    for (const [t, s] of [[tutorA, mathS], [tutorA, physS], [tutorB, chemS]] as [User, string][]) {
      await ok(call(t, 'post', '/tutors/me/expertise', { educationPathwayId: pathway, subjectId: s, educationLevelId: level, experienceYears: 5 }));
    }
    (global as unknown as { S: Record<string, string> }).S = { mathS, physS, chemS };
    studentA = await register('student-a', 'STUDENT'); studentB = await register('student-b', 'STUDENT'); studentC = await register('student-c', 'STUDENT');
  }, 240_000);

  afterAll(async () => {
    if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify({ run, rows: log }, null, 2));
    if (app) await app.close();
  });
  const S = () => (global as unknown as { S: Record<string, string> }).S;

  describe('1. tutor expertise and creation', () => {
    it('Tutor A sees Maths and Physics; Tutor B only Chemistry', async () => {
      const a = (await check('options A', tutorA, 'get', '/tutors/me/courses/options', 200)).body.data;
      expect(a.expertise.map((e: { subjectId: string }) => e.subjectId).sort()).toEqual([S().mathS, S().physS].sort());
      const b = (await check('options B', tutorB, 'get', '/tutors/me/courses/options', 200)).body.data;
      expect(b.expertise.map((e: { subjectId: string }) => e.subjectId)).toEqual([S().chemS]);
      await check('anonymous options', null, 'get', '/tutors/me/courses/options', 401);
      await check('student options', studentA, 'get', '/tutors/me/courses/options', 403);
    });
    it('rejects unauthorised subject, invalid data and status injection', async () => {
      await check('unauthorised subject', tutorA, 'post', '/tutors/me/courses', 403, draftBody(`${run} X`, S().chemS));
      await check('missing title', tutorA, 'post', '/tutors/me/courses', 400, { subjectId: S().mathS });
      await check('short title', tutorA, 'post', '/tutors/me/courses', 400, { ...draftBody('ab', S().mathS) });
      await check('bad subject id', tutorA, 'post', '/tutors/me/courses', 400, { ...draftBody(`${run} Y`, 'nope') });
      await check('inject status', tutorA, 'post', '/tutors/me/courses', 400, { ...draftBody(`${run} Z`, S().mathS), status: 'PUBLISHED' });
      await check('student creates', studentA, 'post', '/tutors/me/courses', 403, draftBody(`${run} W`, S().mathS));
      await check('anonymous creates', null, 'post', '/tutors/me/courses', 401, draftBody(`${run} V`, S().mathS));
      expect(await prisma.course.count({ where: { title: { startsWith: run } } })).toBe(0);
    });
    it('creates Maths and Physics drafts that persist as DRAFT', async () => {
      const m = (await check('create maths', tutorA, 'post', '/tutors/me/courses', 201, draftBody(`${run} Class 10 Maths`, S().mathS))).body.data;
      math = m.courseId;
      expect(m.status).toBe('DRAFT');
      const p = (await check('create physics', tutorA, 'post', '/tutors/me/courses', 201, draftBody(`${run} Class 10 Physics`, S().physS, true))).body.data;
      // The builder stores the lesson text as its content block, so this course is submittable without any further call.
      expect(await prisma.lessonContentBlock.count({ where: { lesson: { module: { courseId: physics = p.courseId } } } })).toBe(1);
      physics = p.courseId;
      const c = (await check('create chem (B)', tutorB, 'post', '/tutors/me/courses', 201, draftBody(`${run} Chem`, S().chemS))).body.data;
      chem = c.courseId;
      const row = await prisma.course.findUniqueOrThrow({ where: { id: math }, include: { versions: true } });
      expect(row.status).toBe('DRAFT');
      expect(row.versions.map((v) => v.status)).toEqual(['DRAFT']);
      const link = await prisma.tutorSubjectExpertise.count({ where: { courseId: math, tutor: { userId: tutorA.id } } });
      expect(link).toBe(1);
      ({ version: mathVersion, lesson: mathLesson, module: mathModule } = await ids(math));
      ({ version: physicsVersion, lesson: physicsLesson } = await ids(physics));
    });
  });

  describe('2. draft access and editing', () => {
    it('Tutor A reads and edits their own draft; nobody else can', async () => {
      await check('A reads own draft', tutorA, 'get', `/courses/${math}`, 200);
      await check('A lists own versions', tutorA, 'get', `/courses/${math}/versions`, 200);
      await check('A edits own module', tutorA, 'patch', `/modules/${mathModule}`, 200, { title: 'Module 1 (edited)' });
      expect((await prisma.courseModule.findUniqueOrThrow({ where: { id: mathModule } })).title).toBe('Module 1 (edited)');
      await check('B reads A draft', tutorB, 'get', `/courses/${math}`, 403);
      await check('B lists A versions', tutorB, 'get', `/courses/${math}/versions`, 403);
      await check('B edits A module', tutorB, 'patch', `/modules/${mathModule}`, 403, { title: 'hijacked' });
      await check('B edits A lesson', tutorB, 'patch', `/lessons/${mathLesson}`, 403, { title: 'hijacked' });
      await check('B adds module to A', tutorB, 'post', `/courses/${math}/modules`, 403, { title: 'x', sequenceNumber: 9 });
      await check('student reads draft', studentA, 'get', `/courses/${math}`, 403);
      await check('anonymous reads draft', null, 'get', `/courses/${math}`, 403);
      await check('student reads draft content', studentA, 'get', `/courses/${math}/content`, [403, 404]);
      await check('student edits module', studentA, 'patch', `/modules/${mathModule}`, 403, { title: 'x' });
      expect((await prisma.courseModule.findUniqueOrThrow({ where: { id: mathModule } })).title).toBe('Module 1 (edited)');
    });
  });

  describe('3. submission', () => {
    it('refuses to submit a course whose lesson has no content', async () => {
      const r = await check('submit without content', tutorA, 'post', `/tutors/me/courses/${math}/submit`, 400, {});
      expect(r.body.error?.message ?? '').toMatch(/no content/i);
      expect((await prisma.courseVersion.findUniqueOrThrow({ where: { id: mathVersion } })).status).toBe('DRAFT');
    });
    it('blocks other users submitting it', async () => {
      await check('B submits A', tutorB, 'post', `/tutors/me/courses/${math}/submit`, 403, {});
      await check('student submits', studentA, 'post', `/tutors/me/courses/${math}/submit`, 403, {});
      await check('anonymous submits', null, 'post', `/tutors/me/courses/${math}/submit`, 401, {});
      await check('malformed id', tutorA, 'post', '/tutors/me/courses/not-a-uuid/submit', 400, {});
      await check('unknown course', tutorA, 'post', '/tutors/me/courses/00000000-0000-4000-8000-000000000000/submit', 403, {});
    });
    it('submits after content is added; version moves to IN_REVIEW, course stays DRAFT', async () => {
      await check('B adds content to A lesson', tutorB, 'patch', `/lessons/${mathLesson}`, 403, { contentBlocks: [] });
      await check('A adds content', tutorA, 'patch', `/lessons/${mathLesson}`, 200, { contentBlocks: [{ blockType: 'TEXT', title: 'Intro', contentPayload: { text: 'Welcome.' }, sequenceNumber: 1 }] });
      const r = await check('submit', tutorA, 'post', `/tutors/me/courses/${math}/submit`, 200, { notes: 'Ready for review' });
      expect(r.body.data).toMatchObject({ submitted: true, status: 'IN_REVIEW' });
      expect((await prisma.courseVersion.findUniqueOrThrow({ where: { id: mathVersion } })).status).toBe('IN_REVIEW');
      expect((await prisma.course.findUniqueOrThrow({ where: { id: math } })).status).toBe('DRAFT');
    });
    it('a repeated submission is refused and creates no second pending review', async () => {
      await check('repeat submit', tutorA, 'post', `/tutors/me/courses/${math}/submit`, 409, {});
      expect(await prisma.contentPublicationReview.count({ where: { contentId: mathVersion } })).toBe(1);
      expect(await prisma.courseVersion.count({ where: { courseId: math } })).toBe(1);
    });
    it('an in-review version cannot be edited by the tutor', async () => {
      await check('edit lesson while in review', tutorA, 'patch', `/lessons/${mathLesson}`, 409, { title: 'sneaky edit' });
      await check('edit module while in review', tutorA, 'patch', `/modules/${mathModule}`, 409, { title: 'sneaky edit' });
      expect((await prisma.courseLesson.findUniqueOrThrow({ where: { id: mathLesson } })).title).toBe('Lesson 1');
    });
    it('the tutor sees IN_REVIEW; other tutors and students cannot read the review status', async () => {
      const s = (await check('review status', tutorA, 'get', `/tutors/me/courses/${math}/review-status`, 200)).body.data;
      expect(s).toMatchObject({ versionStatus: 'IN_REVIEW', lifecycleStatus: 'IN_REVIEW' });
      await check('B review status', tutorB, 'get', `/tutors/me/courses/${math}/review-status`, 403);
      await check('student review status', studentA, 'get', `/tutors/me/courses/${math}/review-status`, 403);
      await check('anonymous review status', null, 'get', `/tutors/me/courses/${math}/review-status`, 401);
    });
  });

  describe('4. admin review queue, changes, approval', () => {
    it('queue is admin-only and shows the submission', async () => {
      await check('queue anonymous', null, 'get', '/content/reviews?decision=PENDING', 401);
      await check('queue tutor', tutorA, 'get', '/content/reviews?decision=PENDING', 403);
      await check('queue student', studentA, 'get', '/content/reviews?decision=PENDING', 403);
      const q = (await check('queue admin', admin, 'get', '/content/reviews?decision=PENDING', 200)).body.data;
      const mine = q.find((r: { contentId: string }) => r.contentId === mathVersion);
      expect(mine).toBeTruthy();
      expect(mine.submittedBy).toBe(tutorA.id);
      await check('admin course detail', admin, 'get', `/admin/courses/${math}`, 200);
      await check('tutor admin detail', tutorA, 'get', `/admin/courses/${math}`, 403);
      await check('student admin list', studentA, 'get', '/admin/courses', 403);
    });
    it('request changes (reject) returns the version to DRAFT with notes recorded', async () => {
      await check('tutor rejects own', tutorA, 'post', `/content/${mathVersion}/reject`, 403, { reviewNotes: 'x' });
      await check('reject', admin, 'post', `/content/${mathVersion}/reject`, 201, { reviewNotes: 'Please add a learning objective per lesson.' });
      expect((await prisma.courseVersion.findUniqueOrThrow({ where: { id: mathVersion } })).status).toBe('DRAFT');
      const review = await prisma.contentPublicationReview.findFirstOrThrow({ where: { contentId: mathVersion }, orderBy: { submittedAt: 'desc' } });
      expect(review).toMatchObject({ decision: 'REJECTED', reviewNotes: 'Please add a learning objective per lesson.' });
    });
    it('the tutor sees CHANGES_REQUESTED and the reviewer feedback, and nothing internal', async () => {
      const res = await check('review status after changes', tutorA, 'get', `/tutors/me/courses/${math}/review-status`, 200);
      const s = res.body.data;
      expect(s).toMatchObject({ versionStatus: 'DRAFT', lifecycleStatus: 'CHANGES_REQUESTED' });
      expect(s.reviews[0]).toMatchObject({ decision: 'REJECTED', reviewNotes: 'Please add a learning objective per lesson.' });
      expect(JSON.stringify(s)).not.toContain(admin.id);
      await check('B cannot read it', tutorB, 'get', `/tutors/me/courses/${math}/review-status`, 403);
    });
    it('the tutor edits the corrected draft again', async () => {
      await check('edit after changes requested', tutorA, 'patch', `/lessons/${mathLesson}`, 200, { learningObjectives: ['Solve linear equations'] });
    });
    it('tutor resubmits; a second admin approves; approval does not publish', async () => {
      await check('resubmit', tutorA, 'post', `/tutors/me/courses/${math}/submit`, 200, { notes: 'Updated' });
      expect((await call(tutorA, 'get', `/tutors/me/courses/${math}/review-status`)).body.data.lifecycleStatus).toBe('IN_REVIEW');
      await check('tutor approves own', tutorA, 'post', `/content/${mathVersion}/approve`, 403, {});
      await check('student approves', studentA, 'post', `/content/${mathVersion}/approve`, 403, {});
      await check('anonymous approves', null, 'post', `/content/${mathVersion}/approve`, 401, {});
      await check('tutor B approves', tutorB, 'post', `/content/${mathVersion}/approve`, 403, {});
      await check('approve', admin2, 'post', `/content/${mathVersion}/approve`, 201, { reviewNotes: 'Looks good' });
      expect((await prisma.courseVersion.findUniqueOrThrow({ where: { id: mathVersion } })).status).toBe('APPROVED');
      expect((await prisma.course.findUniqueOrThrow({ where: { id: math } })).status).toBe('DRAFT');
      expect(await prisma.contentPublicationReview.count({ where: { contentId: mathVersion, decision: 'APPROVED', reviewedBy: admin2.id } })).toBe(1);
    });
    it('invalid transitions are refused', async () => {
      await check('approve twice', admin2, 'post', `/content/${mathVersion}/approve`, 404, {});
      await check('reject after approve', admin2, 'post', `/content/${mathVersion}/reject`, 404, {});
      await check('approve unknown', admin2, 'post', '/content/00000000-0000-4000-8000-000000000000/approve', 404, {});
      await check('resubmit an APPROVED version', tutorA, 'post', `/tutors/me/courses/${math}/submit`, 409, {});
      await check('edit an APPROVED version', tutorA, 'patch', `/lessons/${mathLesson}`, 409, { title: 'swap after approval' });
      expect((await call(tutorA, 'get', `/tutors/me/courses/${math}/review-status`)).body.data.lifecycleStatus).toBe('APPROVED');
    });
  });

  describe('5. approved but unpublished is invisible to students', () => {
    it('does not appear in discovery or access routes', async () => {
      expect(await catalogueIds(studentA)).not.toContain(math);
      expect(await catalogueIds(null)).not.toContain(math);
      await check('student detail', studentA, 'get', `/courses/${math}`, 403);
      await check('student content', studentA, 'get', `/courses/${math}/content`, [403, 404]);
      await check('student versions', studentA, 'get', `/courses/${math}/versions`, 403);
      const r = await probe('student enrols in unpublished course', studentC, 'post', '/enrolments/courses', [400, 403, 404, 409], { courseId: math });
      const enrolled = await prisma.studentCourseEnrolment.count({ where: { courseId: math, studentId: studentC.id } });
      log.push({ kind: 'probe', name: 'no enrolment row for unpublished course', method: 'DB', path: 'student_course_enrolments', expected: '0', actual: enrolled, result: enrolled === 0 ? 'PASS' : 'FAIL', note: `enrol status ${r.status}` });
      // Remove only the row this probe may have created so later enrolment checks are clean.
      await prisma.studentCourseEnrolment.deleteMany({ where: { courseId: math, studentId: studentC.id } });
    });
  });

  describe('6. publication is a separate admin action', () => {
    it('tutors and students cannot publish, unpublish, archive or change status', async () => {
      for (const [who, u, code] of [['tutor A', tutorA, 403], ['tutor B', tutorB, 403], ['student', studentA, 403], ['anonymous', null, 401]] as [string, User | null, number][]) {
        await check(`${who} publishes`, u, 'post', `/admin/courses/${math}/publish`, code, {});
        await check(`${who} publishes version`, u, 'post', `/courses/${math}/versions/${mathVersion}/publish`, code, {});
        await check(`${who} unpublishes`, u, 'post', `/admin/courses/${math}/unpublish`, code, {});
        await check(`${who} archives`, u, 'post', `/admin/courses/${math}/archive`, code, {});
        await check(`${who} PUT course`, u, 'put', `/admin/courses/${math}`, code, { title: 'x' });
      }
      expect((await prisma.course.findUniqueOrThrow({ where: { id: math } })).status).toBe('DRAFT');
    });
    it('a submitted-but-unapproved course cannot be published (publishing never approves)', async () => {
      await check('submit (Physics)', tutorA, 'post', `/tutors/me/courses/${physics}/submit`, 200, {});
      await check('publish unapproved (Physics)', admin, 'post', `/admin/courses/${physics}/publish`, 409);
      expect((await prisma.course.findUniqueOrThrow({ where: { id: physics } })).status).toBe('DRAFT');
      expect(await prisma.contentPublicationReview.count({ where: { contentId: physicsVersion, decision: 'IN_REVIEW' } })).toBe(1);
    });
    it('the version-level publish endpoint also requires approval', async () => {
      const v = (await ids(chem)).version;
      await check('publish unapproved version (Chem)', admin, 'post', `/courses/${chem}/versions/${v}/publish`, 409, {});
      const [c, ver] = [await prisma.course.findUniqueOrThrow({ where: { id: chem } }), await prisma.courseVersion.findUniqueOrThrow({ where: { id: v } })];
      expect([c.status, ver.status]).toEqual(['DRAFT', 'DRAFT']);
    });
    it('admin publishes the approved course', async () => {
      await check('publish', admin, 'post', `/admin/courses/${math}/publish`, [200, 201]);
      const c = await prisma.course.findUniqueOrThrow({ where: { id: math }, include: { versions: true } });
      expect(c.status).toBe('PUBLISHED');
      expect(c.versions[0]).toMatchObject({ status: 'PUBLISHED' });
      expect(c.versions[0].publishedAt).not.toBeNull();
      await check('publish again', admin, 'post', `/admin/courses/${math}/publish`, 409);
    });
    it('approval and publication are recorded in the audit trail', async () => {
      const logs = (await check('audit logs', admin, 'get', `/content/audit-logs?entityId=${mathVersion}`, 200)).body.data as { actionType: string; actorUserId: string }[];
      const actions = logs.map((l) => l.actionType);
      for (const a of ['SUBMIT_CONTENT_REVIEW', 'REJECT_CONTENT', 'APPROVE_CONTENT']) expect(actions).toContain(a);
      const courseLogs = await prisma.contentAuditLog.findMany({ where: { entityId: math } });
      const publish = courseLogs.find((l) => l.actionType === 'COURSE_PUBLISHED');
      log.push({ kind: 'probe', name: 'COURSE_PUBLISHED audit entry by the admin', method: 'DB', path: 'content_audit_logs', expected: admin.id, actual: 0, result: publish?.actorUserId === admin.id ? 'PASS' : 'FAIL' });
      await check('tutor reads audit', tutorA, 'get', `/content/audit-logs?entityId=${math}`, 403);
    });
  });

  describe('7. students: published course only', () => {
    it('Student A discovers, opens and enrols; Student C cannot reach lesson content without enrolment', async () => {
      for (const s of [studentA, studentB, studentC]) {
        expect(await catalogueIds(s)).toContain(math);
        await check('detail', s, 'get', `/courses/${math}`, 200);
      }
      expect(await catalogueIds(studentA)).not.toContain(physics);
      expect(await catalogueIds(studentA)).not.toContain(chem);
      await check('A enrols', studentA, 'post', '/enrolments/courses', 201, { courseId: math });
      await check('B enrols', studentB, 'post', '/enrolments/courses', 201, { courseId: math });
      const a = (await check('A content', studentA, 'get', `/courses/${math}/content`, 200)).body.data;
      const text = (u: object) => JSON.stringify(u);
      expect(text(a)).toContain('Welcome.');
      const c = (await check('C content (not enrolled)', studentC, 'get', `/courses/${math}/content`, 200)).body.data;
      log.push({ kind: 'probe', name: 'non-enrolled student does not receive lesson body', method: 'GET', path: '/courses/:id/content', expected: 'absent', actual: 200, result: text(c).includes('Welcome.') ? 'FAIL' : 'PASS', note: 'searched for the lesson text in the response' });
      await check('student cannot see other drafts', studentA, 'get', `/courses/${physics}`, 403);
      await check('student cannot see foreign draft', studentA, 'get', `/courses/${chem}`, 403);
    });
    it('Tutor A cannot republish or edit the published version; Tutor B cannot touch it', async () => {
      await check('A edits published lesson', tutorA, 'patch', `/lessons/${mathLesson}`, 409, { title: 'post-publish edit' });
      await check('A re-submits published', tutorA, 'post', `/tutors/me/courses/${math}/submit`, 409, {});
      await check('B edits published module', tutorB, 'patch', `/modules/${mathModule}`, 403, { title: 'x' });
    });
  });

  describe('8. persistence', () => {
    it('survives an application restart', async () => {
      await app.close();
      app = await boot();
      prisma = app.get((await import('../../../database/prisma.service')).PrismaService);
      expect(await catalogueIds(studentA)).toContain(math);
      expect((await prisma.course.findUniqueOrThrow({ where: { id: math } })).status).toBe('PUBLISHED');
      expect(await prisma.contentPublicationReview.count({ where: { contentId: mathVersion } })).toBeGreaterThanOrEqual(2);
    });
  });
});
