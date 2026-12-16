/**
 * EDU-PERF-006: the tutor dashboard summary and the paged student roster are totalled by PostgreSQL. These tests pin
 * what the browser used to compute from the full payloads, against a real database:
 *  - hand-computed counts, status tallies, the five oldest pending submissions and the latest activity;
 *  - which assignments and students count (DRAFT/CANCELLED, other tutors', pending or dropped enrolments are out);
 *  - paging, search (literal, never a pattern), course/progress/attention filters, ordering and totals;
 *  - field-by-field parity with the old paths (`TutorWorkspaceService.students`, the analytics overview);
 *  - tutor isolation: nothing another tutor owns appears, whatever filter is sent;
 *  - the number of statements does not depend on how many rows there are.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../../../database/prisma.service';
import { PrismaLearningAnalyticsRepository } from '../../learning-analytics/learning-analytics.repository';
import { LearningAnalyticsService } from '../../learning-analytics/learning-analytics.service';
import { RecommendationService } from '../../learning-analytics/services/recommendation.service';
import { TutorRosterQueryDto } from '../dto/tutor-roster.dto';
import { TutorWorkspaceService } from '../tutor-workspace.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

describe('roster query validation', () => {
  const check = async (o: Record<string, unknown>) => (await validate(plainToInstance(TutorRosterQueryDto, o))).length;
  it('accepts a normal page request and rejects anything outside the bounds', async () => {
    expect(await check({ page: '2', pageSize: '25', q: 'ann', band: 'COMPLETE', attention: 'FLAGGED', sort: 'progress' })).toBe(0);
    expect(await check({})).toBe(0);
    expect(await check({ pageSize: '101' })).toBeGreaterThan(0);
    expect(await check({ pageSize: '0' })).toBeGreaterThan(0);
    expect(await check({ page: '0' })).toBeGreaterThan(0);
    expect(await check({ page: '1.5' })).toBeGreaterThan(0);
    expect(await check({ q: 'x'.repeat(101) })).toBeGreaterThan(0);
    expect(await check({ courseId: 'not-a-uuid' })).toBeGreaterThan(0);
    expect(await check({ band: 'UNKNOWN' })).toBeGreaterThan(0);
    expect(await check({ sort: 'name; drop table users' })).toBeGreaterThan(0);
    expect(await check({ attention: 'ALL' })).toBeGreaterThan(0);
  });
});

(url ? describe : describe.skip)('tutor dashboard summary and roster (real database)', () => {
  let prisma: PrismaService;
  let workspace: TutorWorkspaceService;
  let analytics: LearningAnalyticsService;
  const run = `ov-${Date.now().toString(36)}`;
  const statements: string[] = [];

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = (name: string) => id(`insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`, `${run}-${name}@example.test`);
  const named = async (name: string, first: string, last: string | null) => {
    const u = await user(name);
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,$3)`, u, first, last);
    return u;
  };
  const day = (d: number, h = 10) => new Date(Date.UTC(2026, 0, d, h));

  let tutorA: string; let tutorB: string; let tutorC: string; let tutorNone: string;
  let subjectId: string; let pathwayId: string;
  const s: Record<string, string> = {};
  const courses: Record<string, { id: string; version: string; lessons: string[]; title: string }> = {};
  const asg: Record<string, string> = {};

  const course = async (code: string, tutor: string | null) => {
    const title = `${run} ${code}`;
    const courseId = await id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$2,$1,$3::uuid,'PUBLISHED',now()) returning id::text`, `${run}-${code}`, title, subjectId);
    const version = await id(`insert into course_versions (course_id, version_number, status) values ($1::uuid,1,'PUBLISHED') returning id::text`, courseId);
    const module = await id(`insert into course_modules (course_id, course_version_id, title, status) values ($1::uuid,$2::uuid,'M','PUBLISHED') returning id::text`, courseId, version);
    const lessons: string[] = [];
    for (let i = 1; i <= 2; i++) lessons.push(await id(`insert into course_lessons (module_id, title, lesson_type, sequence_number, status) values ($1::uuid,'L','TEXT',$2,'PUBLISHED') returning id::text`, module, i));
    if (tutor) {
      const profile = await id(`select id::text from tutor_profiles where user_id = $1::uuid`, tutor);
      await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`, profile, pathwayId, subjectId, courseId);
    }
    return (courses[code] = { id: courseId, version, lessons, title });
  };
  const enrol = (student: string, c: string, status: string, createdAt: Date) =>
    exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status, created_at) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN',$4,$5)`, student, courses[c].id, courses[c].version, status, createdAt);
  const progress = (student: string, c: string, required: number, done: number) =>
    prisma.studentCourseProgress.create({ data: { studentId: student, courseId: courses[c].id, courseVersionId: courses[c].version, totalRequiredLessons: required, completedLessons: done } });
  const lesson = (student: string, c: string, i: number, lessonStatus: string) =>
    prisma.studentLessonProgress.create({ data: { studentId: student, lessonId: courses[c].lessons[i], courseVersionId: courses[c].version, lessonStatus } });
  const assignment = async (key: string, c: string, status: string, dueAt: Date, createdBy: string) => {
    const a = await prisma.assignment.create({ data: { courseId: courses[c].id, title: `${run} ${key}`, instructions: 'x', assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 100, startAt: day(1), dueAt, status, createdBy } });
    asg[key] = a.id;
  };
  const submission = (key: string, student: string, attempt: number, submissionStatus: string, submittedAt: Date | null, o: { late?: boolean; evaluation?: { status: string; at: Date } } = {}) =>
    prisma.assignmentSubmission.create({
      data: {
        assignmentId: asg[key], studentId: student, attemptNumber: attempt, submissionStatus, submittedAt, isLate: o.late ?? false,
        evaluations: o.evaluation ? { create: { evaluatorId: tutorA, marksObtained: 80, maximumMarks: 100, percentage: 80, evaluationStatus: o.evaluation.status, evaluatedAt: o.evaluation.at, publishedAt: o.evaluation.status === 'PUBLISHED' ? o.evaluation.at : null } } : undefined,
      },
    });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    prisma.$use(async (params, next) => { statements.push(`${params.model ?? 'raw'}.${params.action}`); return next(params); });
    workspace = new TutorWorkspaceService(prisma);
    analytics = new LearningAnalyticsService(new PrismaLearningAnalyticsRepository(prisma), {} as never, new RecommendationService());

    [tutorA, tutorB, tutorC, tutorNone] = await Promise.all(['tutor-a', 'tutor-b', 'tutor-c', 'tutor-none'].map(user));
    for (const t of [tutorA, tutorB, tutorC]) await exec(`insert into tutor_profiles (user_id) values ($1::uuid)`, t);
    subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Overview test','GENERAL',now()) returning id::text`, run);
    pathwayId = await id(`select id::text from education_pathways limit 1`);
    s.s1 = await named('s1', 'Anna', 'Zed'); s.s2 = await named('s2', 'Bela', null); s.s3 = await named('s3', 'Chen', 'Yu');
    s.s4 = await named('s4', 'Dev', 'Xu'); s.s5 = await user('s5'); s.s6 = await named('s6', 'Eve', 'Other'); s.s7 = await user('s7');
    await course('a1', tutorA); await course('a2', tutorA); await course('b1', tutorB); await course('c1', tutorC);

    // Enrolments (newest first by the day given): s1 on both of A's courses and on B's; s5 never counts; s7 has no profile.
    await enrol(s.s1, 'a1', 'ACTIVE', day(10)); await enrol(s.s1, 'a2', 'COMPLETED', day(12)); await enrol(s.s1, 'b1', 'ACTIVE', day(30));
    await enrol(s.s2, 'a1', 'ACTIVE', day(11)); await enrol(s.s3, 'a1', 'ACTIVE', day(13)); await enrol(s.s4, 'a1', 'ACTIVE', day(14)); await enrol(s.s4, 'a2', 'ACTIVE', day(9));
    await enrol(s.s5, 'a1', 'PENDING', day(20)); await enrol(s.s5, 'a2', 'DROPPED', day(21));
    await enrol(s.s6, 'b1', 'ACTIVE', day(15));
    await enrol(s.s7, 'a2', 'ACTIVE', day(8));

    // Progress. s1: a1 1/2, a2 2/2 (so 3 of 4 = 75%; b1 is another tutor's and is left out). s2: nothing recorded (unknown).
    // s3: 0/2 (not started). s4: a1 2/2, a2 2/2 (100%). s7: a2 1/2.
    await progress(s.s1, 'a1', 2, 1); await progress(s.s1, 'a2', 2, 2); await progress(s.s1, 'b1', 10, 1);
    await lesson(s.s1, 'a1', 0, 'COMPLETED'); await lesson(s.s1, 'a2', 0, 'COMPLETED'); await lesson(s.s1, 'a2', 1, 'COMPLETED');
    await progress(s.s3, 'a1', 2, 0); await lesson(s.s3, 'a1', 0, 'NOT_STARTED');
    await progress(s.s4, 'a1', 2, 2); await progress(s.s4, 'a2', 2, 2);
    for (const c of ['a1', 'a2']) for (const i of [0, 1]) await lesson(s.s4, c, i, 'COMPLETED');
    await progress(s.s7, 'a2', 2, 1); await lesson(s.s7, 'a2', 0, 'IN_PROGRESS');

    // Tutor A's assignments: A1, A2 (past due), A3 (not due yet) count; A4 is a DRAFT, A5 CANCELLED, X was written by tutor B.
    await assignment('A1', 'a1', 'PUBLISHED', day(2), tutorA); await assignment('A2', 'a1', 'PUBLISHED', day(3), tutorA);
    await assignment('A3', 'a2', 'PUBLISHED', new Date('2099-01-01'), tutorA);
    await assignment('A4', 'a1', 'DRAFT', day(2), tutorA); await assignment('A5', 'a1', 'CANCELLED', day(2), tutorA);
    await assignment('X', 'a1', 'PUBLISHED', day(2), tutorB); await assignment('B1', 'b1', 'PUBLISHED', day(2), tutorB);
    await assignment('Z', 'a2', 'PUBLISHED', day(2), tutorA); // tutor A's own, on a2; used for the evaluated/returned cases below

    // s1: two handed-in? no: two started and past due, never handed in -> OVERDUE.
    await submission('A1', s.s1, 1, 'IN_PROGRESS', null); await submission('A2', s.s1, 1, 'IN_PROGRESS', null);
    await submission('A3', s.s1, 1, 'SUBMITTED', day(9));                                  // pending, on a not-yet-due assignment
    // s2: two late hand-ins, both waiting -> LATE.
    await submission('A1', s.s2, 1, 'LATE_SUBMITTED', day(5), { late: true }); await submission('A2', s.s2, 1, 'SUBMITTED', day(6), { late: true });
    // s3: returned for revision -> REVISION.
    await submission('A1', s.s3, 1, 'RETURNED_FOR_REVISION', day(1));
    // s4: one evaluated (published evaluation on day 31), one under review, one resubmitted attempt; none of it late.
    await submission('A1', s.s4, 1, 'EVALUATED', day(2), { evaluation: { status: 'PUBLISHED', at: day(31) } });
    await submission('A2', s.s4, 1, 'UNDER_REVIEW', day(7)); await submission('A1', s.s4, 2, 'SUBMITTED', day(8));
    // s6 is not on tutor A's courses any more but his work is on A's assignments: it still counts as waiting (as it did).
    await submission('A1', s.s6, 1, 'SUBMITTED', day(3)); await submission('A2', s.s6, 1, 'RESUBMITTED', day(4), { evaluation: { status: 'DRAFT', at: day(20) } });
    // Not tutor A's: a draft assignment, a cancelled one, one written by tutor B and tutor B's own course.
    for (const k of ['A4', 'A5', 'X']) await submission(k, s.s1, 1, 'SUBMITTED', day(25));
    await submission('B1', s.s6, 1, 'SUBMITTED', day(26));
  }, 120000);

  afterAll(async () => { await prisma.$disconnect(); });

  const after = (fn: () => Promise<unknown>) => { statements.length = 0; return fn(); };

  describe('dashboard summary', () => {
    it('counts only tutor A’s own published assignments and learners, and tallies every status', async () => {
      const d = await workspace.dashboardSummary(tutorA);
      expect(d.students.total).toBe(5);                // s1, s2, s3, s4, s7 (s5 is pending/dropped; s6 is tutor B's)
      expect(d.assignments.total).toBe(4);             // A1, A2, A3, Z (not A4 draft, A5 cancelled, X or B1)
      expect(d.submissions.total).toBe(11);
      expect(d.submissions.byStatus).toEqual({ IN_PROGRESS: 2, SUBMITTED: 4, LATE_SUBMITTED: 1, RETURNED_FOR_REVISION: 1, EVALUATED: 1, UNDER_REVIEW: 1, RESUBMITTED: 1 } as Record<string, number>);
      // Waiting for evaluation: SUBMITTED x4, LATE_SUBMITTED, UNDER_REVIEW, RESUBMITTED
      expect(d.submissions.pendingEvaluation).toBe(7);
    });

    it('lists the five OLDEST submissions awaiting evaluation, with what the card shows', async () => {
      const d = await workspace.dashboardSummary(tutorA);
      expect(d.pendingEvaluations.map((p) => [p.studentId, p.assignmentTitle.replace(`${run} `, ''), p.submittedAt])).toEqual([
        [s.s6, 'A1', day(3).toISOString()], [s.s6, 'A2', day(4).toISOString()], [s.s2, 'A1', day(5).toISOString()],
        [s.s2, 'A2', day(6).toISOString()], [s.s4, 'A2', day(7).toISOString()],
      ]);
      expect(d.pendingEvaluations[2]).toMatchObject({ isLate: true, submissionStatus: 'LATE_SUBMITTED', assignmentId: asg.A1 });
      expect(d.pendingEvaluations[0].submissionId).toEqual(expect.any(String));
    });

    it('lists the latest teaching activity: hand-ins and evaluations (drafts included) by time, newest first, at most eight', async () => {
      const d = await workspace.dashboardSummary(tutorA);
      expect(d.recentActivity.map((e) => [e.kind, e.at])).toEqual([
        ['EVALUATED', day(31).toISOString()], ['EVALUATED', day(20).toISOString()], ['SUBMITTED', day(9).toISOString()], ['SUBMITTED', day(8).toISOString()],
        ['SUBMITTED', day(7).toISOString()], ['SUBMITTED', day(6).toISOString()], ['SUBMITTED', day(5).toISOString()], ['SUBMITTED', day(4).toISOString()],
      ]);
      expect(new Set(d.recentActivity.map((e) => e.key)).size).toBe(8);
      expect(d.recentActivity[2]).toMatchObject({ studentId: s.s1, title: `${run} A3` });
      // A started-but-not-handed-in attempt and the work on draft/cancelled/other tutors' assignments never appear.
      expect(d.recentActivity.some((e) => e.at === day(25).toISOString() || e.at === day(26).toISOString())).toBe(false);
    });

    it('lists the five newest enrolments on tutor A’s courses, one per student and course, with names', async () => {
      const d = await workspace.dashboardSummary(tutorA);
      expect(d.recentEnrolments.map((e) => [e.studentId, e.name, e.courseTitle.replace(`${run} `, ''), e.enrolledAt])).toEqual([
        [s.s4, 'Dev Xu', 'a1', day(14).toISOString()], [s.s3, 'Chen Yu', 'a1', day(13).toISOString()], [s.s1, 'Anna Zed', 'a2', day(12).toISOString()],
        [s.s2, 'Bela', 'a1', day(11).toISOString()], [s.s1, 'Anna Zed', 'a1', day(10).toISOString()],
      ]);
    });

    it('is empty, not an error, for a tutor with no courses, and for one with a course but no students or work', async () => {
      const none = await after(() => workspace.dashboardSummary(tutorNone));
      expect(none).toEqual({ students: { total: 0 }, assignments: { total: 0 }, submissions: { total: 0, pendingEvaluation: 0, byStatus: {} }, pendingEvaluations: [], recentActivity: [], recentEnrolments: [] });
      const c = await workspace.dashboardSummary(tutorC);
      expect(c).toEqual(none);
    });

    it('shows tutor B only tutor B’s records', async () => {
      const d = await workspace.dashboardSummary(tutorB);
      expect(d.students.total).toBe(2);        // s1 and s6 are on b1
      expect(d.assignments.total).toBe(1);     // B1 only: X was written by B but sits on a1, a course B does not teach
      expect(d.pendingEvaluations.every((p) => [`${run} B1`].includes(p.assignmentTitle))).toBe(true);
      expect(JSON.stringify(d)).not.toContain(asg.A1);
      expect(d.recentEnrolments.map((e) => e.studentId).sort()).toEqual([s.s1, s.s6].sort());
    });

    it('uses a fixed number of statements: the course scope and one aggregate', async () => {
      await after(() => workspace.dashboardSummary(tutorA));
      expect(statements).toEqual(['raw.queryRaw', 'raw.queryRaw']);
    });
  });

  describe('roster', () => {
    const labelOf = (i: { name: string | null; studentId: string }) => i.name ?? `Student ${i.studentId.slice(0, 8)}`;

    it('returns the whole roster figures whatever page or filter is asked for', async () => {
      const all = await workspace.roster(tutorA, { pageSize: 2 });
      expect(all.totals).toEqual({ students: 5, needingAttention: 3, pendingEvaluations: 7 }); // s1 OVERDUE, s2 LATE, s3 REVISION
      expect(all.total).toBe(5);
      expect(all.courses.map((c) => c.title.replace(`${run} `, ''))).toEqual(['a1', 'a2']);
      const filtered = await workspace.roster(tutorA, { q: 'bela', pageSize: 2 });
      expect(filtered.total).toBe(1);
      expect(filtered.totals).toEqual(all.totals);
    });

    it('pages by name without repeating or skipping anyone, and a page past the end is empty', async () => {
      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const r = await workspace.roster(tutorA, { page, pageSize: 2 });
        expect(r.page).toBe(page); expect(r.pageSize).toBe(2); expect(r.total).toBe(5);
        expect(r.items.length).toBe(page === 3 ? 1 : 2);
        seen.push(...r.items.map(labelOf));
      }
      expect(seen).toEqual(['Anna Zed', 'Bela', 'Chen Yu', 'Dev Xu', `Student ${s.s7.slice(0, 8)}`].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), 'en')));
      const past = await workspace.roster(tutorA, { page: 9, pageSize: 2 });
      expect(past.items).toEqual([]); expect(past.total).toBe(5); expect(past.totals.students).toBe(5);
    });

    it('gives each student’s figures exactly as the old payloads did', async () => {
      const r = await workspace.roster(tutorA, { pageSize: 100 });
      const by = new Map(r.items.map((i) => [i.studentId, i]));
      expect(by.get(s.s1)).toMatchObject({ name: 'Anna Zed', completion: 75, lessonsCompleted: 3, band: 'IN_PROGRESS', attention: ['OVERDUE'] });
      expect(by.get(s.s2)).toMatchObject({ name: 'Bela', completion: null, lessonsCompleted: 0, band: 'UNKNOWN', attention: ['LATE'] });
      expect(by.get(s.s3)).toMatchObject({ completion: 0, band: 'NOT_STARTED', attention: ['REVISION'] });
      expect(by.get(s.s4)).toMatchObject({ completion: 100, lessonsCompleted: 4, band: 'COMPLETE', attention: [] });
      expect(by.get(s.s7)).toMatchObject({ name: null, completion: 50, lessonsCompleted: 1, band: 'IN_PROGRESS', attention: [] });
      expect(by.has(s.s5)).toBe(false); expect(by.has(s.s6)).toBe(false);
      const s1 = by.get(s.s1)!;
      expect(s1.courses.map((c) => [c.courseTitle.replace(`${run} `, ''), c.completedLessons, c.totalLessons, c.completionStatus])).toEqual([['a1', 1, 2, 'IN_PROGRESS'], ['a2', 2, 2, 'COMPLETED']]);
      expect(by.get(s.s3)!.courses[0]).toMatchObject({ completedLessons: 0, totalLessons: 2, completionStatus: 'NOT_STARTED' });
      expect(by.get(s.s7)!.courses[0]).toMatchObject({ completedLessons: 0, totalLessons: 2, completionStatus: 'IN_PROGRESS' });
    });

    it('is identical to the old records and analytics overview for every student', async () => {
      const [records, overviews] = await Promise.all([workspace.students(tutorA), analytics.getTutorStudentsSummary({ userId: tutorA, roles: ['TUTOR'] } as never)]);
      const r = await workspace.roster(tutorA, { pageSize: 100 });
      expect(r.items.length).toBe(overviews.length);
      for (const o of overviews) {
        const item = r.items.find((i) => i.studentId === o.studentId)!;
        expect(item.completion).toBe(o.courseCompletionPercentage);
        expect(item.lessonsCompleted).toBe(o.lessonsCompleted);
        const own = records.filter((x) => x.studentId === o.studentId);
        expect(item.name).toBe(own.find((x) => x.name)?.name ?? null);
        expect(item.courses.map((c) => [c.courseId, c.courseTitle, c.enrolledAt, c.completedLessons, c.totalLessons, c.completionStatus]).sort())
          .toEqual(own.map((x) => [x.courseId, x.courseTitle, x.enrolledAt.toISOString(), x.completedLessons, x.totalLessons, x.completionStatus]).sort());
      }
    });

    it('searches by name, student id prefix and course name, case-insensitively', async () => {
      const ids = async (q: string) => (await workspace.roster(tutorA, { q, pageSize: 100 })).items.map((i) => i.studentId).sort();
      expect(await ids('  ANNA ')).toEqual([s.s1]);
      expect(await ids('zed')).toEqual([s.s1]);
      expect(await ids(s.s4.slice(0, 8).toUpperCase())).toEqual([s.s4]);
      expect(await ids(`${run} a2`)).toEqual([s.s1, s.s4, s.s7].sort());
      expect(await ids('student')).toEqual([s.s7]);        // the short label of a student with no name
      expect(await ids('nobody')).toEqual([]);
    });

    it('treats % _ and quotes in a search as plain characters, never as a pattern or SQL', async () => {
      for (const q of ['%', '_', 'a%', "'; drop table users; --", '\\', '%%%']) {
        const r = await workspace.roster(tutorA, { q, pageSize: 100 });
        expect(r.items).toEqual([]); expect(r.total).toBe(0);
      }
      expect((await prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int as n from users where email like $1`, `${run}-%`))[0].n).toBeGreaterThan(5);
    });

    it('filters by course, progress band and attention, and these combine', async () => {
      const ids = async (f: Parameters<TutorWorkspaceService['roster']>[1]) => (await workspace.roster(tutorA, { pageSize: 100, ...f })).items.map((i) => i.studentId).sort();
      expect(await ids({ courseId: courses.a2.id })).toEqual([s.s1, s.s4, s.s7].sort());
      expect(await ids({ band: 'COMPLETE' })).toEqual([s.s4]);
      expect(await ids({ band: 'NOT_STARTED' })).toEqual([s.s3]);
      expect(await ids({ band: 'IN_PROGRESS' })).toEqual([s.s1, s.s7].sort());
      expect(await ids({ attention: 'FLAGGED' })).toEqual([s.s1, s.s2, s.s3].sort());
      expect(await ids({ attention: 'CLEAR' })).toEqual([s.s4, s.s7].sort());
      expect(await ids({ courseId: courses.a2.id, attention: 'FLAGGED' })).toEqual([s.s1]);
      const r = await workspace.roster(tutorA, { courseId: courses.a2.id, band: 'COMPLETE', pageSize: 100 });
      expect(r.total).toBe(1);
      expect(r.totals.students).toBe(5);
    });

    it('orders by name, by progress (unknown last) or by indicator count, with the student id as tie-break', async () => {
      const order = async (sort: 'id' | 'progress' | 'attention') => (await workspace.roster(tutorA, { sort, pageSize: 100 })).items.map((i) => i.studentId);
      expect((await order('progress')).slice(0, 4)).toEqual([s.s4, s.s1, s.s7, s.s3]); // 100, 75, 50, 0
      expect((await order('progress')).slice(4)).toEqual([s.s2]);                       // unknown (no progress recorded) last
      const att = await order('attention');
      expect(att.slice(0, 3).sort()).toEqual([s.s1, s.s2, s.s3].sort());                // one indicator each, then none
      expect(att.slice(3).sort()).toEqual([s.s4, s.s7].sort());
      expect((await order('id'))[0]).toBe(s.s1);
    });

    it('pages a filtered, sorted list consistently', async () => {
      const p1 = await workspace.roster(tutorA, { attention: 'FLAGGED', sort: 'attention', pageSize: 2, page: 1 });
      const p2 = await workspace.roster(tutorA, { attention: 'FLAGGED', sort: 'attention', pageSize: 2, page: 2 });
      expect([...p1.items, ...p2.items].map((i) => i.studentId).sort()).toEqual([s.s1, s.s2, s.s3].sort());
      expect(p1.total).toBe(3); expect(p2.items.length).toBe(1);
    });

    it('never shows another tutor’s students, however the request is shaped', async () => {
      const everything = JSON.stringify(await workspace.roster(tutorA, { pageSize: 100 }));
      expect(everything).not.toContain(s.s6); expect(everything).not.toContain(courses.b1.id); expect(everything).not.toContain(courses.b1.title);
      for (const f of [{ courseId: courses.b1.id }, { q: s.s6.slice(0, 8) }, { q: 'Eve' }, { q: 'Other' }, { q: courses.b1.title }]) {
        const r = await workspace.roster(tutorA, { pageSize: 100, ...f });
        expect(r.items).toEqual([]);
        expect(r.totals.students).toBe(5);
      }
      const b = await workspace.roster(tutorB, { pageSize: 100 });
      expect(b.items.map((i) => i.studentId).sort()).toEqual([s.s1, s.s6].sort());
      expect(b.items.find((i) => i.studentId === s.s1)!.courses.map((c) => c.courseId)).toEqual([courses.b1.id]); // not s1's a1/a2
      expect(b.items.find((i) => i.studentId === s.s1)).toMatchObject({ completion: 10, lessonsCompleted: 1, attention: [] });
      expect((await workspace.roster(tutorB, { courseId: courses.a1.id })).items).toEqual([]);
    });

    it('is empty for a tutor with no courses and for one whose course has no students', async () => {
      const empty = { items: [], page: 1, pageSize: 25, total: 0, totals: { students: 0, needingAttention: 0, pendingEvaluations: 0 } };
      expect(await after(() => workspace.roster(tutorNone, {}))).toEqual({ ...empty, courses: [] });
      expect(statements.length).toBe(1);                   // only the course scope: no aggregate is run for nothing
      const c = await workspace.roster(tutorC, {});
      expect(c).toMatchObject(empty);
      expect(c.courses.map((x) => x.courseId)).toEqual([courses.c1.id]);
    });

    it('uses two statements however many students there are, and a page never exceeds the page size', async () => {
      const r = await after(() => workspace.roster(tutorA, { pageSize: 3 }));
      expect(statements).toEqual(['raw.queryRaw', 'raw.queryRaw']);
      expect((r as { items: unknown[] }).items.length).toBe(3);
      expect((await workspace.roster(tutorA, { pageSize: 5000 })).pageSize).toBe(100);
    });
  });
});
