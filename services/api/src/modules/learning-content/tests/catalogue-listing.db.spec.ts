/**
 * The public course list against the real schema (EDU-WEB-034).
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

(url ? describe : describe.skip)('public course list (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `cl${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  let admin: string;
  const course = {} as Record<'live' | 'draft' | 'archived', string>;

  const http = () => request(app.getHttpServer());
  const post = async (path: string, body: object = {}) => {
    const res = await http().post(`/api/v1${path}`).set('Authorization', `Bearer ${admin}`).send(body);
    if (res.status >= 300) throw new Error(`${path} → ${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  const list = async (query: string) => (await http().get(`/api/v1/courses/catalogue?limit=50&${query}`).expect(200)).body.data;
  const ids = async (query: string) => (await list(query)).items.map((c: { id: string }) => c.id);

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
    await bootstrapAdmin(prisma, `${run}@example.test`, PASSWORD);
    admin = (await http().post('/api/v1/identity/login').send({ identifier: `${run}@example.test`, password: PASSWORD }).expect(200)).body.data.accessToken;

    const options = (await http().get('/api/v1/admin/courses/options').set('Authorization', `Bearer ${admin}`).expect(200)).body.data;
    const subjectId = (await post('/admin/courses/subjects', { name: `${run} subject` })).id;
    const levelId = (await post('/admin/courses/levels', { name: `${run} level`, pathwayId: options.pathways[0].id })).id;
    for (const name of ['live', 'draft', 'archived'] as const) {
      course[name] = (await post('/admin/courses', { title: `${run} ${name}`, description: `${run} about refraction`, subjectId, educationLevelId: levelId })).id;
      const moduleId = (await post(`/courses/${course[name]}/modules`, { title: 'Start here' })).id;
      await post(`/modules/${moduleId}/lessons`, { title: 'One', lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: 'One' }, sequenceNumber: 1 }] });
      if (name !== 'draft') await post(`/admin/courses/${course[name]}/publish`);
    }
    await post(`/admin/courses/${course.archived}/archive`);
  }, 90000);

  afterAll(async () => {
    await app?.close();
  });

  it('lists published courses only, found by title, code or description', async () => {
    const code = (await prisma.course.findUniqueOrThrow({ where: { id: course.live } })).courseCode!;
    for (const term of [`${run} live`, code, 'about refraction']) {
      expect(await ids(`search=${encodeURIComponent(term)}`)).toContain(course.live);
    }
    const all = await ids(`search=${run}`);
    expect(all).toEqual([course.live]);
  });

  it('still answers when a lesson has no recorded author', async () => {
    // The column allows it, and one such row used to fail the list for everybody.
    const changed = await prisma.$executeRaw`UPDATE course_lessons SET created_by = NULL WHERE module_id IN
      (SELECT m.id FROM course_modules m JOIN course_versions v ON v.id = m.course_version_id WHERE v.course_id = ${course.live}::uuid)`;
    expect(changed).toBeGreaterThan(0);

    const found = (await list(`search=${run}`)).items;
    expect(found).toEqual([expect.objectContaining({ id: course.live, lessonCount: 1 })]);
    await http().get(`/api/v1/courses/${course.live}`).expect(200);
  });
});
