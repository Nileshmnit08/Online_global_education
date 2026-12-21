/**
 * EDU-COURSE-004: AI course drafting over real HTTP and the real schema. Runs only when TEST_DATABASE_URL points at a LOCAL
 * throwaway PostgreSQL built from infra/database/migrations.
 *
 * NO LIVE AI IS CALLED. The provider is replaced by a deterministic, switchable test provider (labelled `simulated`), or by the
 * real Anthropic adapter pointed at a stub `fetch`. These tests prove authorisation, validation, persistence and failure
 * handling around the provider, not the quality of any real model's output.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { writeFileSync } from 'fs';
import request from 'supertest';
import { AiCompletionRequest, AiProviderError, COURSE_AI_PROVIDER, CourseAiProvider } from '../ai-provider';
import { AnthropicProvider } from '../providers/anthropic.provider';
import { SimulatedProvider } from '../providers/simulated.provider';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

interface User { id: string; token: string; email: string }
interface Row { name: string; method: string; path: string; expected: string; actual: number; result: 'PASS' | 'FAIL'; note?: string }
type M = 'get' | 'post' | 'patch' | 'put';

/** One provider object whose behaviour the tests switch, so the real app wiring stays the same across scenarios. */
class SwitchableProvider implements CourseAiProvider {
  name = 'simulated';
  simulated = true;
  private readonly sim = new SimulatedProvider('test');
  mode: 'ok' | 'unconfigured' | 'timeout' | 'rate' | 'down' | 'garbage' | 'html' | 'real-adapter-down' = 'ok';
  calls: AiCompletionRequest[] = [];
  private readonly real = new AnthropicProvider({
    apiKey: 'sk-live-looking-secret-0001', model: 'm', baseUrl: 'https://provider.invalid',
    fetchImpl: (async () => new Response(JSON.stringify({ error: 'sk-live-looking-secret-0001' }), { status: 500 })) as unknown as typeof fetch,
  });
  isConfigured() { return this.mode !== 'unconfigured'; }
  async complete(r: AiCompletionRequest): Promise<string> {
    this.calls.push(r);
    switch (this.mode) {
      case 'timeout': throw new AiProviderError('TIMEOUT', 'The AI provider took too long to respond.');
      case 'rate': throw new AiProviderError('RATE_LIMITED', 'The AI provider is rate limiting requests.');
      case 'down': throw new AiProviderError('UNAVAILABLE', 'The AI provider could not be reached.');
      case 'garbage': return 'I am sorry, here is some prose and {not json';
      case 'real-adapter-down': return this.real.complete(r);
      case 'html': {
        const o = JSON.parse(await this.sim.complete(r));
        const walk = (v: unknown): unknown => (typeof v === 'string' ? `<script>alert(1)</script>${v}<img src=x onerror=1>` : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' ? x : walk(x)])) : v);
        return JSON.stringify(walk(o));
      }
      default: return this.sim.complete(r);
    }
  }
}

(url ? describe : describe.skip)('course AI drafting (real database, HTTP, simulated provider)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const provider = new SwitchableProvider();
  jest.setTimeout(180_000);
  const run = `ai${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const log: Row[] = [];
  let admin: User; let tutorA: User; let tutorB: User; let student: User;
  let math: string; let physics: string; let chem: string; let level: string;
  let mathCourse: string; let physicsCourse: string; let chemCourse: string;

  const http = () => request(app.getHttpServer());
  const call = (u: User | null, method: M, path: string, body?: object) => {
    let r = http()[method](`/api/v1${path}`);
    if (u) r = r.set('Authorization', `Bearer ${u.token}`);
    return body ? r.send(body) : r;
  };
  const check = async (name: string, u: User | null, method: M, path: string, expected: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    const want = Array.isArray(expected) ? expected : [expected];
    log.push({
      name, method: method.toUpperCase(), path: path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id'), expected: want.join('|'), actual: res.status,
      result: want.includes(res.status) ? 'PASS' : 'FAIL', note: res.status >= 400 ? String(res.body?.error?.code ?? '') : undefined,
    });
    expect(want).toContain(res.status);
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
  const gen = (u: User | null, kind: string, body: object) => call(u, 'post', `/tutors/me/course-ai/generate/${kind}`, body);
  const ctx = (extra: object = {}) => ({ subjectId: math, educationLevelId: level, title: 'Algebra Foundations', targetGrade: 'Grade 10', studentLevel: 'BEGINNER', durationHours: 12, languageCode: 'en', ...extra });

  /** Everything about a course that generation must never touch. */
  const snapshot = async (courseId: string) => {
    const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    const versions = await prisma.courseVersion.findMany({ where: { courseId }, orderBy: { versionNumber: 'asc' } });
    const modules = await prisma.courseModule.count({ where: { courseId } });
    const lessons = await prisma.courseLesson.count({ where: { module: { courseId } } });
    const blocks = await prisma.lessonContentBlock.count({ where: { lesson: { module: { courseId } } } });
    const reviews = await prisma.contentPublicationReview.count({ where: { courseVersionId: { in: versions.map((v) => v.id) } } });
    return { description: course.description, courseStatus: course.status, versions: versions.map((v) => [v.id, v.status]), modules, lessons, blocks, reviews, updatedAt: course.updatedAt.toISOString() };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';
    const { AppModule } = await import('../../../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .overrideProvider(COURSE_AI_PROVIDER)
      .useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get((await import('../../../database/prisma.service')).PrismaService);

    admin = await register('admin', 'STUDENT');
    await prisma.userRole.deleteMany({ where: { userId: admin.id } });
    await prisma.userRole.create({ data: { userId: admin.id, roleId: (await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } })).id } });
    await relogin(admin);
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
    [math, physics, chem] = [await subj('Mathematics'), await subj('Physics'), await subj('Chemistry')];
    level = (await ok(call(admin, 'post', '/admin/courses/levels', { name: `${run} Grade 10`, pathwayId: pathway }))).id;
    for (const [t, s] of [[tutorA, math], [tutorA, physics], [tutorB, chem]] as [User, string][]) {
      await ok(call(t, 'post', '/tutors/me/expertise', { educationPathwayId: pathway, subjectId: s, educationLevelId: level, experienceYears: 5 }));
    }
    student = await register('student', 'STUDENT');
    const draft = (title: string, subjectId: string) => ({
      title, subjectId, educationLevelId: level, description: 'Tutor-written description that must survive every AI failure.',
      learningOutcomes: ['Tutor outcome'], modules: [{ title: 'Tutor module', lessons: [{ title: 'Tutor lesson', summary: 'Tutor-written lesson content.', durationMinutes: 20 }] }],
    });
    mathCourse = (await ok(call(tutorA, 'post', '/tutors/me/courses', draft(`${run} Maths`, math)))).courseId;
    physicsCourse = (await ok(call(tutorA, 'post', '/tutors/me/courses', draft(`${run} Physics`, physics)))).courseId;
    chemCourse = (await ok(call(tutorB, 'post', '/tutors/me/courses', draft(`${run} Chem`, chem)))).courseId;
  }, 240_000);

  afterAll(async () => {
    if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify({ run, simulatedProvider: true, liveAi: false, rows: log }, null, 2));
    if (app) await app.close();
  });
  beforeEach(() => { provider.mode = 'ok'; provider.calls = []; });

  describe('status', () => {
    it('is available to tutors, hidden from anonymous users and students, and returns no secrets', async () => {
      const r = await check('tutor status', tutorA, 'get', '/tutors/me/course-ai/status', 200);
      expect(Object.keys(r.body.data).sort()).toEqual(['available', 'provider', 'simulated']);
      await check('anonymous status', null, 'get', '/tutors/me/course-ai/status', 401);
      await check('student status', student, 'get', '/tutors/me/course-ai/status', 403);
      provider.mode = 'unconfigured';
      expect((await check('unconfigured status', tutorA, 'get', '/tutors/me/course-ai/status', 200)).body.data.available).toBe(false);
    });
  });

  describe('generation (simulated provider)', () => {
    it.each([
      ['description', {}], ['outcomes', {}], ['curriculum', { syllabus: 'Unit 1 Linear equations' }],
      ['module', { moduleTitle: 'Linear equations' }], ['lesson', { lessonTitle: 'Solving x + 2 = 5' }],
      ['assessment', { lessonTitle: 'Solving x + 2 = 5', questionCounts: { multipleChoice: 2 } }],
    ])('returns a validated %s draft, labelled simulated, saving nothing', async (kind, extra) => {
      const before = await snapshot(mathCourse);
      const r = await check(`generate ${kind}`, tutorA, 'post', `/tutors/me/course-ai/generate/${kind}`, 200, ctx({ courseId: mathCourse, ...extra }));
      expect(r.body.data).toMatchObject({ kind, simulated: true, provider: 'simulated' });
      expect(r.body.data.draft).toBeTruthy();
      expect(await snapshot(mathCourse)).toEqual(before);
    });
    it('sends only tutor course details to the provider: no user ids, emails or tokens', async () => {
      await gen(tutorA, 'description', ctx());
      const sent = JSON.stringify(provider.calls);
      expect(sent).toContain('Algebra Foundations');
      for (const secret of [tutorA.id, tutorA.email, tutorA.token, student.email]) expect(sent).not.toContain(secret);
    });
    it('works before a course exists (subject check only)', async () => {
      await check('generate without course', tutorA, 'post', '/tutors/me/course-ai/generate/outcomes', 200, ctx());
    });
    it('strips markup from provider output so it cannot reach the saved course as HTML', async () => {
      provider.mode = 'html';
      const r = await check('html output', tutorA, 'post', '/tutors/me/course-ai/generate/outcomes', 200, ctx());
      expect(JSON.stringify(r.body.data.draft)).not.toMatch(/[<>]/);
    });
  });

  describe('authorisation', () => {
    it('rejects anonymous users, students and non-tutor roles', async () => {
      await check('anonymous', null, 'post', '/tutors/me/course-ai/generate/description', 401, ctx());
      await check('student', student, 'post', '/tutors/me/course-ai/generate/description', 403, ctx());
      await check('admin (not a tutor)', admin, 'post', '/tutors/me/course-ai/generate/description', 403, ctx());
      expect(provider.calls).toHaveLength(0);
    });
    it('rejects a subject outside the tutor expertise', async () => {
      await check('Tutor A uses Chemistry', tutorA, 'post', '/tutors/me/course-ai/generate/description', 403, ctx({ subjectId: chem }));
      await check('Tutor B uses Maths', tutorB, 'post', '/tutors/me/course-ai/generate/description', 403, ctx({ subjectId: math }));
      expect(provider.calls).toHaveLength(0);
    });
    it('rejects another tutor’s course and modified course ids', async () => {
      await check('Tutor B on Tutor A course', tutorB, 'post', '/tutors/me/course-ai/generate/lesson', 403, ctx({ subjectId: chem, courseId: mathCourse }));
      await check('Tutor A on Tutor B course', tutorA, 'post', '/tutors/me/course-ai/generate/lesson', 403, ctx({ courseId: chemCourse }));
      await check('unknown course id', tutorA, 'post', '/tutors/me/course-ai/generate/lesson', 403, ctx({ courseId: '00000000-0000-4000-8000-000000000000' }));
      await check('own course, other subject', tutorA, 'post', '/tutors/me/course-ai/generate/lesson', 403, ctx({ subjectId: math, courseId: physicsCourse }));
      await check('malformed course id', tutorA, 'post', '/tutors/me/course-ai/generate/lesson', 400, ctx({ courseId: 'not-a-uuid' }));
      expect(provider.calls).toHaveLength(0);
    });
    it('rejects unknown kinds, status injection and oversized input', async () => {
      await check('unknown kind', tutorA, 'post', '/tutors/me/course-ai/generate/approve', 400, ctx());
      await check('publish kind', tutorA, 'post', '/tutors/me/course-ai/generate/publish', 400, ctx());
      await check('inject status', tutorA, 'post', '/tutors/me/course-ai/generate/description', 400, ctx({ status: 'PUBLISHED' }));
      await check('inject version status', tutorA, 'post', '/tutors/me/course-ai/generate/description', 400, ctx({ versionStatus: 'APPROVED' }));
      await check('oversized syllabus', tutorA, 'post', '/tutors/me/course-ai/generate/curriculum', 400, ctx({ syllabus: 'x'.repeat(4001) }));
      await check('bad student level', tutorA, 'post', '/tutors/me/course-ai/generate/curriculum', 400, ctx({ studentLevel: 'EXPERT!' }));
      expect(provider.calls).toHaveLength(0);
    });
    it('exposes no AI route that approves, publishes or saves', async () => {
      for (const p of ['/tutors/me/course-ai/approve', '/tutors/me/course-ai/publish', '/tutors/me/course-ai/save']) {
        await check(`POST ${p}`, tutorA, 'post', p, 404);
      }
    });
    it('keeps approval and publication unchanged and out of the tutor’s reach', async () => {
      const before = await snapshot(mathCourse);
      await gen(tutorA, 'curriculum', ctx({ courseId: mathCourse }));
      expect(await snapshot(mathCourse)).toEqual(before);
      const version = (await prisma.courseVersion.findFirstOrThrow({ where: { courseId: mathCourse } })).id;
      await check('tutor cannot approve own course', tutorA, 'post', `/content/${version}/approve`, [403, 404]);
      expect((await snapshot(mathCourse)).versions[0][1]).toBe('DRAFT');
    });
  });

  describe('provider failures leave course content untouched', () => {
    it.each([
      ['unconfigured', 503, 'AI_NOT_CONFIGURED'], ['timeout', 504, 'AI_TIMEOUT'], ['rate', 429, 'AI_RATE_LIMITED'],
      ['down', 503, 'AI_UNAVAILABLE'], ['garbage', 502, 'AI_BAD_RESPONSE'],
    ] as const)('%s → HTTP %i %s', async (mode, status, code) => {
      provider.mode = mode;
      const before = await snapshot(mathCourse);
      const r = await check(`provider ${mode}`, tutorA, 'post', '/tutors/me/course-ai/generate/curriculum', status, ctx({ courseId: mathCourse }));
      expect(r.body.error.code).toBe(code);
      expect(await snapshot(mathCourse)).toEqual(before);
    });
    it('the real Anthropic adapter failing never leaks its key into the response', async () => {
      provider.mode = 'real-adapter-down';
      const r = await check('real adapter, provider 500', tutorA, 'post', '/tutors/me/course-ai/generate/description', 503, ctx());
      expect(JSON.stringify(r.body)).not.toContain('sk-live-looking-secret');
    });
    it('recovers: after a failure the next request succeeds', async () => {
      provider.mode = 'timeout';
      await gen(tutorA, 'outcomes', ctx());
      provider.mode = 'ok';
      await check('retry succeeds', tutorA, 'post', '/tutors/me/course-ai/generate/outcomes', 200, ctx());
    });
  });

  describe('accepting a draft uses the existing save path', () => {
    it('a generated curriculum, edited by the tutor, saves through POST /tutors/me/courses as a DRAFT', async () => {
      const g = (await check('generate curriculum', tutorA, 'post', '/tutors/me/course-ai/generate/curriculum', 200, ctx())).body.data.draft;
      const edited = g.modules.map((m: { title: string; description: string; lessons: { title: string; objective: string; durationMinutes: number }[] }, i: number) => ({
        title: i === 0 ? 'Tutor-edited module title' : m.title,
        description: m.description,
        lessons: m.lessons.map((l) => ({ title: l.title, summary: l.objective, durationMinutes: l.durationMinutes })),
      }));
      const saved = (await check('save accepted curriculum', tutorA, 'post', '/tutors/me/courses', 201, {
        title: `${run} Accepted`, subjectId: math, educationLevelId: level, description: 'Accepted and edited by the tutor.', modules: edited,
      })).body.data;
      const mods = await prisma.courseModule.findMany({ where: { courseId: saved.courseId }, orderBy: { sequenceOrder: 'asc' }, include: { lessons: { include: { contentBlocks: true } } } });
      expect(mods[0].title).toBe('Tutor-edited module title');
      expect(mods).toHaveLength(g.modules.length);
      expect(mods.every((m) => m.lessons.every((l) => l.contentBlocks.length === 1))).toBe(true);
      const snap = await snapshot(saved.courseId);
      expect(snap.courseStatus).toBe('DRAFT');
      expect(snap.versions[0][1]).toBe('DRAFT');
      expect(snap.reviews).toBe(0);
      // The accepted course goes through the same review as any other: the tutor submits, only an admin decides.
      await check('tutor submits accepted course', tutorA, 'post', `/tutors/me/courses/${saved.courseId}/submit`, 200, {});
      expect((await snapshot(saved.courseId)).versions[0][1]).toBe('IN_REVIEW');
    });
  });

  describe('audit', () => {
    it('records who generated what, as metadata only', async () => {
      await gen(tutorA, 'lesson', ctx({ courseId: mathCourse, lessonTitle: 'AUDIT-MARKER-LESSON' }));
      const rows = await prisma.contentAuditLog.findMany({ where: { actorUserId: tutorA.id, actionType: 'AI_CONTENT_GENERATED', entityId: mathCourse } });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].entityType).toBe('COURSE');
      expect(JSON.stringify(rows)).not.toMatch(/AUDIT-MARKER-LESSON|Simulated|introduction/);
      const free = await prisma.contentAuditLog.findMany({ where: { actorUserId: tutorA.id, actionType: 'AI_CONTENT_GENERATED', entityType: 'TUTOR' } });
      expect(free.length).toBeGreaterThan(0);
      provider.mode = 'timeout';
      await gen(tutorA, 'lesson', ctx({ courseId: mathCourse }));
      expect(await prisma.contentAuditLog.count({ where: { actorUserId: tutorA.id, actionType: 'AI_CONTENT_FAILED' } })).toBeGreaterThan(0);
    });
  });
});
