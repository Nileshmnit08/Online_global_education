/**
 * EDU-TUTOR-PROFILE-007: tutor subjects and specialisations over real HTTP and the real schema. Runs only when
 * TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 * `check` asserts; `probe` records a PASS/FAIL against intended policy without failing the suite so real gaps are reported.
 * EVIDENCE_FILE (optional) receives the sanitised request log.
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

(url ? describe : describe.skip)('tutor subjects and specialisations (real database, HTTP)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(240_000);
  const run = `te${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const log: Row[] = [];

  let admin: User; let tutorA: User; let tutorB: User; let tutorNone: User; let student: User;
  let pathway: string; let pathway2: string; let lvlA: string; let lvlB: string; let lvlOther: string;
  let math: string; let physics: string; let retired: string;

  const http = () => request(app.getHttpServer());
  const call = (u: User | null, method: M, path: string, body?: object) => {
    let r = http()[method](`/api/v1${path}`);
    if (u) r = r.set('Authorization', `Bearer ${u.token}`);
    return body ? r.send(body) : r;
  };
  const rec = (kind: Row['kind'], name: string, method: string, path: string, want: number[], res: request.Response) =>
    log.push({
      kind, name, method: method.toUpperCase(), path: path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id'),
      expected: want.join('|'), actual: res.status, result: want.includes(res.status) ? 'PASS' : 'FAIL',
      note: res.status >= 400 ? String(res.body?.error?.message ?? '').slice(0, 160) : undefined,
    });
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
  const note = (name: string, expected: string, pass: boolean, actual: string) =>
    log.push({ kind: 'probe', name, method: 'DB', path: '-', expected, actual: 0, result: pass ? 'PASS' : 'FAIL', note: actual });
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
  const rows = (tutorUserId: string) => prisma.tutorSubjectExpertise.findMany({ where: { tutor: { userId: tutorUserId } } });
  const body = (subjectId: string, over: Record<string, unknown> = {}) => ({ educationPathwayId: pathway, subjectId, ...over });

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
    for (const [n, set] of [['tutor-a', (u: User) => { tutorA = u; }], ['tutor-b', (u: User) => { tutorB = u; }], ['tutor-none', (u: User) => { tutorNone = u; }]] as const) {
      const u = await register(n, 'TUTOR'); set(u);
      await ok(call(u, 'post', '/tutors/me/onboarding'));
      const p = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: u.id } });
      // SETUP: an application is approved only once submitted (EDU-TUTOR-VERIFY-001 / ADMIN-USERS-002).
      await prisma.tutorProfile.update({ where: { id: p.id }, data: { verificationStatus: 'SUBMITTED', submittedAt: new Date() } });
      await ok(call(admin, 'post', `/admin/tutors/${p.id}/approve`, { reviewNotes: 'db test' }));
      await relogin(u);
    }
    student = await register('student', 'STUDENT');

    // A real catalogue: two pathways with levels, a free subject, a subject mapped to ONE level, and a retired subject.
    pathway = (await prisma.educationPathway.findFirstOrThrow()).id;
    pathway2 = (await prisma.educationPathway.create({ data: { pathwayCode: `${run}-p2`, pathwayName: `${run} Pathway Two`, pathwayType: 'SCHOOL', progressionModel: 'GRADE' } })).id;
    const mk = (name: string, pathwayId: string, n: number) => prisma.educationLevel.create({ data: { pathwayId, code: `${run}-${n}`, name: `${run} ${name}`, sequenceOrder: n } });
    lvlA = (await mk('Grade 9', pathway, 1)).id; lvlB = (await mk('Grade 10', pathway, 2)).id; lvlOther = (await mk('Other pathway level', pathway2, 3)).id;
    const subject = async (name: string, category: string | null, isActive = true) =>
      (await prisma.subject.create({ data: { code: `${run}-${name}`, name: `${run} ${name}`, subjectCategory: category, isActive } })).id;
    math = await subject('Mathematics', 'Sciences'); physics = await subject('Physics', 'Sciences'); retired = await subject('Retired', null, false);
    await prisma.academicSubjectMapping.create({ data: { subjectId: physics, pathwayId: pathway, educationLevelId: lvlB } });
  }, 300_000);

  afterAll(async () => {
    if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify({ run, rows: log }, null, 2));
    if (app) await app.close();
  });

  describe('1. catalogue and specialisation options', () => {
    it('lists the subject catalogue publicly, with the academic category', async () => {
      const r = await check('catalogue subjects', null, 'get', '/academic/subjects?limit=100', 200);
      const items = (r.body.data.items ?? []) as { id: string; name: string; subjectCategory: string | null }[];
      note('catalogue has the new subject with its category', 'math with Sciences', items.some((s) => s.id === math && s.subjectCategory === 'Sciences'), `items=${items.length}`);
    });
    it('offers every published level for an unmapped subject', async () => {
      const r = await check('options for an unmapped subject', tutorA, 'get', `/tutors/me/expertise/options?subjectId=${math}`, 200);
      const ids = (r.body.data.pathways as { id: string; levels: { id: string }[] }[]).flatMap((p) => p.levels.map((l) => l.id));
      note('unmapped subject: all levels offered', 'lvlA, lvlB, lvlOther', [lvlA, lvlB, lvlOther].every((l) => ids.includes(l)), ids.length.toString());
    });
    it('limits a mapped subject to its mapped levels and pathways', async () => {
      const r = await check('options for a mapped subject', tutorA, 'get', `/tutors/me/expertise/options?subjectId=${physics}`, 200);
      const pathways = r.body.data.pathways as { id: string; levels: { id: string }[] }[];
      note('mapped subject: only the mapped level', 'only lvlB', pathways.length === 1 && pathways[0].levels.length === 1 && pathways[0].levels[0].id === lvlB, JSON.stringify(pathways.map((p) => p.levels.length)));
    });
    it('rejects a missing, malformed or unknown subject id', async () => {
      await check('options without subjectId', tutorA, 'get', '/tutors/me/expertise/options', 400);
      await check('options with free text', tutorA, 'get', '/tutors/me/expertise/options?subjectId=Algebra', 400);
      await check('options for an unknown subject', tutorA, 'get', '/tutors/me/expertise/options?subjectId=00000000-0000-4000-8000-000000000000', 400);
    });
  });

  describe('2. adding expertise', () => {
    let rowId: string;
    it('starts empty, then adds a subject for the signed-in tutor and persists it', async () => {
      const empty = await check('list before adding', tutorA, 'get', '/tutors/me/expertise', 200);
      expect(empty.body.data.expertise).toHaveLength(0);
      const r = await check('add a subject', tutorA, 'post', '/tutors/me/expertise', 201, body(math, { expertiseDescription: 'Algebra and geometry', experienceYears: 4 }));
      rowId = r.body.data.id;
      const db = await rows(tutorA.id);
      note('row stored against the authenticated tutor', '1 row, description kept', db.length === 1 && db[0].expertiseDescription === 'Algebra and geometry' && db[0].experienceYears === 4 && db[0].courseId === null, `rows=${db.length}`);
      const list = await check('list after adding', tutorA, 'get', '/tutors/me/expertise', 200);
      expect(list.body.data.expertise).toHaveLength(1);
      expect(list.body.data.expertise[0].createdAt).toBeTruthy();
    });
    it('adds a specialisation (education level) and several subjects for one tutor', async () => {
      await check('add subject with a level', tutorA, 'post', '/tutors/me/expertise', 201, body(math, { educationLevelId: lvlA }));
      await check('add a second subject at its mapped level', tutorA, 'post', '/tutors/me/expertise', 201, body(physics, { educationLevelId: lvlB }));
      expect((await rows(tutorA.id)).length).toBe(3);
    });
    it('prevents duplicate subject, pathway and level combinations', async () => {
      await check('duplicate without level', tutorA, 'post', '/tutors/me/expertise', 409, body(math));
      await check('duplicate with level', tutorA, 'post', '/tutors/me/expertise', 409, body(math, { educationLevelId: lvlA }));
      expect((await rows(tutorA.id)).length).toBe(3);
    });
    it('validates the subject, pathway and specialisation against the catalogue', async () => {
      await check('free-text subject', tutorA, 'post', '/tutors/me/expertise', 400, body('Algebra'));
      await check('unknown subject id', tutorA, 'post', '/tutors/me/expertise', 400, body('00000000-0000-4000-8000-000000000000'));
      await check('unknown pathway', tutorA, 'post', '/tutors/me/expertise', 400, { educationPathwayId: '00000000-0000-4000-8000-000000000000', subjectId: math });
      await check('retired subject', tutorA, 'post', '/tutors/me/expertise', 400, body(retired));
      await check('level of another pathway', tutorA, 'post', '/tutors/me/expertise', 400, body(math, { educationLevelId: lvlOther, expertiseDescription: 'x' }));
      await check('level not mapped to the subject', tutorA, 'post', '/tutors/me/expertise', 400, body(physics, { educationLevelId: lvlA }));
      await check('unknown level', tutorA, 'post', '/tutors/me/expertise', 400, body(math, { educationLevelId: '00000000-0000-4000-8000-000000000000' }));
      await check('years out of range', tutorA, 'post', '/tutors/me/expertise', 400, body(math, { educationLevelId: lvlB, experienceYears: 200 }));
      await check('description too long', tutorA, 'post', '/tutors/me/expertise', 400, body(math, { educationLevelId: lvlB, expertiseDescription: 'x'.repeat(501) }));
      expect((await rows(tutorA.id)).length).toBe(3);
    });
    it('changes only the description and years of an own entry', async () => {
      const r = await check('update own entry', tutorA, 'patch', `/tutors/me/expertise/${rowId}`, 200, { expertiseDescription: 'Algebra, geometry and statistics', experienceYears: 5 });
      expect(r.body.data.experienceYears).toBe(5);
      await check('cannot change the subject', tutorA, 'patch', `/tutors/me/expertise/${rowId}`, 400, { subjectId: physics });
      await check('cannot change the course', tutorA, 'patch', `/tutors/me/expertise/${rowId}`, 400, { courseId: '00000000-0000-4000-8000-000000000000' });
      expect((await prisma.tutorSubjectExpertise.findUniqueOrThrow({ where: { id: rowId } })).subjectId).toBe(math);
    });
  });

  describe('3. security', () => {
    let aRow: string;
    beforeAll(async () => { aRow = (await rows(tutorA.id))[0].id; });
    it('refuses anonymous and student callers on every expertise route', async () => {
      for (const [who, u] of [['anonymous', null], ['student', student]] as const) {
        await check(`${who} lists`, u, 'get', '/tutors/me/expertise', u ? 403 : 401);
        await check(`${who} adds`, u, 'post', '/tutors/me/expertise', u ? 403 : 401, body(math));
        await check(`${who} options`, u, 'get', `/tutors/me/expertise/options?subjectId=${math}`, u ? 403 : 401);
        await check(`${who} updates`, u, 'patch', `/tutors/me/expertise/${aRow}`, u ? 403 : 401, { experienceYears: 1 });
        await check(`${who} removes`, u, 'delete', `/tutors/me/expertise/${aRow}`, u ? 403 : 401);
      }
    });
    it('keeps tutor B away from tutor A’s entries', async () => {
      await check('B updates A', tutorB, 'patch', `/tutors/me/expertise/${aRow}`, 403, { experienceYears: 1 });
      await check('B removes A', tutorB, 'delete', `/tutors/me/expertise/${aRow}`, 403);
      const list = await check('B lists', tutorB, 'get', '/tutors/me/expertise', 200);
      expect(list.body.data.expertise).toHaveLength(0);
      expect((await rows(tutorA.id)).length).toBe(3);
    });
    it('ignores or refuses a tutor id, status or approval sent by the client', async () => {
      await check('tutorId in the body', tutorB, 'post', '/tutors/me/expertise', 400, body(math, { tutorId: (await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: tutorA.id } })).id }));
      await check('status APPROVED in the body', tutorB, 'post', '/tutors/me/expertise', 400, body(math, { status: 'APPROVED' }));
      await check('verificationStatus in the body', tutorB, 'post', '/tutors/me/expertise', 400, body(math, { verificationStatus: 'APPROVED' }));
      await check('course link in the body', tutorB, 'post', '/tutors/me/expertise', 403, body(math, { courseId: '00000000-0000-4000-8000-000000000000' }));
      expect((await rows(tutorB.id)).length).toBe(0);
    });
    it('does not let a tutor approve anything', async () => {
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: tutorA.id } });
      await check('tutor approves a tutor profile', tutorA, 'post', `/admin/tutors/${profile.id}/approve`, 403, { reviewNotes: 'self' });
      await check('student approves a tutor profile', student, 'post', `/admin/tutors/${profile.id}/approve`, 403, { reviewNotes: 'self' });
    });
  });

  describe('4. approval workflow (as the platform actually is)', () => {
    it('records the gap: expertise has no approval status or admin review route of its own', async () => {
      const cols = await prisma.$queryRaw<{ column_name: string }[]>`select column_name from information_schema.columns where table_name = 'tutor_subject_expertise'`;
      const names = cols.map((c) => c.column_name);
      note('tutor_subject_expertise has no status column', 'no status/review columns', !names.some((n) => /status|review|reject/.test(n)), names.join(','));
      const approve = await probe('admin route to approve one expertise entry (does not exist)', admin, 'post', `/admin/tutors/expertise/${(await rows(tutorA.id))[0].id}/approve`, [404]);
      note('no per-subject approval route', '404', approve.status === 404, String(approve.status));
    });
    it('shows the admin the tutor and their subjects where the platform already offers them', async () => {
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: tutorA.id } });
      const r = await probe('admin opens the tutor review', admin, 'get', `/admin/tutors/${profile.id}/review`, 200);
      const found = JSON.stringify(r.body.data ?? '').includes(math);
      note('admin tutor review shows the new subject', 'math id present', found, `bytes=${JSON.stringify(r.body.data ?? '').length}`);
      await check('a tutor cannot open the admin review', tutorA, 'get', `/admin/tutors/${profile.id}/review`, 403);
    });
  });

  describe('5. removal and the course builder', () => {
    it('shows the builder a tutor with no expertise as having none, with a link target to the profile', async () => {
      const r = await check('builder options, no expertise', tutorNone, 'get', '/tutors/me/courses/options', 200);
      expect(r.body.data.hasExpertise).toBe(false);
      await check('creating a course without expertise is refused', tutorNone, 'post', '/tutors/me/courses', 403, courseBody(math));
    });
    it('shows added subjects in the builder once each, and creates a draft only for them', async () => {
      const r = await check('builder options, tutor A', tutorA, 'get', '/tutors/me/courses/options', 200);
      const subjects = (r.body.data.expertise as { subjectId: string }[]).map((e) => e.subjectId);
      note('builder lists math and physics', 'both present', subjects.includes(math) && subjects.includes(physics), `n=${subjects.length}`);
      await check('draft for an added subject', tutorA, 'post', '/tutors/me/courses', 201, courseBody(math));
      await check('draft for a subject not on the profile', tutorB, 'post', '/tutors/me/courses', 403, courseBody(math));
    });
    it('removes an own entry, but not one linked to a course', async () => {
      const own = await check('add a removable entry', tutorB, 'post', '/tutors/me/expertise', 201, body(math, { educationLevelId: lvlA }));
      await check('remove own entry', tutorB, 'delete', `/tutors/me/expertise/${own.body.data.id}`, 200);
      expect(await prisma.tutorSubjectExpertise.count({ where: { id: own.body.data.id } })).toBe(0);
      const linked = (await rows(tutorA.id)).find((r) => r.courseId);
      expect(linked).toBeTruthy();
      await check('remove an entry linked to a course', tutorA, 'delete', `/tutors/me/expertise/${linked!.id}`, 409);
      expect(await prisma.tutorSubjectExpertise.count({ where: { id: linked!.id } })).toBe(1);
      await check('remove an unknown entry', tutorA, 'delete', '/tutors/me/expertise/00000000-0000-4000-8000-000000000000', 404);
    });
  });

  function courseBody(subjectId: string) {
    return {
      title: `${run} course`, subjectId, educationLevelId: lvlA, description: 'A complete synthetic course description for testing.',
      learningOutcomes: ['Understand the basics'], modules: [{ title: 'Module 1', lessons: [{ title: 'Lesson 1', summary: 'Written lesson content.', durationMinutes: 20 }] }],
    };
  }
});
