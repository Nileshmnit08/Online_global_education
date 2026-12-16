/**
 * The tutor-course and file-grant rules are database queries, so they are tested against a real database.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { PrismaLearningContentRepository } from '../learning-content.repository';
import { tutorCourseIds, tutorTeachingStats } from '../tutor-course-access';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('tutor course access (real database)', () => {
  let prisma: PrismaService;
  let repo: PrismaLearningContentRepository;
  let courseA: string;
  let courseB: string;
  let subjectId: string;
  let pathwayId: string;
  const run = Date.now().toString(36);
  let n = 0;

  const id = async (sql: string, ...args: unknown[]) =>
    (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;

  const tutor = async () => {
    const email = `access-${run}-${n++}@example.test`;
    const userId = await id(
      `insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`,
      email,
    );
    const profileId = await id(`insert into tutor_profiles (user_id) values ($1::uuid) returning id::text`, userId);
    return { userId, profileId };
  };
  const group = async (courseId: string, status = 'ACTIVE') =>
    id(
      `insert into academic_groups (group_code, group_name, group_type, status, course_id)
       values ($1,'G','BATCH',$2,$3::uuid) returning id::text`,
      `T-${run}-${n++}`,
      status,
      courseId,
    );
  const instruct = (userId: string, groupId: string, until: string | null = null, status = 'ACTIVE') =>
    prisma.$executeRawUnsafe(
      `insert into group_instructors (group_id, instructor_id, assigned_from, assigned_to, status)
       values ($1::uuid,$2::uuid,'2020-01-01',$3::date,$4)`,
      groupId,
      userId,
      until,
      status,
    );
  const can = (userId: string, courseId: string) => repo.isTutorAssignedToCourse(userId, courseId);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new PrismaLearningContentRepository(prisma);
    pathwayId = await id('select id::text from education_pathways limit 1');
    subjectId = await id(
      `insert into subjects (code, name, subject_category, updated_at) values ($1,'Access test','GENERAL',now()) returning id::text`,
      `AC-${run}`,
    );
    const course = () =>
      id(
        `insert into courses (course_code, title, slug, subject_id, updated_at) values ($1,'Access test',$1,$2::uuid,now()) returning id::text`,
        `AC-${run}-${n++}`,
        subjectId,
      );
    courseA = await course();
    courseB = await course();
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('gives an administrator-assigned tutor that course only', async () => {
    const t = await tutor();
    await prisma.$executeRawUnsafe(
      `insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id)
       values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`,
      t.profileId,
      pathwayId,
      subjectId,
      courseA,
    );
    expect(await can(t.userId, courseA)).toBe(true);
    expect(await can(t.userId, courseB)).toBe(false);
  });

  it('gives a group instructor the course of that group only', async () => {
    const t = await tutor();
    await instruct(t.userId, await group(courseA));
    expect(await can(t.userId, courseA)).toBe(true);
    expect(await can(t.userId, courseB)).toBe(false);
  });

  it('gives a group subject instructor the named course only', async () => {
    const t = await tutor();
    const g = await group(courseA);
    await prisma.$executeRawUnsafe(
      `insert into group_subjects (group_id, subject_id, course_id, instructor_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`,
      g,
      subjectId,
      courseB,
      t.userId,
    );
    expect(await can(t.userId, courseB)).toBe(true);
    expect(await can(t.userId, courseA)).toBe(false);
  });

  it('ignores ended, inactive and archived group assignments', async () => {
    const ended = await tutor();
    await instruct(ended.userId, await group(courseA), '2021-01-01');
    const inactive = await tutor();
    await instruct(inactive.userId, await group(courseA), null, 'INACTIVE');
    const archived = await tutor();
    await instruct(archived.userId, await group(courseA, 'ARCHIVED'));
    for (const t of [ended, inactive, archived]) expect(await can(t.userId, courseA)).toBe(false);
  });

  it('lists exactly the courses it grants, from all three kinds of link', async () => {
    const t = await tutor();
    await instruct(t.userId, await group(courseA));
    const g = await group(courseA);
    await prisma.$executeRawUnsafe(
      `insert into group_subjects (group_id, subject_id, course_id, instructor_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`,
      g,
      subjectId,
      courseB,
      t.userId,
    );
    expect((await tutorCourseIds(prisma, t.userId)).sort()).toEqual([courseA, courseB].sort());
    expect(await tutorCourseIds(prisma, (await tutor()).userId)).toEqual([]);
  });

  it('answers in a single statement however many kinds of link the tutor has (EDU-PERF-004)', async () => {
    const t = await tutor();
    await instruct(t.userId, await group(courseA));
    const raw = jest.spyOn(prisma, '$queryRaw');
    const profileRead = jest.spyOn(prisma.tutorProfile, 'findUnique');
    const found = await tutorCourseIds(prisma, t.userId);
    const one = await tutorCourseIds(prisma, t.userId, courseA);
    const none = await tutorCourseIds(prisma, t.userId, courseB);
    expect(found).toEqual([courseA]);
    expect(one).toEqual([courseA]);
    expect(none).toEqual([]);
    expect(raw).toHaveBeenCalledTimes(3); // one statement per question
    expect(profileRead).not.toHaveBeenCalled();
    expect(await repo.listTutorCourseIds(t.userId)).toEqual([courseA]);
    raw.mockRestore();
    profileRead.mockRestore();
  });

  it('gives a user with no tutor profile nothing, even with group links to courses', async () => {
    const t = await tutor();
    await prisma.$executeRawUnsafe(`delete from tutor_profiles where id = $1::uuid`, t.profileId);
    await instruct(t.userId, await group(courseA));
    expect(await tutorCourseIds(prisma, t.userId)).toEqual([]);
    expect(await can(t.userId, courseA)).toBe(false);
  });

  it('counts courses for many tutors in one query exactly as the per-tutor rule does', async () => {
    const all = await tutor(); // expertise + group + group subject
    await prisma.$executeRawUnsafe(
      `insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`,
      all.profileId,
      pathwayId,
      subjectId,
      courseA,
    );
    const g = await group(courseA);
    await prisma.$executeRawUnsafe(
      `insert into group_subjects (group_id, subject_id, course_id, instructor_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`,
      g,
      subjectId,
      courseB,
      all.userId,
    );
    const ended = await tutor();
    await instruct(ended.userId, await group(courseA), '2021-01-01');
    const archived = await tutor();
    await instruct(archived.userId, await group(courseA, 'ARCHIVED'));
    const grouped = await tutor();
    await instruct(grouped.userId, await group(courseB));
    const nobody = randomUUID();

    const ids = [all.userId, ended.userId, archived.userId, grouped.userId, nobody];
    const stats = await tutorTeachingStats(prisma, ids, ['ACTIVE']);
    for (const userId of ids) {
      const expected = (await tutorCourseIds(prisma, userId)).length;
      expect(stats.get(userId)?.courses ?? 0).toBe(expected);
    }
    expect(stats.get(all.userId)).toEqual({ courses: 2, students: 0 });
    expect(await tutorTeachingStats(prisma, [], ['ACTIVE'])).toEqual(new Map());
  });

  it('gives no access to an unknown user', async () => {
    expect(await can(randomUUID(), courseA)).toBe(false);
  });
});
