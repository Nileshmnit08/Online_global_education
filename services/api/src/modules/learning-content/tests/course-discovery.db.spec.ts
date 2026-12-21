/**
 * Course discovery, public data exposure and enrolment against the real schema (EDU-WEB-029).
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('course discovery (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `cd${Date.now().toString(36)}`;
  const email = (name: string) => `${run}-${name}@example.test`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const INTERNAL = /storageKey|checksumSha256|ownerUserId|createdBy|secret-object/;

  type Who = 'admin' | 'studentA' | 'studentB' | 'tutor';
  const token = {} as Record<Who, string>;
  const userId = {} as Record<Who, string>;
  let tutorId: string;
  let subjectId: string;
  let levelId: string;
  const course = {} as Record<'open' | 'basics' | 'next' | 'draft' | 'archived', string>;
  const lesson = {} as Record<'preview' | 'locked', string>;

  const http = () => request(app.getHttpServer());
  const call = (who: Who | null, method: 'get' | 'post' | 'patch', path: string, body?: object) => {
    const req = http()[method](`/api/v1${path}`);
    if (who) req.set('Authorization', `Bearer ${token[who]}`);
    return body ? req.send(body) : req;
  };
  const data = async (who: Who | null, method: 'get' | 'post' | 'patch', path: string, body?: object) => {
    const res = await call(who, method, path, body);
    if (res.status >= 300) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  const titlesOf = (links: { resource: { title: string } }[] = []) => links.map((l) => l.resource.title).sort();
  const catalogue = async (query: string, who: Who | null = null) =>
    data(who, 'get', `/courses/catalogue?search=${run}&limit=50&${query}`);
  const ids = (list: { items: { id: string }[] }) => list.items.map((c) => c.id);

  /** A course with one module; publication is left to the caller. */
  async function makeCourse(name: string, extra: object = {}) {
    const made = await data('admin', 'post', '/admin/courses', {
      title: `${run} ${name}`, description: 'A course that teaches one clear thing.', subjectId, educationLevelId: levelId, ...extra,
    });
    const module = await data('admin', 'post', `/courses/${made.id}/modules`, { title: 'Start here' });
    return { id: made.id as string, moduleId: module.id as string };
  }
  const addLesson = async (moduleId: string, title: string, extra: object = {}) =>
    (await data('admin', 'post', `/modules/${moduleId}/lessons`, {
      title, lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: `${title} text` }, sequenceNumber: 1 }], ...extra,
    })).id as string;

  beforeAll(async () => {
    // Set before the application is imported, so no .env file can point it anywhere else.
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';

    const { AppModule } = await import('../../../app.module');
    const { PrismaService } = await import('../../../database/prisma.service');
    const { bootstrapAdmin } = await import('../../../cli/bootstrap-admin');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    // Other specs share this throwaway database, and provisioning is only for a platform with no Super Admin.
    const superRole = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.deleteMany({ where: { roleId: superRole.id } });
    userId.admin = (await bootstrapAdmin(prisma, email('admin'), PASSWORD)).userId;

    const signIn = async (who: Who) =>
      (await http().post('/api/v1/identity/login').send({ identifier: email(who), password: PASSWORD }).expect(200)).body.data.accessToken;
    token.admin = await signIn('admin');
    for (const who of ['studentA', 'studentB', 'tutor'] as const) {
      await http().post('/api/v1/identity/register').send({ email: email(who), password: PASSWORD, role: who === 'tutor' ? 'TUTOR' : 'STUDENT' }).expect(201);
      userId[who] = (await prisma.user.findFirstOrThrow({ where: { normalizedEmail: email(who).toLowerCase() } })).id;
      token[who] = await signIn(who);
    }
    const values = { verificationStatus: 'APPROVED', professionalDisplayName: `${run} tutor` };
    tutorId = (await prisma.tutorProfile.upsert({ where: { userId: userId.tutor }, update: values, create: { userId: userId.tutor, ...values } })).id;
    await prisma.tutorPublicProfileSetting.create({ data: { tutorId, publicationStatus: 'PUBLISHED', publicDisplayName: `${run} Dr Public` } });

    const options = await data('admin', 'get', '/admin/courses/options');
    subjectId = (await data('admin', 'post', '/admin/courses/subjects', { name: `${run} subject` })).id;
    levelId = (await data('admin', 'post', '/admin/courses/levels', { name: `${run} level`, pathwayId: options.pathways[0].id })).id;
  }, 90000);

  afterAll(async () => {
    await app?.close();
  });

  it('shows a course on its tutor’s public record soon after an administrator assigns them', async () => {
    const search = async () => (await data(null, 'get', '/discovery/tutors/search?limit=50')).tutors.find((t: { tutorId: string }) => t.tutorId === tutorId);
    await search(); // fills the cache before the assignment

    const open = await makeCourse('open', { tutorId, languageCode: 'es', estimatedDurationHours: 9 });
    course.open = open.id;
    lesson.preview = await addLesson(open.moduleId, 'Free taster', { isPreview: true });
    lesson.locked = await addLesson(open.moduleId, 'Paid for by enrolling');
    for (const accessLevel of ['PUBLIC_PREVIEW', 'ENROLLED', 'TUTOR_ONLY', 'ADMIN_ONLY']) {
      const resource = await data('admin', 'post', '/resources/external', {
        resourceType: 'REFERENCE_LINK', title: accessLevel, externalUrl: `https://example.com/${accessLevel}`, accessLevel,
      });
      await prisma.learningResource.update({ where: { id: resource.id }, data: { storageKey: `secret-object/${run}/${accessLevel}` } });
      for (const id of [lesson.preview, lesson.locked]) await data('admin', 'post', `/lessons/${id}/resources`, { resourceId: resource.id });
    }
    await data('admin', 'post', `/admin/courses/${course.open}/publish`);

    const later = Date.now() + 61_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(later);
    try {
      expect((await search()).courseIds).toContain(course.open);
    } finally {
      clock.mockRestore();
    }
  });

  it('gives a visitor only public material on a preview lesson, and nothing internal', async () => {
    const tree = await data(null, 'get', `/courses/${course.open}/content`);
    const [preview, locked] = tree.modules[0].lessons;
    expect(titlesOf(preview.resources)).toEqual(['PUBLIC_PREVIEW']);
    expect([locked.contentBlocks, locked.resources]).toEqual([undefined, undefined]);
    expect(JSON.stringify(tree)).not.toMatch(INTERNAL);

    const single = await data(null, 'get', `/lessons/${lesson.preview}`);
    expect(titlesOf(single.resources)).toEqual(['PUBLIC_PREVIEW']);
    expect(JSON.stringify(single)).not.toMatch(INTERNAL);
    await call(null, 'get', `/lessons/${lesson.locked}`).expect(403);
    await call('studentA', 'get', `/learning/lessons/${lesson.locked}`).expect(403);
  });

  it('offers only courses a visitor may see, filtered and sorted', async () => {
    const basics = await makeCourse('basics', { estimatedDurationHours: 2 });
    course.basics = basics.id;
    await addLesson(basics.moduleId, 'Only lesson');
    await data('admin', 'post', `/admin/courses/${course.basics}/publish`);
    course.draft = (await makeCourse('draft', { tutorId })).id;
    const old = await makeCourse('archived', { tutorId });
    course.archived = old.id;
    await addLesson(old.moduleId, 'Old lesson');
    await data('admin', 'post', `/admin/courses/${course.archived}/publish`);
    await data('admin', 'post', `/admin/courses/${course.archived}/archive`);

    for (const query of ['', 'status=DRAFT', 'status=ARCHIVED']) {
      expect(ids(await catalogue(query)).sort()).toEqual([course.open, course.basics].sort());
      expect(ids(await catalogue(query, 'studentA')).sort()).toEqual([course.open, course.basics].sort());
    }
    for (const gone of [course.draft, course.archived]) await call(null, 'get', `/courses/${gone}`).expect(403);

    expect(ids(await catalogue(`tutorId=${tutorId}`))).toEqual([course.open]);
    expect(ids(await catalogue('tutorId=00000000-0000-4000-8000-000000000000'))).toEqual([]);
    expect(ids(await catalogue('languageCode=es'))).toEqual([course.open]);
    expect(ids(await catalogue(`educationLevelId=${levelId}&subjectId=${subjectId}`))).toHaveLength(2);
    expect(ids(await catalogue('sort=title'))).toEqual([course.basics, course.open]);
    expect(ids(await catalogue('sort=shortest'))).toEqual([course.basics, course.open]);
    expect(ids(await catalogue('sort=newest'))).toEqual([course.basics, course.open]);
    expect((await catalogue('')).languages).toEqual(expect.arrayContaining(['en', 'es']));
    await call(null, 'get', '/courses/catalogue?sort=popular').expect(400);
    await call(null, 'get', '/courses/catalogue?tutorId=nope').expect(400);
  });

  it('names published prerequisites and keeps unpublished ones private', async () => {
    const next = await makeCourse('next', { prerequisiteCourseIds: [course.basics, course.draft] });
    course.next = next.id;
    await addLesson(next.moduleId, 'Later lesson');
    await data('admin', 'post', `/admin/courses/${course.next}/publish`);

    const shown = (await data(null, 'get', `/courses/${course.next}`)).prerequisites;
    expect(shown).toEqual(expect.arrayContaining([{ id: course.basics, title: `${run} basics` }, { id: course.draft, title: null }]));
    expect(shown).toHaveLength(2);
    const refused = await call('studentA', 'post', '/enrolments/courses', { courseId: course.next });
    expect(refused.status).toBe(400);
  });

  it('enrols once, only into open courses, and keeps each student’s records their own', async () => {
    await call(null, 'post', '/enrolments/courses', { courseId: course.open }).expect(401);
    // Learn Mode lets tutors enrol as learners, but never on a course they teach (EDU-TUTOR-E2E-004): this tutor teaches it.
    await call('tutor', 'post', '/enrolments/courses', { courseId: course.open }).expect(403);
    for (const gone of [course.draft, course.archived]) await call('studentA', 'post', '/enrolments/courses', { courseId: gone }).expect(400);

    const enrolment = await data('studentA', 'post', '/enrolments/courses', { courseId: course.open });
    await call('studentA', 'post', '/enrolments/courses', { courseId: course.open }).expect(409);
    expect(await prisma.studentCourseEnrolment.count({ where: { studentId: userId.studentA, courseId: course.open } })).toBe(1);

    expect((await data('studentB', 'get', '/enrolments/me/courses')).map((e: { id: string }) => e.id)).not.toContain(enrolment.id);
    expect((await call('studentB', 'post', `/enrolments/courses/${enrolment.id}/cancel`)).status).toBeGreaterThanOrEqual(403);
    expect((await call('studentB', 'get', `/enrolments/${enrolment.id}`)).status).toBeGreaterThanOrEqual(403);
    await call('studentB', 'get', `/learning/lessons/${lesson.locked}`).expect(403);
    await call('studentA', 'post', `/admin/courses/${course.draft}/publish`).expect(403);
  });

  it('gives an enrolled student no staff-only or internal material, while staff still see all', async () => {
    const delivered = await data('studentA', 'get', `/learning/lessons/${lesson.locked}`);
    const listed = await data('studentA', 'get', `/learning/lessons/${lesson.locked}/resources`);
    const tree = await data('studentA', 'get', `/courses/${course.open}/content`);
    for (const links of [delivered.resources, listed, tree.modules[0].lessons[1].resources]) {
      expect(titlesOf(links)).toEqual(['ENROLLED', 'PUBLIC_PREVIEW']);
      expect(links.every((l: { signedUrl?: string }) => l.signedUrl !== null)).toBe(true);
    }
    for (const body of [delivered, listed, tree]) expect(JSON.stringify(body)).not.toMatch(/"(storageKey|checksumSha256|ownerUserId|createdBy)"/);

    const staff = await data('admin', 'get', `/courses/${course.open}/content`);
    expect(titlesOf(staff.modules[0].lessons[1].resources)).toEqual(['ADMIN_ONLY', 'ENROLLED', 'PUBLIC_PREVIEW', 'TUTOR_ONLY']);
  });

  it('serves a public tutor profile without account details', async () => {
    const found = (await data(null, 'get', '/discovery/tutors/search?limit=50')).tutors.find((t: { tutorId: string }) => t.tutorId === tutorId);
    const profile = await data(null, 'get', `/discovery/tutors/${found.seoSlug}`);
    expect(profile.displayName).toBe(`${run} Dr Public`);
    const text = JSON.stringify(profile);
    expect(text).not.toContain(email('tutor'));
    expect(text).not.toContain(userId.tutor);

    await prisma.tutorPublicProfileSetting.update({ where: { tutorId }, data: { publicationStatus: 'UNPUBLISHED' } });
    await call(null, 'get', `/discovery/tutors/${found.seoSlug}`).expect(404);
    expect(ids(await catalogue(`tutorId=${tutorId}`))).toEqual([]);
  });
});
