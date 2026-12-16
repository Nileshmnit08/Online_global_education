/**
 * EDU-PERF-004: the single-statement `getCourseCatalogueItem` must answer exactly as the multi-query
 * `getCourseCatalogueItems` does. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL.
 */
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { PrismaLearningContentRepository } from '../learning-content.repository';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('getCourseCatalogueItem (real database)', () => {
  let prisma: PrismaService;
  let repo: PrismaLearningContentRepository;
  let userId: string;
  let subjectId: string;
  let levelId: string;
  const run = Date.now().toString(36);
  let n = 0;
  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const course = (status = 'DRAFT', withSubject = true) =>
    id(
      `insert into courses (course_code, title, slug, subject_id, education_level_id, status, updated_at)
       values ($1,'Catalogue test',$1,$2::uuid,$3::uuid,$4,now()) returning id::text`,
      `CI-${run}-${n++}`, withSubject ? subjectId : null, withSubject ? levelId : null, status,
    );
  const version = (courseId: string, no: number, status: string) =>
    id(`insert into course_versions (course_id, version_number, status) values ($1::uuid,$2,$3) returning id::text`, courseId, no, status);
  const mod = (courseId: string, versionId: string, no: number) =>
    id(
      `insert into course_modules (course_id, course_version_id, title, sequence_order, sequence_number, status, created_by)
       values ($1::uuid,$2::uuid,'M',$3,$3,'DRAFT',$4::uuid) returning id::text`,
      courseId, versionId, no, userId,
    );
  const lesson = (moduleId: string, no: number, preview: boolean) =>
    prisma.$executeRawUnsafe(
      `insert into course_lessons (module_id, title, lesson_type, sequence_number, is_preview, status, created_by)
       values ($1::uuid,'L','TEXT',$2,$3,'DRAFT',$4::uuid)`,
      moduleId, no, preview, userId,
    );

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new PrismaLearningContentRepository(prisma);
    userId = await id(`insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`, `cat-${run}@example.test`);
    subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Catalogue subject','GENERAL',now()) returning id::text`, `CS-${run}`);
    levelId = await id('select id::text from education_levels limit 1');
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  const same = async (courseId: string) => {
    const [many] = await repo.getCourseCatalogueItems([courseId]);
    const one = await repo.getCourseCatalogueItem(courseId);
    expect(one).toEqual(many);
    return one!;
  };

  it('is null for a course that does not exist', async () => {
    expect(await repo.getCourseCatalogueItem(randomUUID())).toBeNull();
  });

  it('matches for a course with no versions and no subject', async () => {
    const item = await same(await course('DRAFT', false));
    expect(item.moduleCount).toBe(0);
    expect(item.publishedVersionId).toBeNull();
  });

  it('counts the latest version when nothing is published', async () => {
    const c = await course();
    const v1 = await version(c, 1, 'ARCHIVED');
    const v2 = await version(c, 2, 'DRAFT');
    await lesson(await mod(c, v1, 1), 1, false);
    const m = await mod(c, v2, 1);
    await lesson(m, 1, true);
    await lesson(m, 2, false);
    const item = await same(c);
    expect(item).toMatchObject({ moduleCount: 1, lessonCount: 2, previewLessonCount: 1, publishedVersionId: null });
  });

  it('counts the published version, not a newer draft', async () => {
    const c = await course('PUBLISHED');
    const v1 = await version(c, 1, 'PUBLISHED');
    const v2 = await version(c, 2, 'DRAFT');
    const m1 = await mod(c, v1, 1);
    await lesson(m1, 1, true);
    await mod(c, v2, 1);
    await lesson(await mod(c, v2, 2), 1, false);
    const item = await same(c);
    expect(item).toMatchObject({ publishedVersionId: v1, publishedVersionNumber: 1, moduleCount: 1, lessonCount: 1, previewLessonCount: 1 });
  });

  it('lists required prerequisites and hides the title of one that is not published', async () => {
    const c = await course();
    const live = await course('PUBLISHED');
    const hidden = await course('DRAFT');
    for (const p of [live, hidden]) {
      await prisma.$executeRawUnsafe(`insert into course_prerequisites (course_id, prerequisite_course_id, requirement_type) values ($1::uuid,$2::uuid,'REQUIRED')`, c, p);
    }
    const optional = await course('PUBLISHED');
    await prisma.$executeRawUnsafe(`insert into course_prerequisites (course_id, prerequisite_course_id, requirement_type) values ($1::uuid,$2::uuid,'RECOMMENDED')`, c, optional);
    const item = await same(c);
    const prerequisites = item.prerequisites ?? [];
    expect(prerequisites).toHaveLength(2);
    expect(prerequisites.find((p) => p.id === hidden)?.title).toBeNull();
    expect(prerequisites.find((p) => p.id === live)?.title).toBe('Catalogue test');
  });
});
