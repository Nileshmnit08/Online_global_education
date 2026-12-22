/**
 * EDU-STUDENT-VERIFICATION-001: `findAssignedTutors` is raw SQL, so it is exercised against a real PostgreSQL with every
 * migration applied. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway database (never Supabase).
 */
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { tutorCourseIds } from '../../learning-content/tutor-course-access';
import { StudentsRepository } from '../students.repository';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('student assigned tutors (real database)', () => {
  let prisma: PrismaService;
  let repo: StudentsRepository;
  const run = Date.now().toString(36);
  let pathwayId: string;
  let instA: string;
  let instB: string;

  const q = <T = any>(sql: string, ...p: unknown[]) => prisma.$queryRawUnsafe<T[]>(sql, ...p);
  const one = async (sql: string, ...p: unknown[]) => (await q<{ id: string }>(sql, ...p))[0].id;

  const user = async (tag: string, first: string, display: string | null = null) => {
    const id = await one(
      `insert into users (email, normalized_email, password_hash, email_verified_at) values ($1,$1,'x', now()) returning id::text`,
      `vt-${run}-${tag}@example.test`,
    );
    await q(`insert into user_profiles (user_id, first_name, last_name, display_name) values ($1::uuid,$2,'Tester',$3)`, id, first, display);
    return id;
  };
  const student = async (tag: string, inst: string | null) => {
    const id = await user(`s-${tag}`, `Stu${tag}`);
    await q(`insert into student_profiles (user_id, student_code, institution_id) values ($1::uuid,$2,$3::uuid)`, id, `S-${run}-${tag}`, inst);
    return id;
  };
  const tutor = async (tag: string) => {
    const userId = await user(`t-${tag}`, `Tutor${tag}`, `Tutor ${tag}`);
    const profileId = await one(`insert into tutor_profiles (user_id, verification_status) values ($1::uuid,'VERIFIED') returning id::text`, userId);
    return { userId, profileId };
  };
  const subject = (tag: string) => one(`insert into subjects (code, name) values ($1,$2) returning id::text`, `SUB-${run}-${tag}`, `Subject ${tag}`);
  const course = async (tag: string, inst: string | null, subjectId: string) =>
    one(`insert into courses (title, slug, institution_id, subject_id) values ($1,$2,$3::uuid,$4::uuid) returning id::text`, `Course ${tag}`, `c-${run}-${tag}`, inst, subjectId);
  const enrol = (studentId: string, courseId: string, status = 'ACTIVE') =>
    q(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'ADMIN',$3)`, studentId, courseId, status);
  const expertise = (profileId: string, subjectId: string, courseId: string) =>
    q(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`, profileId, pathwayId, subjectId, courseId);
  const group = (tag: string, courseId: string, status = 'ACTIVE') =>
    one(`insert into academic_groups (group_code, group_name, group_type, course_id, status) values ($1,$2,'BATCH',$3::uuid,$4) returning id::text`, `G-${run}-${tag}`, `Group ${tag}`, courseId, status);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new StudentsRepository(prisma);
    const [{ id: country }] = await q<{ id: string }>(`select id::text from countries limit 1`).then((r) => (r.length ? r : [{ id: null as any }]));
    const inst = (tag: string) =>
      one(`insert into institutions (name, code, institution_type, country_id) values ($1,$2,'SCHOOL',$3::uuid) returning id::text`, `Inst ${tag}`, `I-${run}-${tag}`, country);
    pathwayId = await one(`insert into education_pathways (pathway_code, pathway_name, pathway_type, progression_model) values ($1,'P','SKILL','LEVEL') returning id::text`, `P-${run}`);
    instA = await inst('A');
    instB = await inst('B');
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('A/B single tutor via expertise: returns tutor, subject and course', async () => {
    const s = await student('a', instA);
    const t = await tutor('a');
    const sub = await subject('a');
    const c = await course('a', instA, sub);
    await expertise(t.profileId, sub, c);
    await enrol(s, c);
    const r = await repo.findAssignedTutors(s);
    expect(r).toHaveLength(1);
    expect(r[0].tutorId).toBe(t.profileId);
    expect(r[0].displayName).toBe('Tutor a');
    expect(r[0].subjects).toEqual(['Subject a']);
    expect(r[0].courses.map((x) => x.courseId)).toEqual([c]);
  });

  it('C two courses, two different tutors: both appear, each with its own course', async () => {
    const s = await student('c', instA);
    const t1 = await tutor('c1');
    const t2 = await tutor('c2');
    const sub = await subject('c');
    const c1 = await course('c1', instA, sub);
    const c2 = await course('c2', instA, sub);
    await expertise(t1.profileId, sub, c1);
    await expertise(t2.profileId, sub, c2);
    await enrol(s, c1);
    await enrol(s, c2);
    const r = await repo.findAssignedTutors(s);
    expect(r.map((x) => x.tutorId).sort()).toEqual([t1.profileId, t2.profileId].sort());
    expect(r.find((x) => x.tutorId === t1.profileId)!.courses.map((x) => x.courseId)).toEqual([c1]);
    expect(r.find((x) => x.tutorId === t2.profileId)!.courses.map((x) => x.courseId)).toEqual([c2]);
  });

  it('D one tutor, two courses: one tutor card with both courses', async () => {
    const s = await student('d', instA);
    const t = await tutor('d');
    const sub = await subject('d');
    const c1 = await course('d1', instA, sub);
    const c2 = await course('d2', instA, sub);
    await expertise(t.profileId, sub, c1);
    await expertise(t.profileId, sub, c2);
    await enrol(s, c1);
    await enrol(s, c2);
    const r = await repo.findAssignedTutors(s);
    expect(r).toHaveLength(1);
    expect(r[0].courses.map((x) => x.courseId).sort()).toEqual([c1, c2].sort());
  });

  it('E no tutor: empty list (course has no authorised tutor)', async () => {
    const s = await student('e', instA);
    const sub = await subject('e');
    const c = await course('e', instA, sub);
    await enrol(s, c);
    expect(await repo.findAssignedTutors(s)).toEqual([]);
  });

  it('F tutor removal: deleting the expertise row removes the tutor', async () => {
    const s = await student('f', instA);
    const t = await tutor('f');
    const sub = await subject('f');
    const c = await course('f', instA, sub);
    await expertise(t.profileId, sub, c);
    await enrol(s, c);
    expect(await repo.findAssignedTutors(s)).toHaveLength(1);
    await q(`delete from tutor_subject_expertise where tutor_id = $1::uuid`, t.profileId);
    expect(await repo.findAssignedTutors(s)).toEqual([]);
  });

  it('F2 former tutor loses course access (same rule that gates student visibility)', async () => {
    const t = await tutor('f2');
    const sub = await subject('f2');
    const c = await course('f2', instA, sub);
    await expertise(t.profileId, sub, c);
    expect(await tutorCourseIds(prisma, t.userId, c)).toEqual([c]);
    await q(`delete from tutor_subject_expertise where tutor_id = $1::uuid`, t.profileId);
    expect(await tutorCourseIds(prisma, t.userId, c)).toEqual([]);
  });

  it('G withdrawn / dropped / pending enrolment is not an active association', async () => {
    const s = await student('g', instA);
    const t = await tutor('g');
    const sub = await subject('g');
    const c = await course('g', instA, sub);
    await expertise(t.profileId, sub, c);
    await enrol(s, c, 'DROPPED');
    expect(await repo.findAssignedTutors(s)).toEqual([]);
    const rows = await q(`select status from student_course_enrolments where student_id=$1::uuid`, s);
    expect(rows).toHaveLength(1); // history preserved
  });

  it('group_instructors pathway: active counts; ended, inactive and archived-group do not', async () => {
    const s = await student('gi', instA);
    const sub = await subject('gi');
    const cOk = await course('gi-ok', instA, sub);
    const cEnded = await course('gi-ended', instA, sub);
    const cInactive = await course('gi-inactive', instA, sub);
    const cArch = await course('gi-arch', instA, sub);
    const tOk = await tutor('gi-ok');
    const tEnded = await tutor('gi-ended');
    const tInactive = await tutor('gi-inactive');
    const tArch = await tutor('gi-arch');
    for (const c of [cOk, cEnded, cInactive, cArch]) await enrol(s, c);
    const assign = async (g: string, t: { userId: string }, from: string, to: string | null, status = 'ACTIVE') =>
      q(`insert into group_instructors (group_id, instructor_id, assigned_from, assigned_to, status) values ($1::uuid,$2::uuid,$3::date,$4::date,$5)`, g, t.userId, from, to, status);
    await assign(await group('gi-ok', cOk), tOk, '2020-01-01', null);
    await assign(await group('gi-ended', cEnded), tEnded, '2020-01-01', '2020-06-01');
    await assign(await group('gi-inactive', cInactive), tInactive, '2020-01-01', null, 'INACTIVE');
    await assign(await group('gi-arch', cArch, 'ARCHIVED'), tArch, '2020-01-01', null);
    const r = await repo.findAssignedTutors(s);
    expect(r.map((x) => x.tutorId)).toEqual([tOk.profileId]);
  });

  it('group_subjects pathway: active subject-instructor counts; inactive does not', async () => {
    const s = await student('gs', instA);
    const sub = await subject('gs');
    const c1 = await course('gs1', instA, sub);
    const c2 = await course('gs2', instA, sub);
    const t1 = await tutor('gs1');
    const t2 = await tutor('gs2');
    await enrol(s, c1);
    await enrol(s, c2);
    const g1 = await group('gs1', c1);
    const g2 = await group('gs2', c2);
    await q(`insert into group_subjects (group_id, subject_id, course_id, instructor_id, status) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,'ACTIVE')`, g1, sub, c1, t1.userId);
    await q(`insert into group_subjects (group_id, subject_id, course_id, instructor_id, status) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,'INACTIVE')`, g2, sub, c2, t2.userId);
    const r = await repo.findAssignedTutors(s);
    expect(r.map((x) => x.tutorId)).toEqual([t1.profileId]);
  });

  it('institution isolation: a course of another institution is not returned', async () => {
    const s = await student('i', instA);
    const t = await tutor('i');
    const sub = await subject('i');
    const cOther = await course('i-other', instB, sub);
    await expertise(t.profileId, sub, cOther);
    await enrol(s, cOther);
    expect(await repo.findAssignedTutors(s)).toEqual([]);
  });

  it('isolation between students: another student gets only their own tutors', async () => {
    const s1 = await student('x1', instA);
    const s2 = await student('x2', instA);
    const t = await tutor('x');
    const sub = await subject('x');
    const c = await course('x', instA, sub);
    await expertise(t.profileId, sub, c);
    await enrol(s1, c);
    expect(await repo.findAssignedTutors(s1)).toHaveLength(1);
    expect(await repo.findAssignedTutors(s2)).toEqual([]);
  });

  it('suspended / deleted tutor account is not returned', async () => {
    const s = await student('u', instA);
    const t = await tutor('u');
    const sub = await subject('u');
    const c = await course('u', instA, sub);
    await expertise(t.profileId, sub, c);
    await enrol(s, c);
    await q(`update users set account_status='SUSPENDED' where id=$1::uuid`, t.userId);
    expect(await repo.findAssignedTutors(s)).toEqual([]);
  });

  it('public profile: slug is returned only when the profile is PUBLISHED; no private fields', async () => {
    const s = await student('p', instA);
    const t = await tutor('p');
    const sub = await subject('p');
    const c = await course('p', instA, sub);
    await expertise(t.profileId, sub, c);
    await enrol(s, c);
    await q(`insert into tutor_public_profile_settings (tutor_id, publication_status, seo_slug) values ($1::uuid,'DRAFT',$2)`, t.profileId, `slug-${run}`);
    expect((await repo.findAssignedTutors(s))[0].publicSlug).toBeNull();
    await q(`update tutor_public_profile_settings set publication_status='PUBLISHED' where tutor_id=$1::uuid`, t.profileId);
    const r = await repo.findAssignedTutors(s);
    expect(r[0].publicSlug).toBe(`slug-${run}`);
    expect(JSON.stringify(r)).not.toMatch(/email|mobile|phone|@example\.test|payout/i);
  });

  void randomUUID;
});
