/**
 * EDU-PERF-005: GET /analytics/tutors/me/students (and the course analytics) are totalled by the database, one row per
 * student. These tests pin what the overview has always meant against a real PostgreSQL:
 *  - every figure equals what the per-student reference path (every source row loaded, then reduced) gives;
 *  - hand-computed expectations for a student who exercises each rule (CANCELLED, drafts, other tutors' courses,
 *    unopened work set for the student, UTC dates, the newest-500 events window);
 *  - a tutor sees only students and records of their own courses;
 *  - the statement count and bind count do not grow with the data (the old path failed above 32,767 binds).
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { PrismaLearningAnalyticsRepository } from '../learning-analytics.repository';
import { StudentAnalyticsOverview } from '../interfaces/learning-analytics.interfaces';
import { LearningAnalyticsService } from '../learning-analytics.service';
import { RecommendationService } from '../services/recommendation.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

type Overview = StudentAnalyticsOverview;

(url ? describe : describe.skip)('tutor students analytics summary (real database)', () => {
  let prisma: PrismaService;
  let repo: PrismaLearningAnalyticsRepository;
  let service: LearningAnalyticsService;
  const run = `ts-${Date.now().toString(36)}`;
  const actions: string[] = [];

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = (name: string) => id(`insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`, `${run}-${name}@example.test`);
  const actor = (userId: string, role = 'TUTOR') => ({ userId, roles: [role] }) as unknown as AuthenticatedUser;
  const strip = (o: Overview) => { const { dataFreshnessAt: _ignored, ...rest } = o; return rest; };
  const byId = (rows: Overview[]) => new Map(rows.map((r) => [r.studentId, strip(r)]));

  let tutorA: string; let tutorB: string; let tutorC: string; let noProfile: string; let admin: string;
  let subjectId: string; let pathwayId: string;
  const students: Record<string, string> = {};
  const courses: Record<string, { id: string; version: string; lessons: string[] }> = {};

  const course = async (code: string, tutor: string | null) => {
    const courseId = await id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$1,$1,$2::uuid,'PUBLISHED',now()) returning id::text`, `${run}-${code}`, subjectId);
    const version = await id(`insert into course_versions (course_id, version_number, status) values ($1::uuid,1,'PUBLISHED') returning id::text`, courseId);
    const module = await id(`insert into course_modules (course_id, course_version_id, title, status) values ($1::uuid,$2::uuid,'M','PUBLISHED') returning id::text`, courseId, version);
    const lessons: string[] = [];
    for (let i = 1; i <= 2; i++) {
      lessons.push(await id(`insert into course_lessons (module_id, title, lesson_type, sequence_number, status) values ($1::uuid,'L','TEXT',$2,'PUBLISHED') returning id::text`, module, i));
    }
    if (tutor) {
      const profile = await id(`select id::text from tutor_profiles where user_id = $1::uuid`, tutor);
      await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`, profile, pathwayId, subjectId, courseId);
    }
    return (courses[code] = { id: courseId, version, lessons });
  };
  const enrol = (student: string, c: string, status = 'ACTIVE') =>
    exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN',$4)`, student, courses[c].id, courses[c].version, status);
  const progress = (student: string, c: string, required: number, done: number) =>
    prisma.studentCourseProgress.create({ data: { studentId: student, courseId: courses[c].id, courseVersionId: courses[c].version, totalRequiredLessons: required, completedLessons: done } });
  const watch = (student: string, c: string, lesson: number, seconds: number) =>
    prisma.studentLessonProgress.create({ data: { studentId: student, lessonId: courses[c].lessons[lesson], courseVersionId: courses[c].version, watchedSeconds: seconds } });
  const event = (student: string, c: string, at: string) =>
    prisma.studentLearningEvent.create({ data: { studentId: student, courseId: courses[c].id, eventType: 'LESSON_VIEWED', eventId: randomUUID(), occurredAt: new Date(at) } });
  const past = new Date('2026-01-10T00:00:00Z');
  const assignment = (c: string, status: string, targets: { targetType: string; targetId: string }[] = [], dueAt: Date = past, createdBy = tutorA) =>
    prisma.assignment.create({
      data: { courseId: courses[c].id, title: `${run}-a`, instructions: 'x', assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 100, startAt: new Date('2026-01-01'), dueAt, status, createdBy, targets: { create: targets } },
    });
  const submission = (assignmentId: string, student: string, attemptNumber: number, o: { submitted?: boolean; late?: boolean; eval?: { percentage: number; status: string } } = {}) =>
    prisma.assignmentSubmission.create({
      data: {
        assignmentId, studentId: student, attemptNumber, submissionStatus: o.submitted === false ? 'IN_PROGRESS' : 'SUBMITTED',
        submittedAt: o.submitted === false ? null : new Date('2026-01-05T10:00:00Z'), isLate: o.late ?? false,
        evaluations: o.eval ? { create: { evaluatorId: tutorA, marksObtained: o.eval.percentage, maximumMarks: 100, percentage: o.eval.percentage, evaluationStatus: o.eval.status } } : undefined,
      },
    });
  const exam = async (c: string | null, student: string, percentage: number, published = true) => {
    const e = await prisma.examination.create({ data: { courseId: c ? courses[c].id : null, subjectId, title: `${run}-e`, durationMinutes: 30, startAt: new Date('2026-01-01'), endAt: new Date('2026-01-02'), status: 'PUBLISHED', createdBy: tutorA } });
    const attempt = await prisma.examinationAttempt.create({ data: { examinationId: e.id, studentId: student, serverDeadlineAt: new Date('2026-01-01T01:00:00Z'), submittedAt: new Date('2026-01-01T00:30:00Z') } });
    return prisma.examinationResult.create({ data: { attemptId: attempt.id, studentId: student, totalMarks: 100, marksObtained: percentage, percentage, passStatus: percentage >= 40 ? 'PASS' : 'FAIL', publishedAt: published ? new Date('2026-01-03') : null } });
  };

  /** What the per-student reference path (every source row loaded) gives for the tutor's students. */
  const reference = async (tutor: string, courseIds?: string[]) => {
    const scope = courseIds ?? (await repo.listCourseIdsForTutor(tutor));
    const ids = courseIds ? await repo.listStudentIdsForCourse(courseIds[0]) : await repo.listStudentIdsForTutor(tutor);
    const sources = await repo.getStudentSourceDataMany(ids, scope);
    return Promise.all(ids.map((sid) => service.getStudentOverview(sid, undefined, scope, sources.get(sid))));
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    prisma.$use(async (params, next) => { actions.push(`${params.model ?? 'raw'}.${params.action}`); return next(params); });
    repo = new PrismaLearningAnalyticsRepository(prisma);
    service = new LearningAnalyticsService(repo, {} as never, new RecommendationService());

    [tutorA, tutorB, tutorC, noProfile, admin] = await Promise.all(['tutor-a', 'tutor-b', 'tutor-c', 'no-profile', 'admin'].map(user));
    for (const t of [tutorA, tutorB, tutorC]) await exec(`insert into tutor_profiles (user_id) values ($1::uuid)`, t);
    subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Summary test','GENERAL',now()) returning id::text`, run);
    pathwayId = await id(`select id::text from education_pathways limit 1`);
    for (const name of ['s1', 's2', 's3', 's4', 's5', 's6', 's8', 's9', 's10', 's11', 's12']) students[name] = await user(name);
    await course('a1', tutorA); await course('a2', tutorA); await course('b1', tutorB); await course('c1', tutorC);
    const s = students;

    // S1: a student who exercises each rule, on both tutors' courses.
    await enrol(s.s1, 'a1'); await enrol(s.s1, 'a2', 'COMPLETED'); await enrol(s.s1, 'b1');
    await progress(s.s1, 'a1', 2, 1); await progress(s.s1, 'a2', 2, 2); await progress(s.s1, 'b1', 10, 1);
    await watch(s.s1, 'a1', 0, 600); await watch(s.s1, 'a2', 0, 300); await watch(s.s1, 'b1', 0, 900);
    await event(s.s1, 'a1', '2026-03-10T23:30:00Z'); await event(s.s1, 'a1', '2026-03-11T00:30:00Z'); await event(s.s1, 'a2', '2026-03-11T12:00:00Z');
    await event(s.s1, 'b1', '2026-03-12T12:00:00Z');
    const asg1 = await assignment('a1', 'PUBLISHED');
    await submission(asg1.id, s.s1, 1, { late: true, eval: { percentage: 60, status: 'PUBLISHED' } });
    await submission(asg1.id, s.s1, 2);
    const asg2 = await assignment('a1', 'PUBLISHED');
    await submission(asg2.id, s.s1, 1, { submitted: false });
    const asg3 = await assignment('a2', 'CANCELLED');
    await submission(asg3.id, s.s1, 1, { eval: { percentage: 99, status: 'PUBLISHED' } });
    const asg4 = await assignment('a2', 'PUBLISHED');
    await submission(asg4.id, s.s1, 1, { eval: { percentage: 10, status: 'DRAFT' } });
    await assignment('a1', 'PUBLISHED', [{ targetType: 'STUDENT', targetId: s.s1 }]); // set for S1, past due, never opened
    await assignment('a1', 'PUBLISHED', [{ targetType: 'COURSE_ENROLMENT', targetId: courses.a1.id }], new Date('2099-01-01')); // not due yet
    await assignment('a1', 'DRAFT', [{ targetType: 'STUDENT', targetId: s.s1 }]); // not published
    await assignment('a2', 'PUBLISHED', [{ targetType: 'STUDENT', targetId: s.s6 }]); // set for someone else
    const asgB = await assignment('b1', 'PUBLISHED', [{ targetType: 'STUDENT', targetId: s.s1 }], past, tutorB);
    await submission(asgB.id, s.s1, 1, { eval: { percentage: 5, status: 'PUBLISHED' } });
    await exam('a1', s.s1, 80); await exam('a2', s.s1, 90); await exam('a1', s.s1, 70, false); await exam('b1', s.s1, 10); await exam(null, s.s1, 20);

    // Students who must not be listed for tutor A, or who have nothing.
    await enrol(s.s2, 'a1', 'PENDING'); await exam('a1', s.s2, 95);
    await enrol(s.s3, 'a1'); await enrol(s.s3, 'b1'); await progress(s.s3, 'b1', 4, 4); await exam('b1', s.s3, 88);
    await enrol(s.s4, 'b1'); await progress(s.s4, 'b1', 4, 4);
    await enrol(s.s5, 'a1', 'DROPPED'); await progress(s.s5, 'a1', 2, 2);
    await enrol(s.s6, 'a1');

    // S8: 505 events on one UTC day and five older days: only the newest 500 count, so one active day.
    await enrol(s.s8, 'a1');
    await exec(`insert into student_learning_events (student_id, course_id, event_type, event_id, occurred_at)
                select $1::uuid, $2::uuid, 'LESSON_VIEWED', 'new-' || g, timestamptz '2026-04-01 00:00:00+00' + (g || ' seconds')::interval from generate_series(1, 505) g`, s.s8, courses.a1.id);
    await exec(`insert into student_learning_events (student_id, course_id, event_type, event_id, occurred_at)
                select $1::uuid, $2::uuid, 'LESSON_VIEWED', 'old-' || g, timestamptz '2026-03-01 12:00:00+00' + ((g - 1) || ' days')::interval from generate_series(1, 5) g`, s.s8, courses.a1.id);

    // S9: averages that fall exactly on a half (two marks), and two attempts at one assignment.
    await enrol(s.s9, 'a1'); await progress(s.s9, 'a1', 3, 1);
    await exam('a1', s.s9, 77.77); await exam('a1', s.s9, 77.78);
    for (const pct of [33.33, 33.34]) { const a = await assignment('a1', 'PUBLISHED'); await submission(a.id, s.s9, 1, { eval: { percentage: pct, status: 'PUBLISHED' } }); }

    // S10: COMPLETED on A1 and ACTIVE on A2, with work set for the student on A1. (The code also names the statuses ENROLLED and
    // IN_PROGRESS, which the database does not allow on a course enrolment, so they cannot occur.)
    await enrol(s.s10, 'a1', 'COMPLETED'); await enrol(s.s10, 'a2');
    await assignment('a1', 'PUBLISHED', [{ targetType: 'STUDENT', targetId: s.s10 }]);

    // S11: set work through a class, S12: through a group (both past due, never opened).
    await enrol(s.s11, 'a1'); await enrol(s.s12, 'a1');
    const classId = randomUUID(); const groupId = await id(`insert into academic_groups (group_code, group_name, group_type) values ($1,'g','COHORT') returning id::text`, `${run}-g`);
    await exec(`insert into academic_group_memberships (group_id, student_id, status) values ($1::uuid,$2::uuid,'ACTIVE')`, groupId, s.s12);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`set local session_replication_role = replica`); // the class tables need a long chain of unrelated rows
      const enrolmentId = randomUUID();
      await tx.$executeRawUnsafe(`insert into student_enrolments (id, student_id, pathway_id, education_level_id, enrolment_number, enrolment_type) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,'DIRECT')`, enrolmentId, s.s11, randomUUID(), randomUUID(), `${run}-en`);
      await tx.$executeRawUnsafe(`insert into student_class_assignments (student_enrolment_id, class_id, academic_year_id) values ($1::uuid,$2::uuid,$3::uuid)`, enrolmentId, classId, randomUUID());
    });
    await assignment('a1', 'PUBLISHED', [{ targetType: 'CLASS', targetId: classId }]);
    await assignment('a1', 'PUBLISHED', [{ targetType: 'ACADEMIC_GROUP', targetId: groupId }]);
  }, 120_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it('lists exactly the students enrolled on the tutor’s own courses, once each', async () => {
    const rows = (await service.getTutorStudentsSummary(actor(tutorA)));
    const s = students;
    expect(rows.map((r) => r.studentId).sort()).toEqual([s.s1, s.s3, s.s6, s.s8, s.s9, s.s10, s.s11, s.s12].sort());
    expect(new Set(rows.map((r) => r.studentId)).size).toBe(rows.length);
  });

  it('gives every student exactly the figures the per-student reference path gives', async () => {
    const [now, old] = [byId((await service.getTutorStudentsSummary(actor(tutorA)))), byId(await reference(tutorA))];
    expect([...now.keys()].sort()).toEqual([...old.keys()].sort());
    for (const [studentId, expected] of old) expect(now.get(studentId)).toEqual(expected);
  });

  it('pins the overview of a student who exercises every rule', async () => {
    const rows = byId((await service.getTutorStudentsSummary(actor(tutorA))));
    // 2 courses with progress, 3 of 4 required lessons, 900 s watched on tutor A's lessons only (the 900 s on B's is not counted),
    // UTC dates 10 and 11 March on A's courses (23:30Z and 00:30Z are different days), assignments: marked 60 (latest attempt with a published
    // mark), not handed in, handed in with only a draft mark, and one set for the student and past due; CANCELLED, DRAFT, future and
    // other tutors' work are left out. Exams: 80 and 90; unpublished, other course and no course are left out.
    expect(rows.get(students.s1)).toEqual({
      studentId: students.s1, hasSufficientData: true, overallPerformanceScore: 69.86, overallCategory: 'GOOD',
      courseCompletionPercentage: 75, totalCoursesEnrolled: 2, lessonsCompleted: 3,
      assignmentSubmissionRate: 50, assignmentAveragePercentage: 60, examinationAveragePercentage: 85,
      activeLearningDays: 2, totalLearningMinutes: 15,
      weightsApplied: { examinationWeight: 40, assignmentWeight: 30, courseCompletionWeight: 20, consistencyWeight: 10 },
    });
  });

  it('leaves a student with nothing recorded with no figures rather than zeros', async () => {
    expect((await service.getTutorStudentsSummary(actor(tutorA))).find((r) => r.studentId === students.s6)).toMatchObject({
      hasSufficientData: false, overallPerformanceScore: null, overallCategory: 'INSUFFICIENT_DATA', courseCompletionPercentage: null,
      totalCoursesEnrolled: 0, lessonsCompleted: 0, assignmentSubmissionRate: null, assignmentAveragePercentage: null,
      examinationAveragePercentage: null, activeLearningDays: 0, totalLearningMinutes: 0,
    });
  });

  it('counts only the newest 500 events when working out the active days', async () => {
    const row = (await service.getTutorStudentsSummary(actor(tutorA))).find((r) => r.studentId === students.s8);
    expect(row).toMatchObject({ activeLearningDays: 1 });
  });

  it('counts work set through a student, a class and a group, and on a COMPLETED course, as not handed in when past due', async () => {
    const rows = byId((await service.getTutorStudentsSummary(actor(tutorA))));
    for (const sid of [students.s10, students.s11, students.s12]) expect(rows.get(sid)).toMatchObject({ assignmentSubmissionRate: 0 });
  });

  it('rounds averages that fall exactly on a half as the per-student path does', async () => {
    const row = (await service.getTutorStudentsSummary(actor(tutorA))).find((r) => r.studentId === students.s9)!;
    const expected = byId(await reference(tutorA)).get(students.s9)!;
    expect(row.examinationAveragePercentage).toBe(expected.examinationAveragePercentage);
    expect(row.assignmentAveragePercentage).toBe(expected.assignmentAveragePercentage);
  });

  describe('isolation between tutors', () => {
    it('shows tutor B only B’s courses, even for a student who is also on tutor A’s', async () => {
      const rows = byId((await service.getTutorStudentsSummary(actor(tutorB))));
      expect([...rows.keys()].sort()).toEqual([students.s1, students.s3, students.s4].sort());
      // Tutor B's view of S1 is B1 alone: one course, one lesson of ten, mark 5, exam 10, nothing from tutor A.
      expect(rows.get(students.s1)).toMatchObject({
        totalCoursesEnrolled: 1, lessonsCompleted: 1, courseCompletionPercentage: 10, assignmentAveragePercentage: 5,
        examinationAveragePercentage: 10, totalLearningMinutes: 15, activeLearningDays: 1,
      });
      expect(rows.get(students.s1)).not.toMatchObject({ examinationAveragePercentage: 85 });
      for (const [studentId, expected] of byId(await reference(tutorB))) expect(rows.get(studentId)).toEqual(expected);
    });

    it('gives a user with no tutor profile, a tutor with no enrolments and an admin without courses nothing', async () => {
      expect(await service.getTutorStudentsSummary(actor(noProfile))).toEqual([]);
      expect(await service.getTutorStudentsSummary(actor(tutorC))).toEqual([]);
      expect(await service.getTutorStudentsSummary(actor(admin, 'PLATFORM_ADMIN'))).toEqual([]);
    });

    it('refuses a tutor the analytics of a course they do not teach, and gives an admin only that course’s records', async () => {
      await expect(service.getTutorCourseAnalytics(courses.b1.id, actor(tutorA))).rejects.toThrow(ForbiddenException);
      const asAdmin = await service.getTutorCourseAnalytics(courses.b1.id, actor(admin, 'PLATFORM_ADMIN'));
      expect(asAdmin.learnerCount).toBe(3);
      expect(byId(asAdmin.learners).get(students.s1)).toMatchObject({ totalCoursesEnrolled: 1, examinationAveragePercentage: 10 });
    });

    it('never reads another student’s or another course’s records into a figure (no leak through a shared student)', async () => {
      const a = byId((await service.getTutorStudentsSummary(actor(tutorA)))).get(students.s3)!;
      // S3 is on A1 with no records there; the 88 exam and the progress belong to B1.
      expect(a).toMatchObject({ examinationAveragePercentage: null, totalCoursesEnrolled: 0, courseCompletionPercentage: null });
    });
  });

  describe('course analytics', () => {
    it('matches the per-student reference path for every course of the tutor', async () => {
      for (const c of ['a1', 'a2']) {
        const now = byId((await service.getTutorCourseAnalytics(courses[c].id, actor(tutorA))).learners);
        const old = byId(await reference(tutorA, [courses[c].id]));
        expect([...now.keys()].sort()).toEqual([...old.keys()].sort());
        for (const [studentId, expected] of old) expect(now.get(studentId)).toEqual(expected);
      }
    });
  });

  /**
   * EDU-PERF-007: GET /analytics/tutors/me/progress is one page of the same overviews, totalled by the database for the page's
   * students only. Every student's row must equal the row of the full list; only the cost and the payload change.
   */
  describe('progress page (EDU-PERF-007)', () => {
    const shown = (o: Overview) => ({ studentId: o.studentId, overallCategory: o.overallCategory, overallPerformanceScore: o.overallPerformanceScore, courseCompletionPercentage: o.courseCompletionPercentage });
    const allPages = async (who: string, pageSize: number, role = 'TUTOR') => {
      // Bounded, so a query that ignores the page fails the test instead of looping on full pages for ever.
      const items: ReturnType<typeof shown>[] = []; const totals: number[] = []; let page = 1;
      for (; page <= 50; page++) {
        const r = await service.getTutorProgressPage(actor(who, role), { page, pageSize });
        totals.push(r.total); items.push(...r.items);
        if (r.items.length < pageSize) break;
      }
      return { items, totals, pages: page };
    };

    it('gives, page by page, exactly the full list’s figures for each student, in the same order, with the same total on every page', async () => {
      const full = (await service.getTutorStudentsSummary(actor(tutorA))).map(shown);
      expect(full).toHaveLength(8);
      for (const pageSize of [1, 3, 5, 8, 100]) {
        const got = await allPages(tutorA, pageSize);
        expect(got.items).toEqual(full);
        expect(new Set(got.totals)).toEqual(new Set([8]));
      }
    });

    it('returns the page size’s worth of students, then the remainder', async () => {
      const sizes = [];
      for (const page of [1, 2, 3]) sizes.push((await service.getTutorProgressPage(actor(tutorA), { page, pageSize: 3 })).items.length);
      expect(sizes).toEqual([3, 3, 2]);
    });

    it('reports the total for a page past the end, which has no students', async () => {
      expect(await service.getTutorProgressPage(actor(tutorA), { page: 4, pageSize: 3 })).toEqual({ items: [], page: 4, pageSize: 3, total: 8 });
      expect(await service.getTutorProgressPage(actor(tutorA), { page: 99999, pageSize: 100 })).toMatchObject({ items: [], total: 8 });
    });

    it('defaults to page 1 of 25', async () => {
      expect(await service.getTutorProgressPage(actor(tutorA), {})).toMatchObject({ page: 1, pageSize: 25, total: 8 });
    });

    it('names only the four fields the page shows', async () => {
      const r = await service.getTutorProgressPage(actor(tutorA), { page: 1, pageSize: 100 });
      for (const item of r.items) expect(Object.keys(item).sort()).toEqual(['courseCompletionPercentage', 'overallCategory', 'overallPerformanceScore', 'studentId']);
    });

    it('keeps the pinned figures of a student who exercises every rule, wherever the student falls', async () => {
      const row = (await allPages(tutorA, 2)).items.find((i) => i.studentId === students.s1);
      expect(row).toEqual({ studentId: students.s1, overallCategory: 'GOOD', overallPerformanceScore: 69.86, courseCompletionPercentage: 75 });
    });

    it('leaves a student with nothing recorded with no figures rather than zeros', async () => {
      const row = (await allPages(tutorA, 3)).items.find((i) => i.studentId === students.s6);
      expect(row).toEqual({ studentId: students.s6, overallCategory: 'INSUFFICIENT_DATA', overallPerformanceScore: null, courseCompletionPercentage: null });
    });

    it('shows each tutor only their own students and their own courses’ figures', async () => {
      const b = await allPages(tutorB, 2);
      expect(b.items.map((i) => i.studentId).sort()).toEqual([students.s1, students.s3, students.s4].sort());
      expect(new Set(b.totals)).toEqual(new Set([3]));
      expect(b.items).toEqual((await service.getTutorStudentsSummary(actor(tutorB))).map(shown));
      const a = await allPages(tutorA, 100);
      expect(a.items.map((i) => i.studentId)).not.toContain(students.s4); // only on tutor B's course
      expect(b.items.find((i) => i.studentId === students.s1)).not.toEqual(a.items.find((i) => i.studentId === students.s1));
    });

    it('gives a user with no tutor profile, a tutor with no enrolments and an admin without courses nothing', async () => {
      for (const [who, role] of [[noProfile, 'TUTOR'], [tutorC, 'TUTOR'], [admin, 'PLATFORM_ADMIN']] as const) {
        expect(await service.getTutorProgressPage(actor(who, role), { page: 1, pageSize: 25 })).toEqual({ items: [], page: 1, pageSize: 25, total: 0 });
      }
    });

    it('is two statements (the tutor’s courses, then one aggregate for the page); with no courses only the lookup runs', async () => {
      actions.length = 0;
      await service.getTutorProgressPage(actor(tutorA), { page: 2, pageSize: 3 });
      expect(actions).toEqual(['raw.queryRaw', 'raw.queryRaw']);
      actions.length = 0;
      await service.getTutorProgressPage(actor(noProfile), { page: 1, pageSize: 25 });
      expect(actions).toHaveLength(1);
    });

    it('keeps the full list endpoint’s result unchanged (the same statement, a different students set)', async () => {
      const [a, b] = [await service.getTutorStudentsSummary(actor(tutorA)), await repo.getStudentOverviewAggregates(await repo.listCourseIdsForTutor(tutorA))];
      expect(a.map((r) => r.studentId)).toEqual(b.map((r) => r.studentId));
      expect(a).toHaveLength(8);
    });
  });

  describe('cost does not grow with the data', () => {
    it('uses two statements in total (the tutor’s courses, then one aggregate) and loads no rows into the application', async () => {
      actions.length = 0;
      await service.getTutorStudentsSummary(actor(tutorA));
      expect(actions).toEqual(['raw.queryRaw', 'raw.queryRaw']);
    });

    it('does not hit the 32,767 bind-variable limit with 33,000 submissions by one student, which the per-student path does', async () => {
      const student = await user('big');
      await enrol(student, 'c1');
      const a = await assignment('c1', 'PUBLISHED', [], past, tutorC);
      await exec(`insert into assignment_submissions (assignment_id, student_id, attempt_number, submission_status, submitted_at)
                  select $1::uuid, $2::uuid, g, 'SUBMITTED', now() from generate_series(1, 33000) g`, a.id, student);
      const rows = (await service.getTutorStudentsSummary(actor(tutorC)));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ studentId: student, assignmentSubmissionRate: 100, assignmentAveragePercentage: null });
      // The reference path loads a row per submission and then asks for their evaluations by id: one bind each.
      await expect(repo.getStudentSourceDataMany([student], [courses.c1.id])).rejects.toThrow(/too many bind variables|32767/);
    }, 120_000);
  });
});
