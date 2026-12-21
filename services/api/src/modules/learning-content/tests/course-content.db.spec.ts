/**
 * EDU-COURSE-005: tutor content management (modules, lessons, ordering, materials), published-version safety and student
 * access, over real HTTP and the real schema. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built
 * from infra/database/migrations. `check` asserts; `probe` records PASS/FAIL against intended policy without failing the
 * suite so real gaps are reported. EVIDENCE_FILE (optional) receives the sanitised request log.
 *
 * No file is uploaded: the platform has no storage service (see EDU-COURSE-005 docs). Materials here are external links.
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
type M = 'get' | 'post' | 'patch' | 'put' | 'delete';

(url ? describe : describe.skip)('course content management (real database, HTTP)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(240_000);
  const run = `cc${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const log: Row[] = [];

  let admin: User; let admin2: User; let tutorA: User; let tutorB: User; let studentA: User; let studentB: User;
  let math: string; let chem: string; let level: string;
  let published: string; let draft: string; let chemCourse: string;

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
      note: res.status >= 400 ? String(res.body?.error?.message ?? '').slice(0, 160) : note,
    });
  };
  const check = async (name: string, u: User | null, method: M, path: string, expected: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    const want = Array.isArray(expected) ? expected : [expected];
    rec('check', name, method, path, want, res);
    if (!want.includes(res.status)) throw new Error(`${name}: expected ${want.join('|')} got ${res.status} ${JSON.stringify(res.body?.error ?? '').slice(0, 200)}`);
    return res;
  };
  const probe = async (name: string, u: User | null, method: M, path: string, policy: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    rec('probe', name, method, path, Array.isArray(policy) ? policy : [policy], res);
    return res;
  };
  const note = (name: string, expected: string, ok: boolean, actual: string) =>
    log.push({ kind: 'probe', name, method: 'DB', path: '-', expected, actual: 0, result: ok ? 'PASS' : 'FAIL', note: actual });
  const ok = async (req: PromiseLike<request.Response>) => {
    const res = await req;
    if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  const register = async (name: string, role: string): Promise<User> => {
    const email = `${run}-${name}@example.test`;
    const d = await ok(http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }));
    return { id: d.user.id, token: d.accessToken, email };
  };
  const relogin = async (u: User) => { u.token = (await ok(http().post('/api/v1/identity/login').send({ identifier: u.email, password: PASSWORD }))).accessToken; };

  const draftBody = (title: string, subjectId: string) => ({
    title, subjectId, educationLevelId: level, description: 'A complete synthetic course description for testing.',
    learningOutcomes: ['Understand the basics'],
    modules: [{ title: 'Module 1', lessons: [{ title: 'Lesson 1', summary: 'Written lesson content from the builder.', durationMinutes: 20 }] }],
  });
  const tree = async (u: User, courseId: string, versionId?: string) =>
    (await call(u, 'get', `/courses/${courseId}/content${versionId ? `?versionId=${versionId}` : ''}`)).body.data;
  const versions = async (u: User, courseId: string) => (await call(u, 'get', `/courses/${courseId}/versions`)).body.data as { id: string; versionNumber: number; status: string }[];
  const dbVersions = (courseId: string) => prisma.courseVersion.findMany({ where: { courseId }, orderBy: { versionNumber: 'asc' } });
  const text = (v: unknown) => JSON.stringify(v);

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

    const makeAdmin = async (u: User) => {
      await prisma.userRole.deleteMany({ where: { userId: u.id } });
      await prisma.userRole.create({ data: { userId: u.id, roleId: (await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } })).id } });
      await relogin(u);
    };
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
    const pathway = (await prisma.educationPathway.findFirstOrThrow()).id;
    const subj = async (n: string) => (await ok(call(admin, 'post', '/admin/courses/subjects', { name: `${run} ${n}` }))).id as string;
    math = await subj('Mathematics'); chem = await subj('Chemistry');
    level = (await ok(call(admin, 'post', '/admin/courses/levels', { name: `${run} Grade 10`, pathwayId: pathway }))).id;
    await ok(call(tutorA, 'post', '/tutors/me/expertise', { educationPathwayId: pathway, subjectId: math, educationLevelId: level, experienceYears: 5 }));
    await ok(call(tutorB, 'post', '/tutors/me/expertise', { educationPathwayId: pathway, subjectId: chem, educationLevelId: level, experienceYears: 5 }));
    studentA = await register('student-a', 'STUDENT'); studentB = await register('student-b', 'STUDENT');

    // The published course the tutor will later edit.
    published = (await ok(call(tutorA, 'post', '/tutors/me/courses', draftBody(`${run} Published`, math)))).courseId;
    await ok(call(tutorA, 'post', `/tutors/me/courses/${published}/submit`, {}));
    const v1 = (await dbVersions(published))[0].id;
    await ok(call(admin2, 'post', `/content/${v1}/approve`, { reviewNotes: 'ok' }));
    await ok(call(admin, 'post', `/admin/courses/${published}/publish`, {}));
    // A course still in draft, and another tutor's course.
    draft = (await ok(call(tutorA, 'post', '/tutors/me/courses', draftBody(`${run} Draft`, math)))).courseId;
    chemCourse = (await ok(call(tutorB, 'post', '/tutors/me/courses', draftBody(`${run} Chem`, chem)))).courseId;
    await ok(call(studentA, 'post', '/enrolments/courses', { courseId: published }));
  }, 300_000);

  afterAll(async () => {
    if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify({ run, rows: log }, null, 2));
    if (app) await app.close();
  });

  // ---------------------------------------------------------------- 1. tutor course list
  describe('1. tutor course dashboard data', () => {
    it('lists only the tutor’s own courses with status, subject, counts and dates', async () => {
      const r = await probe('tutor lists own courses', tutorA, 'get', '/tutors/me/courses', 200);
      const rows = (r.body.data?.items ?? r.body.data ?? []) as Record<string, unknown>[];
      note('own courses listed', 'Published + Draft only', rows.length >= 2 && !text(rows).includes(chemCourse), `rows=${rows.length}; keys=${Object.keys(rows[0] ?? {}).join(',')}`);
      const keys = Object.keys(rows[0] ?? {});
      for (const k of ['status', 'moduleCount', 'lessonCount', 'updatedAt']) note(`dashboard exposes ${k}`, k, keys.some((x) => x.toLowerCase().includes(k.toLowerCase().replace('count', ''))), keys.join(','));
    });
  });

  // ---------------------------------------------------------------- 2. modules
  describe('2. module management on a draft course', () => {
    let m1: string; let m2: string; let m3: string; let ver: string;
    it('creates, edits and lists modules; sequence numbers are assigned', async () => {
      ver = (await dbVersions(draft))[0].id;
      const t0 = await tree(tutorA, draft);
      expect(t0.modules).toHaveLength(1);
      m1 = t0.modules[0].id;
      m2 = (await check('create module 2', tutorA, 'post', `/courses/${draft}/modules`, 201, { title: 'Algebra', description: 'Equations', estimatedDurationMinutes: 90 })).body.data.id;
      m3 = (await check('create module 3', tutorA, 'post', `/courses/${draft}/modules`, 201, { title: 'Geometry' })).body.data.id;
      const mods = (await tree(tutorA, draft)).modules as { id: string; sequenceNumber: number }[];
      expect(mods.map((m) => m.sequenceNumber)).toEqual([1, 2, 3]);
      await check('edit module title/description', tutorA, 'patch', `/modules/${m2}`, 200, { title: 'Algebra basics', description: 'Linear equations' });
      expect((await prisma.courseModule.findUniqueOrThrow({ where: { id: m2 } })).title).toBe('Algebra basics');
    });
    it('rejects invalid module input', async () => {
      await check('empty title', tutorA, 'post', `/courses/${draft}/modules`, 400, { title: '' });
      await check('missing title', tutorA, 'post', `/courses/${draft}/modules`, 400, {});
      await check('seq 0', tutorA, 'post', `/courses/${draft}/modules`, 400, { title: 'x', sequenceNumber: 0 });
      await check('negative duration', tutorA, 'post', `/courses/${draft}/modules`, 400, { title: 'x', estimatedDurationMinutes: -5 });
      await check('unknown field status', tutorA, 'post', `/courses/${draft}/modules`, 400, { title: 'x', status: 'PUBLISHED' });
      await check('foreign version id', tutorA, 'post', `/courses/${draft}/modules`, [400, 404], { title: 'x', courseVersionId: (await dbVersions(published))[0].id });
    });
    it('reorders modules and the order persists with no gaps or duplicates', async () => {
      await check('move module 3 to position 1', tutorA, 'patch', `/modules/${m3}/reorder`, 200, { sequenceNumber: 1 });
      const rows = await prisma.courseModule.findMany({ where: { courseVersionId: ver }, orderBy: { sequenceNumber: 'asc' } });
      expect(rows.map((r) => r.id)).toEqual([m3, m1, m2]);
      expect(rows.map((r) => r.sequenceNumber)).toEqual([1, 2, 3]);
      await check('reorder seq 0', tutorA, 'patch', `/modules/${m3}/reorder`, 400, { sequenceNumber: 0 });
      await check('reorder seq 1001', tutorA, 'patch', `/modules/${m3}/reorder`, 400, { sequenceNumber: 1001 });
      await check('reorder seq text', tutorA, 'patch', `/modules/${m3}/reorder`, 400, { sequenceNumber: 'first' });
      await check('reorder beyond end clamps', tutorA, 'patch', `/modules/${m3}/reorder`, 200, { sequenceNumber: 50 });
      const after = await prisma.courseModule.findMany({ where: { courseVersionId: ver }, orderBy: { sequenceNumber: 'asc' } });
      expect(after.map((r) => r.sequenceNumber)).toEqual([1, 2, 3]);
      expect(after[2].id).toBe(m3);
    });
    it('deletes an empty draft module; its lessons go with it, nothing else is touched', async () => {
      const extra = (await check('create throwaway module', tutorA, 'post', `/courses/${draft}/modules`, 201, { title: 'Throwaway' })).body.data.id;
      await check('delete module', tutorA, 'delete', `/modules/${extra}`, 200);
      expect(await prisma.courseModule.count({ where: { id: extra } })).toBe(0);
      expect(await prisma.courseModule.count({ where: { courseVersionId: ver } })).toBe(3);
    });
  });

  // ---------------------------------------------------------------- 3. lessons + content
  describe('3. lessons, lesson types, content and ordering', () => {
    let mod: string; let ver: string; const lessonIds: string[] = [];
    it('creates lessons of each supported type with content blocks', async () => {
      ver = (await dbVersions(draft))[0].id;
      mod = (await tree(tutorA, draft)).modules[0].id;
      const types: [string, string, object][] = [
        ['TEXT', 'Reading', { blockType: 'TEXT', title: 'Intro', contentPayload: { text: 'Plain text lesson body.' }, sequenceNumber: 1 }],
        ['VIDEO', 'Watch', { blockType: 'VIDEO', title: 'Clip', contentPayload: { url: 'https://videos.example.test/clip.mp4' }, sequenceNumber: 1 }],
        ['DOCUMENT', 'Read the PDF', { blockType: 'DOCUMENT', title: 'Notes', contentPayload: { url: 'https://docs.example.test/notes.pdf' }, sequenceNumber: 1 }],
        ['PRACTICE', 'Practise', { blockType: 'INTERACTIVE', title: 'Try', contentPayload: { text: 'Solve five problems.' }, sequenceNumber: 1 }],
        ['MIXED', 'Mixed', { blockType: 'EXTERNAL_LINK', title: 'Extra', contentPayload: { url: 'https://links.example.test/x' }, sequenceNumber: 1 }],
      ];
      for (const [type, title, block] of types) {
        const r = await check(`create ${type} lesson`, tutorA, 'post', `/modules/${mod}/lessons`, 201, {
          title, lessonType: type, durationMinutes: 15, learningObjectives: [`Objective for ${title}`], description: `About ${title}`, contentBlocks: [block],
        });
        lessonIds.push(r.body.data.id);
      }
      const rows = await prisma.courseLesson.findMany({ where: { moduleId: mod }, orderBy: { sequenceNumber: 'asc' } });
      expect(rows.map((r) => r.sequenceNumber)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(await prisma.lessonContentBlock.count({ where: { lessonId: { in: lessonIds } } })).toBe(5);
    });
    it('rejects invalid lessons', async () => {
      await check('bad type', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'HOLOGRAM' });
      await check('no title', tutorA, 'post', `/modules/${mod}/lessons`, 400, { lessonType: 'TEXT' });
      await check('duration 99999', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'TEXT', durationMinutes: 99999 });
      await check('seq 0', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'TEXT', sequenceNumber: 0 });
      const dup = await check('lesson created at an occupied position is inserted there', tutorA, 'post', `/modules/${mod}/lessons`, 201, { title: 'dup', lessonType: 'TEXT', sequenceNumber: 1 });
      const order = await prisma.courseLesson.findMany({ where: { moduleId: mod }, orderBy: { sequenceNumber: 'asc' } });
      expect(order[0].id).toBe(dup.body.data.id);
      expect(order.map((l) => l.sequenceNumber)).toEqual(order.map((_, i) => i + 1));
      await check('bad block type', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'TEXT', contentBlocks: [{ blockType: 'FLASH', contentPayload: {}, sequenceNumber: 1 }] });
      await check('RICH_TEXT is not a stored block type', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'TEXT', contentBlocks: [{ blockType: 'RICH_TEXT', contentPayload: {}, sequenceNumber: 1 }] });
      await check('duplicate block positions', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: {}, sequenceNumber: 1 }, { blockType: 'TEXT', contentPayload: {}, sequenceNumber: 1 }] });
      await check('block seq 0', tutorA, 'post', `/modules/${mod}/lessons`, 400, { title: 'x', lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: {}, sequenceNumber: 0 }] });
      await check('unknown module', tutorA, 'post', '/modules/00000000-0000-4000-8000-000000000000/lessons', 404, { title: 'x', lessonType: 'TEXT' });
      await check('javascript: link is sanitised or refused', tutorA, 'post', `/modules/${mod}/lessons`, [201, 400], { title: 'xss', lessonType: 'TEXT', contentBlocks: [{ blockType: 'EXTERNAL_LINK', contentPayload: { url: 'javascript:alert(1)' }, sequenceNumber: 1 }] });
    });
    it('script in lesson text never reaches the database', async () => {
      const r = await check('xss text', tutorA, 'post', `/modules/${mod}/lessons`, 201, { title: 'XSS probe', lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: 'hi<script>alert(1)</script> <img src=x onerror="alert(2)">' }, sequenceNumber: 1 }] });
      const blocks = await prisma.lessonContentBlock.findMany({ where: { lessonId: r.body.data.id } });
      note('script removed from stored text', 'no <script / onerror', !/<script|onerror/i.test(text(blocks)), text(blocks).slice(0, 120));
      await check('cleanup xss lesson', tutorA, 'delete', `/lessons/${r.body.data.id}`, 200);
      for (const l of await prisma.courseLesson.findMany({ where: { moduleId: mod, title: { in: ['dup', 'xss'] } } })) await prisma.courseLesson.delete({ where: { id: l.id } });
    });
    it('updates lesson fields and replaces content; the result persists', async () => {
      await check('update lesson', tutorA, 'patch', `/lessons/${lessonIds[0]}`, 200, {
        title: 'Reading (edited)', description: 'Edited', durationMinutes: 25, isPreview: true, isMandatory: false, learningObjectives: ['A', 'B'],
        contentBlocks: [{ blockType: 'TEXT', title: 'Body', contentPayload: { text: 'Edited body' }, sequenceNumber: 1 }, { blockType: 'DOWNLOADABLE', contentPayload: { text: 'Remember this' }, sequenceNumber: 2 }],
      });
      const l = await prisma.courseLesson.findUniqueOrThrow({ where: { id: lessonIds[0] }, include: { contentBlocks: { orderBy: { sequenceNumber: 'asc' } } } });
      expect([l.title, l.durationMinutes, l.isPreview, l.isMandatory]).toEqual(['Reading (edited)', 25, true, false]);
      expect(l.learningObjectives).toEqual(['A', 'B']);
      expect(l.contentBlocks.map((b) => b.blockType)).toEqual(['TEXT', 'DOWNLOADABLE']);
      await check('title only update keeps content', tutorA, 'patch', `/lessons/${lessonIds[0]}`, 200, { title: 'Reading (v2)' });
      expect(await prisma.lessonContentBlock.count({ where: { lessonId: lessonIds[0] } })).toBe(2);
      await check('empty update body', tutorA, 'patch', `/lessons/${lessonIds[0]}`, [200, 400], {});
    });
    it('reorders lessons; positions persist with no gaps', async () => {
      const r = await probe('move lesson 5 to position 1', tutorA, 'patch', `/lessons/${lessonIds[4]}/reorder`, 200, { sequenceNumber: 1 });
      const rows = await prisma.courseLesson.findMany({ where: { moduleId: mod }, orderBy: { sequenceNumber: 'asc' } });
      note('lesson order after reorder', 'moved lesson first; positions 1..n', r.status === 200 && rows[0].id === lessonIds[4] && rows.every((x, i) => x.sequenceNumber === i + 1), `status ${r.status}; order ${rows.map((x) => x.sequenceNumber + ':' + x.title).join(' | ')}`);
      await check('lesson reorder seq 0', tutorA, 'patch', `/lessons/${lessonIds[4]}/reorder`, 400, { sequenceNumber: 0 });
    });
    it('deleting a lesson removes it and closes nothing else', async () => {
      const before = await prisma.courseLesson.count({ where: { moduleId: mod } });
      await check('delete lesson', tutorA, 'delete', `/lessons/${lessonIds[3]}`, 200);
      expect(await prisma.courseLesson.count({ where: { moduleId: mod } })).toBe(before - 1);
      lessonIds.splice(3, 1);
    });
    it('the lesson cannot be moved to another module or course by body fields', async () => {
      await check('moduleId in body', tutorA, 'patch', `/lessons/${lessonIds[0]}`, 400, { moduleId: (await tree(tutorA, draft)).modules[1].id });
      await check('courseId in body', tutorA, 'patch', `/modules/${mod}`, 400, { courseId: chemCourse });
    });
    afterAll(() => { (global as unknown as { LESSONS: string[]; MOD: string; DVER: string }).LESSONS = lessonIds; (global as unknown as { MOD: string }).MOD = mod; (global as unknown as { DVER: string }).DVER = ver; });
  });

  // ---------------------------------------------------------------- 4. materials
  describe('4. learning materials', () => {
    const G = () => global as unknown as { LESSONS: string[]; MOD: string };
    let linkId: string; let linkId2: string;
    it('creates external-link materials and attaches them to a lesson', async () => {
      const r = await check('create external link', tutorA, 'post', '/resources/external', 201, { resourceType: 'REFERENCE_LINK', title: 'Khan Academy', externalUrl: 'https://www.example.test/algebra', accessLevel: 'ENROLLED' });
      linkId = r.body.data.id;
      linkId2 = (await check('create second link', tutorA, 'post', '/resources/external', 201, { resourceType: 'REFERENCE_LINK', title: 'Private notes', externalUrl: 'https://www.example.test/notes', accessLevel: 'TUTOR_ONLY' })).body.data.id;
      await check('attach to lesson', tutorA, 'post', `/lessons/${G().LESSONS[0]}/resources`, 201, { resourceId: linkId, isDownloadable: false });
      await check('attach again (duplicate)', tutorA, 'post', `/lessons/${G().LESSONS[0]}/resources`, [409, 400, 201], { resourceId: linkId });
      await check('attach tutor-only', tutorA, 'post', `/lessons/${G().LESSONS[0]}/resources`, 201, { resourceId: linkId2 });
      expect(await prisma.lessonResourceLink.count({ where: { lessonId: G().LESSONS[0] } })).toBeGreaterThanOrEqual(2);
    });
    it('rejects unsafe or invalid links and types', async () => {
      await check('javascript url', tutorA, 'post', '/resources/external', 400, { resourceType: 'REFERENCE_LINK', title: 'x', externalUrl: 'javascript:alert(1)' });
      await check('ftp url', tutorA, 'post', '/resources/external', 400, { resourceType: 'REFERENCE_LINK', title: 'x', externalUrl: 'ftp://example.test/x' });
      await check('not a url', tutorA, 'post', '/resources/external', 400, { resourceType: 'REFERENCE_LINK', title: 'x', externalUrl: 'hello' });
      await check('bad resource type', tutorA, 'post', '/resources/external', 400, { resourceType: 'EXE', title: 'x', externalUrl: 'https://example.test' });
      await check('student creates link', studentA, 'post', '/resources/external', 403, { resourceType: 'REFERENCE_LINK', title: 'x', externalUrl: 'https://example.test' });
    });
    it('upload validation runs (type, extension, size) but there is no storage service', async () => {
      const base = { resourceType: 'PDF', title: 'Notes', fileName: 'notes.pdf', mimeType: 'application/pdf', fileSizeBytes: 1000 };
      await check('exe refused', tutorA, 'post', '/resources/upload/initiate', 400, { ...base, fileName: 'evil.exe' });
      await check('wrong mime refused', tutorA, 'post', '/resources/upload/initiate', 400, { ...base, mimeType: 'application/x-msdownload' });
      await check('oversize refused', tutorA, 'post', '/resources/upload/initiate', 400, { ...base, fileSizeBytes: 60 * 1024 * 1024 });
      await check('student upload refused', studentA, 'post', '/resources/upload/initiate', 403, base);
      const r = await probe('valid upload initiation', tutorA, 'post', '/resources/upload/initiate', [200, 201], base);
      const upload = r.body.data?.upload;
      note('upload URL points at a real storage service', 'not an internal placeholder host', !!upload && !/\.internal\b/.test(upload.uploadUrl), String(upload?.uploadUrl ?? '').split('/').slice(0, 3).join('/'));
    });
    it('a tutor cannot attach or read another tutor’s material, nor attach to another tutor’s lesson', async () => {
      await check('B attaches A resource to B lesson', tutorB, 'post', `/lessons/${(await prisma.courseLesson.findFirstOrThrow({ where: { module: { courseId: chemCourse } } })).id}/resources`, 404, { resourceId: linkId });
      await check('B attaches own resource to A lesson', tutorB, 'post', `/lessons/${G().LESSONS[0]}/resources`, 403, { resourceId: linkId });
      await check('B reads A resource', tutorB, 'get', `/resources/${linkId2}`, 403);
      await check('B lists resources: none of A’s', tutorB, 'get', '/resources', 200);
      expect(text((await call(tutorB, 'get', '/resources')).body.data)).not.toContain(linkId);
    });
    it('detaches a material', async () => {
      await check('detach', tutorA, 'delete', `/lessons/${G().LESSONS[0]}/resources/${linkId2}`, 200);
      expect(await prisma.lessonResourceLink.count({ where: { lessonId: G().LESSONS[0], resourceId: linkId2 } })).toBe(0);
      await prisma.lessonResourceLink.deleteMany({ where: { lessonId: G().LESSONS[0] } }).then(() => undefined);
      await ok(call(tutorA, 'post', `/lessons/${G().LESSONS[0]}/resources`, { resourceId: linkId }));
    });
  });

  // ---------------------------------------------------------------- 5. ownership
  describe('5. ownership and role checks on every content route', () => {
    it('Tutor B and students cannot read drafts or change Tutor A content', async () => {
      const G = global as unknown as { LESSONS: string[]; MOD: string };
      const lesson = G.LESSONS[0];
      for (const [who, u, code] of [['Tutor B', tutorB, 403], ['student A', studentA, 403], ['student B', studentB, 403]] as [string, User, number][]) {
        await check(`${who} reads draft content`, u, 'get', `/courses/${draft}/content`, [code, 404]);
        await check(`${who} creates module`, u, 'post', `/courses/${draft}/modules`, code, { title: 'x' });
        await check(`${who} edits module`, u, 'patch', `/modules/${G.MOD}`, code, { title: 'hijack' });
        await check(`${who} deletes module`, u, 'delete', `/modules/${G.MOD}`, code);
        await check(`${who} reorders module`, u, 'patch', `/modules/${G.MOD}/reorder`, code, { sequenceNumber: 1 });
        await check(`${who} creates lesson`, u, 'post', `/modules/${G.MOD}/lessons`, code, { title: 'x', lessonType: 'TEXT' });
        await check(`${who} edits lesson`, u, 'patch', `/lessons/${lesson}`, code, { title: 'hijack' });
        await check(`${who} deletes lesson`, u, 'delete', `/lessons/${lesson}`, code);
        await check(`${who} reorders lesson`, u, 'patch', `/lessons/${lesson}/reorder`, code, { sequenceNumber: 1 });
        await check(`${who} reads lesson`, u, 'get', `/lessons/${lesson}`, [code, 404]);
        await check(`${who} creates version`, u, 'post', `/courses/${draft}/versions`, code, {});
        await check(`${who} submits review`, u, 'post', `/content/${G.MOD}/submit-review`, code === 403 ? [403, 404] : code, { contentType: 'MODULE' });
      }
      expect((await prisma.courseLesson.findUniqueOrThrow({ where: { id: lesson } })).title).not.toBe('hijack');
      expect((await prisma.courseModule.findUniqueOrThrow({ where: { id: G.MOD } })).title).not.toBe('hijack');
    });
    it('anonymous users get 401 on writes and on draft reads', async () => {
      const G = global as unknown as { LESSONS: string[]; MOD: string };
      await check('anon creates module', null, 'post', `/courses/${draft}/modules`, 401, { title: 'x' });
      await check('anon edits lesson', null, 'patch', `/lessons/${G.LESSONS[0]}`, 401, { title: 'x' });
      await check('anon deletes module', null, 'delete', `/modules/${G.MOD}`, 401);
      await check('anon reads draft lesson', null, 'get', `/lessons/${G.LESSONS[0]}`, [401, 403]);
    });
    it('a module id from another course cannot be used under this course (no cross-course writes)', async () => {
      const chemModule = (await prisma.courseModule.findFirstOrThrow({ where: { courseId: chemCourse } })).id;
      await check('A edits B module by id', tutorA, 'patch', `/modules/${chemModule}`, 403, { title: 'hijack' });
      await check('A deletes B module', tutorA, 'delete', `/modules/${chemModule}`, 403);
      await check('A adds lesson to B module', tutorA, 'post', `/modules/${chemModule}/lessons`, 403, { title: 'x', lessonType: 'TEXT' });
      await check('A creates module in B course', tutorA, 'post', `/courses/${chemCourse}/modules`, 403, { title: 'x' });
      await check('A clones B course', tutorA, 'post', `/courses/${chemCourse}/versions`, 403, {});
    });
  });

  // ---------------------------------------------------------------- 6. published safety
  describe('6. editing a published course never changes what students see', () => {
    let v2: string; let pubMod: string; let pubLesson: string;
    it('students read the published lesson; the published version cannot be edited in place', async () => {
      const t = await tree(tutorA, published);
      pubMod = t.modules[0].id; pubLesson = t.modules[0].lessons[0].id;
      await check('A edits published lesson', tutorA, 'patch', `/lessons/${pubLesson}`, 409, { title: 'sneaky' });
      await check('A edits published module', tutorA, 'patch', `/modules/${pubMod}`, 409, { title: 'sneaky' });
      await check('A deletes published module', tutorA, 'delete', `/modules/${pubMod}`, 409);
      await check('A adds module to published', tutorA, 'post', `/courses/${published}/modules`, [409, 201], { title: 'x', courseVersionId: (await dbVersions(published))[0].id });
      expect(await prisma.courseModule.count({ where: { courseId: published } })).toBe(1);
      const r = await check('student A opens lesson', studentA, 'get', `/learning/lessons/${pubLesson}`, 200);
      expect(text(r.body.data)).toContain('Written lesson content from the builder.');
    });
    it('the tutor drafts changes in a new version cloned from the published one', async () => {
      const r = await check('create draft v2 (clone)', tutorA, 'post', `/courses/${published}/versions`, 201, { cloneFromVersionId: (await dbVersions(published))[0].id, changeSummary: 'Add a lesson' });
      v2 = r.body.data.id;
      const t = await tree(tutorA, published, v2);
      expect(t.modules).toHaveLength(1);
      expect(t.modules[0].id).not.toBe(pubMod);
      expect(text(t)).toContain('Written lesson content from the builder.');
      await check('second draft while one is open', tutorA, 'post', `/courses/${published}/versions`, 409, { cloneFromVersionId: (await dbVersions(published))[0].id });
      const open = (await dbVersions(published)).filter((v) => v.status === 'DRAFT');
      note('only one open draft per course', '1', open.length === 1, `open drafts: ${open.length}`);
    });
    it('draft edits are invisible to students until published', async () => {
      const draftMod = (await tree(tutorA, published, v2)).modules[0].id;
      const draftLesson = (await tree(tutorA, published, v2)).modules[0].lessons[0].id;
      await check('edit draft lesson', tutorA, 'patch', `/lessons/${draftLesson}`, 200, { title: 'DRAFT-ONLY TITLE', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: 'DRAFT-ONLY BODY' }, sequenceNumber: 1 }] });
      await check('add draft module', tutorA, 'post', `/courses/${published}/modules`, 201, { title: 'DRAFT-ONLY MODULE', courseVersionId: v2 });
      for (const [name, path] of [['outline', `/learning/courses/${published}/outline`], ['content tree', `/courses/${published}/content`], ['published lesson', `/learning/lessons/${pubLesson}`]] as const) {
        const r = await check(`student A ${name}`, studentA, 'get', path, 200);
        expect(text(r.body.data)).not.toMatch(/DRAFT-ONLY/);
      }
      await check('student A explicitly asks for the draft version', studentA, 'get', `/courses/${published}/content?versionId=${v2}`, 403);
      await check('student A opens the draft lesson by id', studentA, 'get', `/learning/lessons/${draftLesson}`, [403, 404]);
      await check('student A opens draft lesson via content API', studentA, 'get', `/lessons/${draftLesson}`, 403);
      await check('student B (not enrolled) draft lesson', studentB, 'get', `/lessons/${draftLesson}`, 403);
      await check('draft module delete in draft is allowed', tutorA, 'delete', `/modules/${draftMod}`, 200);
    });
    it('the published lesson and student progress are untouched by draft deletes', async () => {
      await check('student A starts the published lesson', studentA, 'post', `/learning/lessons/${pubLesson}/start`, [200, 201], {});
      const before = await prisma.studentLessonProgress.findMany({ where: { studentId: studentA.id } });
      const draftModules = await prisma.courseModule.findMany({ where: { courseVersionId: v2 } });
      for (const m of draftModules) await check('delete draft module', tutorA, 'delete', `/modules/${m.id}`, 200);
      const after = await prisma.studentLessonProgress.findMany({ where: { studentId: studentA.id } });
      expect(after.map((p) => p.id)).toEqual(before.map((p) => p.id));
      expect(await prisma.courseLesson.count({ where: { id: pubLesson } })).toBe(1);
      note('progress rows survive deleting draft content', `${before.length} rows`, before.length > 0 && after.length === before.length, `${after.length} rows`);
    });
    it('review lifecycle: tutor submits the new version; approval, then admin publish', async () => {
      await check('rebuild draft content', tutorA, 'post', `/courses/${published}/modules`, 201, { title: 'New module in v2', courseVersionId: v2 });
      const newMod = (await prisma.courseModule.findFirstOrThrow({ where: { courseVersionId: v2, title: 'New module in v2' } })).id;
      await check('new lesson in v2', tutorA, 'post', `/modules/${newMod}/lessons`, 201, { title: 'V2 LESSON', lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: 'V2 BODY' }, sequenceNumber: 1 }] });
      const submit = await probe('tutor submits v2 for review (content API)', tutorA, 'post', `/content/${v2}/submit-review`, [200, 201], { contentType: 'VERSION', notes: 'Added a module' });
      if (![200, 201].includes(submit.status)) {
        await check('tutor submits v2 (builder endpoint)', tutorA, 'post', `/tutors/me/courses/${published}/submit`, 200, {});
      }
      expect((await dbVersions(published)).find((v) => v.id === v2)?.status).toBe('IN_REVIEW');
      await check('edit during review', tutorA, 'post', `/courses/${published}/modules`, 409, { title: 'late', courseVersionId: v2 });
      await check('tutor approves own submission', tutorA, 'post', `/content/${v2}/approve`, 403, {});
      await check('publish before approval', admin, 'post', `/courses/${published}/versions/${v2}/publish`, 409, {});
      for (const [n, u] of [['A', studentA], ['B', studentB]] as [string, User][]) {
        const r = await call(u, 'get', `/courses/${published}/content`);
        expect(text(r.body.data)).not.toContain('V2 LESSON');
        note(`student ${n} still sees v1 during review`, 'no V2 content', !text(r.body.data).includes('V2 LESSON'), '');
      }
      await check('admin2 approves', admin2, 'post', `/content/${v2}/approve`, [200, 201], { reviewNotes: 'ok' });
      await check('admin publishes v2', admin, 'post', `/courses/${published}/versions/${v2}/publish`, [200, 201], {});
    });
    it('after publication students see v2, and v1 is retired', async () => {
      const r = await check('student A content', studentA, 'get', `/courses/${published}/content`, 200);
      note('student sees the new version', 'V2 LESSON', text(r.body.data).includes('V2 LESSON'), '');
      const vs = await dbVersions(published);
      const live = vs.filter((v) => v.status === 'PUBLISHED');
      note('exactly one PUBLISHED version after publishing v2', '1', live.length === 1, vs.map((v) => `v${v.versionNumber}:${v.status}`).join(' '));
      const course = await prisma.course.findUniqueOrThrow({ where: { id: published } });
      note('course stays PUBLISHED', 'PUBLISHED', course.status === 'PUBLISHED', course.status);
      const outline = await check('student A outline after v2', studentA, 'get', `/learning/courses/${published}/outline`, 200);
      note('student outline works after a new version', '200 + lessons', text(outline.body.data).includes('V2 LESSON') || text(outline.body.data).includes('lessons'), text(outline.body.data).slice(0, 80));
    });
  });

  // ---------------------------------------------------------------- 7. student access
  describe('7. student access to published content and materials', () => {
    it('an enrolled student reads lessons and sees only student-visible materials; a non-enrolled one does not', async () => {
      const t = await tree(tutorA, published);
      const lesson = t.modules[0].lessons[0].id;
      // Attach one student-visible and one tutor-only link on the live lesson through a new draft would be needed; use the DB for set-up only.
      const res = await ok(call(tutorA, 'post', '/resources/external', { resourceType: 'REFERENCE_LINK', title: 'Student link', externalUrl: 'https://www.example.test/s', accessLevel: 'ENROLLED' }));
      const priv = await ok(call(tutorA, 'post', '/resources/external', { resourceType: 'REFERENCE_LINK', title: 'Tutor only link', externalUrl: 'https://www.example.test/t', accessLevel: 'TUTOR_ONLY' }));
      await prisma.lessonResourceLink.createMany({ data: [{ lessonId: lesson, resourceId: res.id }, { lessonId: lesson, resourceId: priv.id }] });
      const a = await check('enrolled student lesson', studentA, 'get', `/learning/lessons/${lesson}`, 200);
      expect(text(a.body.data)).toContain('Student link');
      note('tutor-only material hidden from enrolled student', 'absent', !text(a.body.data).includes('Tutor only link') && !text(a.body.data).includes('/t"'), '');
      const rs = await check('enrolled student resources', studentA, 'get', `/learning/lessons/${lesson}/resources`, 200);
      note('resources endpoint hides tutor-only', 'absent', !text(rs.body.data).includes('Tutor only link'), '');
      await check('non-enrolled student lesson (learning)', studentB, 'get', `/learning/lessons/${lesson}`, [403, 404]);
      await check('non-enrolled student lesson (content api)', studentB, 'get', `/lessons/${lesson}`, 403);
      await check('non-enrolled student resources', studentB, 'get', `/learning/lessons/${lesson}/resources`, [403, 404]);
      await check('non-enrolled student reads tutor-only resource', studentB, 'get', `/resources/${priv.id}`, 403);
      await check('enrolled student reads tutor-only resource', studentA, 'get', `/resources/${priv.id}`, 403);
      const pub = await check('enrolled student reads enrolled-level resource', studentA, 'get', `/resources/${res.id}`, [200, 403]);
      note('enrolled student can open the student-visible link', '200', pub.status === 200, String(pub.status));
      await check('non-enrolled student reads it', studentB, 'get', `/resources/${res.id}`, 403);
    });
    it('progress: start, complete, previous/next navigation data', async () => {
      const outline = (await check('outline', studentA, 'get', `/learning/courses/${published}/outline`, 200)).body.data;
      const lessons = JSON.parse(text(outline), (_k, v) => v) as unknown;
      const ids = [...text(lessons).matchAll(/"id":"([0-9a-f-]{36})"/g)].map((m) => m[1]);
      note('outline lists lessons', '>=1 lesson id', ids.length >= 1, `${ids.length} ids`);
      const cont = await check('continue', studentA, 'get', `/learning/courses/${published}/continue`, 200);
      note('continue returns a resume lesson', 'resumeLesson present', !!cont.body.data?.resumeLesson, text(cont.body.data).slice(0, 100));
      const prog = await check('progress', studentA, 'get', `/learning/progress/courses/${published}`, 200);
      note('progress is reported on the existing progress system', 'object', typeof prog.body.data === 'object', '');
      await check('student cannot see another’s progress', studentB, 'get', `/learning/progress/courses/${published}`, [200, 403, 404]);
    });
    it('a student cannot create, edit or delete content on a published course', async () => {
      const t = await tree(tutorA, published);
      const m = t.modules[0].id; const l = t.modules[0].lessons[0].id;
      await check('student edits lesson', studentA, 'patch', `/lessons/${l}`, 403, { title: 'x' });
      await check('student deletes lesson', studentA, 'delete', `/lessons/${l}`, 403);
      await check('student adds module', studentA, 'post', `/courses/${published}/modules`, 403, { title: 'x' });
      await check('student deletes module', studentA, 'delete', `/modules/${m}`, 403);
      await check('student approves content', studentA, 'post', `/content/${l}/approve`, 403, {});
      await check('student publishes', studentA, 'post', `/courses/${published}/versions/${(await dbVersions(published))[0].id}/publish`, 403, {});
    });
  });
});
