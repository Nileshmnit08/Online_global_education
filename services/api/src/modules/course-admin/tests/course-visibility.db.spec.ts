/**
 * Who may see a course that is not published (security hotfix): the whole application against the real schema.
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

(url ? describe : describe.skip)('course visibility (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `cv${Date.now().toString(36)}`;
  const email = (name: string) => `${run}-${name}@example.test`;
  const PASSWORD = 'Local-Only!Passw0rd';

  type Seeded = { id: string; moduleId: string; lessonId: string };
  const courses = {} as Record<'published' | 'draft' | 'archived', Seeded>;
  const tokens = {} as Record<'student' | 'tutor' | 'admin', string>;
  const HIDDEN = ['draft', 'archived'] as const;

  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(`/api/v1${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const tokenFor = async (name: string) =>
    (await request(app.getHttpServer()).post('/api/v1/identity/login').send({ identifier: email(name), password: PASSWORD }).expect(200))
      .body.data.accessToken as string;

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
    const adminId = (await bootstrapAdmin(prisma, email('admin'), PASSWORD)).userId;
    tokens.admin = await tokenFor('admin');

    for (const role of ['student', 'tutor'] as const) {
      await request(app.getHttpServer())
        .post('/api/v1/identity/register')
        .send({ email: email(role), password: PASSWORD, role: role.toUpperCase() })
        .expect(201);
      tokens[role] = await tokenFor(role);
    }

    for (const kind of ['published', ...HIDDEN] as const) {
      const course = await prisma.course.create({
        data: { title: `${run} ${kind}`, slug: `${run}-${kind}`, courseCode: `${run}-${kind}`, status: kind.toUpperCase() },
      });
      // Every course has a published version with a preview lesson, so only the course status protects it.
      const version = await prisma.courseVersion.create({ data: { courseId: course.id, versionNumber: 1, status: 'PUBLISHED' } });
      const mod = await prisma.courseModule.create({ data: { courseId: course.id, courseVersionId: version.id, title: 'Module' } });
      const lesson = await prisma.courseLesson.create({
        data: { moduleId: mod.id, title: 'Lesson', lessonType: 'TEXT', sequenceNumber: 1, isPreview: true, createdBy: adminId },
      });
      courses[kind] = { id: course.id, moduleId: mod.id, lessonId: lesson.id };
    }
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  const audiences = () =>
    [
      ['a visitor', undefined],
      ['a student', tokens.student],
      ['an unrelated tutor', tokens.tutor],
    ] as const;

  it('lists only published courses on both public lists, whatever the query says', async () => {
    for (const [who, token] of [...audiences(), ['an administrator', tokens.admin] as const]) {
      const res = await get(`/academic/courses?search=${run}&limit=50`, token).expect(200);
      expect([who, res.body.data.total, res.body.data.items.map((c: { id: string }) => c.id)]).toEqual([who, 1, [courses.published.id]]);
    }
    for (const [who, token] of audiences()) {
      for (const query of ['', '&status=DRAFT', '&status=ARCHIVED', '&includeUnpublished=true']) {
        const res = await get(`/courses/catalogue?search=${run}${query}`, token);
        const ids = (res.body.data?.items ?? []).map((c: { id: string }) => c.id);
        expect([who, query, ids.filter((id: string) => id !== courses.published.id)]).toEqual([who, query, []]);
      }
    }
  });

  it('refuses a draft or archived course by ID to everyone without access to it', async () => {
    for (const kind of HIDDEN) {
      const { id, lessonId } = courses[kind];
      for (const path of [`/academic/courses/${id}/structure`, `/courses/${id}`, `/courses/${id}/content`, `/lessons/${lessonId}`]) {
        for (const [who, token] of audiences()) {
          const res = await get(path, token);
          expect([who, kind, path, res.status]).toEqual([who, kind, path, 403]);
        }
      }
    }
  });

  it('refuses the lessons and versions of a hidden course to signed-in people without access', async () => {
    for (const kind of HIDDEN) {
      const { id, moduleId } = courses[kind];
      for (const path of [`/modules/${moduleId}/lessons`, `/courses/${id}/modules`, `/courses/${id}/versions`]) {
        await get(path).expect(401);
        await get(path, tokens.student).expect(403);
        await get(path, tokens.tutor).expect(403);
        await get(path, tokens.admin).expect(200);
      }
    }
    await get(`/modules/${courses.published.moduleId}/lessons`, tokens.student).expect(200);
  });

  it('keeps published courses readable and leaves every status to administrators only', async () => {
    for (const [, token] of audiences()) {
      await get(`/courses/${courses.published.id}`, token).expect(200);
      await get(`/lessons/${courses.published.lessonId}`, token).expect(200);
    }
    for (const kind of HIDDEN) await get(`/courses/${courses[kind].id}`, tokens.admin).expect(200);

    await get('/admin/courses').expect(401);
    await get('/admin/courses', tokens.student).expect(403);
    await get('/admin/courses', tokens.tutor).expect(403);
    const all = await get(`/admin/courses?search=${run}`, tokens.admin).expect(200);
    expect(all.body.data.total).toBe(3);
  });
});
