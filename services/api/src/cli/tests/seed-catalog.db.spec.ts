/**
 * EDU-CATALOG-001 seed against the real schema, plus the schema limits its audit reports.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('catalogue seed (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../database/prisma.service').PrismaService;
  const script = require(resolve(__dirname, '../../../scripts/seed-catalog.js'));
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';
    const { AppModule } = await import('../../app.module');
    const { PrismaService } = await import('../../database/prisma.service');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
  }, 90000);

  afterAll(async () => {
    await app?.close();
  });

  const counts = async () => ({
    subjects: await prisma.subject.count(), levels: await prisma.educationLevel.count(), courses: await prisma.course.count(),
    prerequisites: await prisma.coursePrerequisite.count(), users: await prisma.user.count(), enrolments: await prisma.studentCourseEnrolment.count(),
  });

  it('previews without writing, then creates 24 drafts once and changes nothing on a second run', async () => {
    const seed = JSON.parse(readFileSync(script.SEED_FILE, 'utf8'));
    expect(script.validate(seed)).toEqual([]);
    const existing = await prisma.course.create({ data: { title: 'Python Programming', slug: `kept-${Date.now()}`, status: 'PUBLISHED' } });
    const before = await counts();

    const preview = await script.seedCatalog(prisma, seed);
    expect(preview.courses).toHaveLength(23);
    expect(preview.skipped).toEqual(['OGE-015']);
    expect(await counts()).toEqual(before);

    const first = await script.seedCatalog(prisma, seed, true);
    expect(first.courses).toHaveLength(23);
    const after = await counts();
    expect([after.courses - before.courses, after.users, after.enrolments]).toEqual([23, before.users, before.enrolments]);

    const second = await script.seedCatalog(prisma, seed, true);
    expect([second.subjects, second.levels, second.courses, second.prerequisites]).toEqual([[], [], [], 0]);
    expect(await counts()).toEqual(after);
    expect(await prisma.course.findUnique({ where: { id: existing.id } })).toEqual(existing);

    const made = await prisma.course.findMany({ where: { courseCode: { startsWith: 'OGE-' } } });
    expect(made.every((c) => c.status === 'DRAFT' && c.subjectId && c.educationLevelId)).toBe(true);
    expect(await prisma.coursePrerequisite.count({ where: { requirementType: 'REQUIRED', courseId: { in: made.map((c) => c.id) } } })).toBe(0);
    const listed = (await http().get('/api/v1/courses/catalogue?limit=50').expect(200)).body.data.items.map((c: { id: string }) => c.id);
    expect(made.filter((c) => listed.includes(c.id))).toEqual([]);
  }, 90000);

  it('produces the same records through SQL for a database console, and is safe to run twice', async () => {
    const seed = JSON.parse(readFileSync(script.SEED_FILE, 'utf8'));
    const shape = async () => (await prisma.course.findMany({
      where: { courseCode: { startsWith: 'OGE-' } }, orderBy: { courseCode: 'asc' },
      include: { subject: true, educationLevel: true, prerequisites: { include: { prerequisiteCourse: true } } },
    })).map((c) => [c.courseCode, c.slug, c.title, c.status, c.subject?.code, c.educationLevel?.code, c.difficultyLevel, Number(c.estimatedDurationHours), c.prerequisites.map((p) => `${p.requirementType}:${p.prerequisiteCourse.courseCode}`).sort()]);
    const viaScript = await shape();

    await prisma.course.deleteMany({ where: { courseCode: { startsWith: 'OGE-' } } });
    await prisma.educationLevel.deleteMany({ where: { code: { in: ['PRIMARY', 'MIDDLE', 'HIGH'] } } });
    await prisma.subject.deleteMany({ where: { code: { in: seed.subjects.map((s: { code: string }) => s.code) } } });

    await prisma.$executeRawUnsafe(script.seedSql(seed));
    expect(await shape()).toEqual(viaScript);
    const after = await counts();
    await prisma.$executeRawUnsafe(script.seedSql(seed));
    expect(await counts()).toEqual(after);
  }, 90000);

  it('confirms the two schema limits that block curriculum offerings', async () => {
    await expect(prisma.educationSystem.create({ data: { code: `SYS${Date.now()}`, name: 'Probe' } })).rejects.toThrow(/vertical_id|null constraint|Null constraint/i);
    const level = await prisma.educationLevel.findFirstOrThrow({ where: { code: 'HIGH' } });
    await prisma.grade.create({ data: { educationLevelId: level.id, label: 'Grade 9' } });
    await expect(prisma.grade.create({ data: { educationLevelId: level.id, label: 'Grade 10' } })).rejects.toThrow(/Unique constraint/i);
  });
});
