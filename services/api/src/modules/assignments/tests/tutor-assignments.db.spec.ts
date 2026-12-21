/**
 * EDU-ASSIGN-002: the tutor assignment workflow over real HTTP against the real schema.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 * Writes a sanitised request log (status + error message only, never tokens or bodies with credentials) when EVIDENCE_FILE is set.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { writeFileSync } from 'fs';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

interface User { id: string; token: string; email: string }
interface Row { check: string; method: string; path: string; expected: string; actual: number; result: 'PASS' | 'FAIL'; error?: string }

(url ? describe : describe.skip)('tutor assignments (real database, HTTP)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(120_000);
  const run = `ta${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const HOUR = 3_600_000;
  const log: Row[] = [];

  let admin: User; let tutorA: User; let tutorB: User;
  let rahul: User; let amit: User; let priya: User; let foreign: User; let parent: User; let otherParent: User;
  let math: string; let physics: string; let foreignCourse: string;
  let mathSubject: string; let physicsSubject: string; let chemSubject: string;
  let assignmentId: string; let rahulSub: string; let amitSub: string;

  const boot = async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';
    const { AppModule } = await import('../../../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    const a = moduleRef.createNestApplication();
    a.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await a.init();
    return a;
  };

  const http = () => request(app.getHttpServer());
  const call = (u: User | null, method: 'get' | 'post' | 'patch' | 'put', path: string, body?: object) => {
    let r = http()[method](`/api/v1${path}`);
    if (u) r = r.set('Authorization', `Bearer ${u.token}`);
    return body ? r.send(body) : r;
  };
  /** Sends, records a sanitised row, and returns the response. */
  const check = async (name: string, u: User | null, method: 'get' | 'post' | 'patch' | 'put', path: string, expected: number | number[], body?: object) => {
    const res = await call(u, method, path, body);
    const want = Array.isArray(expected) ? expected : [expected];
    log.push({
      check: name, method: method.toUpperCase(), path: path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id'),
      expected: want.join('|'), actual: res.status, result: want.includes(res.status) ? 'PASS' : 'FAIL',
      error: res.status >= 400 ? String(res.body?.error?.message ?? res.body?.message ?? '').slice(0, 160) : undefined,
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
  const body = (courseId: string, targets: object[], title = `${run} Algebra`) => ({
    courseId, title, assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 100, instructions: 'Solve all questions',
    startAt: new Date(Date.now() - HOUR).toISOString(), dueAt: new Date(Date.now() + 24 * HOUR).toISOString(), targets,
  });
  const stu = (s: User) => ({ targetType: 'STUDENT', targetId: s.id });

  beforeAll(async () => {
    app = await boot();
    prisma = app.get((await import('../../../database/prisma.service')).PrismaService);

    admin = await register('admin', 'STUDENT');
    await prisma.userRole.deleteMany({ where: { userId: admin.id } });
    const superAdmin = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({ data: { userId: admin.id, roleId: superAdmin.id } });
    await relogin(admin);

    tutorA = await register('tutor-a', 'TUTOR');
    tutorB = await register('tutor-b', 'TUTOR');
    for (const t of [tutorA, tutorB]) {
      await ok(call(t, 'post', '/tutors/me/onboarding'));
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      // SETUP: an application is approved only once submitted (EDU-TUTOR-VERIFY-001 / ADMIN-USERS-002).
      await prisma.tutorProfile.update({ where: { id: profile.id }, data: { verificationStatus: 'SUBMITTED', submittedAt: new Date() } });
      await ok(call(admin, 'post', `/admin/tutors/${profile.id}/approve`, { reviewNotes: 'db test' }));
      await relogin(t);
    }

    const pathway = await prisma.educationPathway.findFirstOrThrow();
    mathSubject = (await ok(call(admin, 'post', '/admin/courses/subjects', { name: `${run} Mathematics` }))).id;
    physicsSubject = (await ok(call(admin, 'post', '/admin/courses/subjects', { name: `${run} Physics` }))).id;
    chemSubject = (await ok(call(admin, 'post', '/admin/courses/subjects', { name: `${run} Chemistry` }))).id;
    const level = await ok(call(admin, 'post', '/admin/courses/levels', { name: `${run} Grade 10`, pathwayId: pathway.id }));
    const makeCourse = async (title: string, subjectId: string, t: User) => {
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      const made = await ok(call(admin, 'post', '/admin/courses', { title: `${run} ${title}`, subjectId, educationLevelId: level.id, tutorId: profile.id }));
      const id = (made.id ?? made.courseId) as string;
      await ok(call(t, 'post', `/courses/${id}/modules`, { title: 'Module 1', sequenceNumber: 1 }));
      await prisma.course.update({ where: { id }, data: { status: 'PUBLISHED' } });
      await prisma.courseVersion.updateMany({ where: { courseId: id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
      return id;
    };
    math = await makeCourse('Class 10 Mathematics', mathSubject, tutorA);
    physics = await makeCourse('Class 10 Physics', physicsSubject, tutorA);
    foreignCourse = await makeCourse('Class 10 Chemistry', chemSubject, tutorB);

    rahul = await register('rahul', 'STUDENT');
    amit = await register('amit', 'STUDENT');
    priya = await register('priya', 'STUDENT');
    foreign = await register('foreign', 'STUDENT');
    parent = await register('parent', 'PARENT');
    otherParent = await register('parent2', 'PARENT');
    for (const [s, first] of [[rahul, 'Rahul'], [amit, 'Amit'], [priya, 'Priya'], [foreign, 'Foreign']] as [User, string][]) {
      await prisma.userProfile.upsert({ where: { userId: s.id }, update: { firstName: first, lastName: run }, create: { userId: s.id, firstName: first, lastName: run } });
    }
    for (const s of [rahul, amit]) await ok(call(s, 'post', '/enrolments/courses', { courseId: math }));
    await ok(call(priya, 'post', '/enrolments/courses', { courseId: physics }));
    await ok(call(foreign, 'post', '/enrolments/courses', { courseId: foreignCourse }));
  }, 240_000);

  afterAll(async () => {
    if (process.env.EVIDENCE_FILE) writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify({ run, rows: log }, null, 2));
    if (app) await app.close();
  });

  describe('endpoints: authentication and inputs', () => {
    for (const p of ['/tutors/me/assignments/overview', '/tutors/me/assignments/options', '/tutors/me/assignments/eligible-students']) {
      it(`${p} rejects anonymous callers`, async () => { await check('anonymous', null, 'get', p, 401); });
      it(`${p} rejects students`, async () => { await check('student role', rahul, 'get', p, 403); });
    }
    it('rejects a malformed course id and ignores injected search text', async () => {
      await check('malformed courseId', tutorA, 'get', '/tutors/me/assignments/eligible-students?courseId=not-a-uuid', 400);
      const res = await check('sql-ish search', tutorA, 'get', `/tutors/me/assignments/eligible-students?courseId=${math}&search=${encodeURIComponent("' OR 1=1 --")}`, 200);
      expect(res.body.data.items).toEqual([]);
      await check('very long search', tutorA, 'get', `/tutors/me/assignments/eligible-students?search=${'x'.repeat(5000)}`, 200);
    });
  });

  describe('options and eligibility', () => {
    it('Tutor A sees only their own subjects and courses', async () => {
      const d = (await check('options A', tutorA, 'get', '/tutors/me/assignments/options', 200)).body.data;
      expect(d.hasExpertise).toBe(true);
      expect(d.subjects.map((s: { id: string }) => s.id).sort()).toEqual([mathSubject, physicsSubject].sort());
      expect(d.courses.map((c: { id: string }) => c.id).sort()).toEqual([math, physics].sort());
      expect(JSON.stringify(d)).not.toContain(foreignCourse);
    });
    it('Tutor B sees only their own subject and course', async () => {
      const d = (await check('options B', tutorB, 'get', '/tutors/me/assignments/options', 200)).body.data;
      expect(d.subjects.map((s: { id: string }) => s.id)).toEqual([chemSubject]);
      expect(d.courses.map((c: { id: string }) => c.id)).toEqual([foreignCourse]);
    });
    it('lists only enrolled students per course and across courses', async () => {
      const m = (await check('eligible math', tutorA, 'get', `/tutors/me/assignments/eligible-students?courseId=${math}`, 200)).body.data.items;
      expect(m.map((s: { studentId: string }) => s.studentId).sort()).toEqual([rahul.id, amit.id].sort());
      const all = (await check('eligible all', tutorA, 'get', '/tutors/me/assignments/eligible-students', 200)).body.data.items;
      expect(all.map((s: { studentId: string }) => s.studentId).sort()).toEqual([rahul.id, amit.id, priya.id].sort());
      expect(JSON.stringify(all)).not.toContain(foreign.id);
      const found = (await check('search', tutorA, 'get', `/tutors/me/assignments/eligible-students?courseId=${math}&search=rahul`, 200)).body.data.items;
      expect(found.map((s: { studentId: string }) => s.studentId)).toEqual([rahul.id]);
      expect(Object.keys(found[0]).sort()).toEqual(['courses', 'name', 'studentCode', 'studentId']);
    });
    it('returns 403 for a foreign course', async () => {
      await check('foreign course', tutorA, 'get', `/tutors/me/assignments/eligible-students?courseId=${foreignCourse}`, 403);
      await check('nonexistent course', tutorA, 'get', '/tutors/me/assignments/eligible-students?courseId=00000000-0000-4000-8000-000000000000', 403);
    });
  });

  describe('Scenario A: create and publish', () => {
    it('refuses unauthorised creation before the real one', async () => {
      await check('A creates in B course', tutorA, 'post', '/assignments', 403, body(foreignCourse, []));
      await check('A targets Foreign', tutorA, 'post', '/assignments', 403, body(math, [stu(foreign)]));
      await check('A targets Priya in Math', tutorA, 'post', '/assignments', 403, body(math, [stu(priya)]));
      await check('B creates in A course', tutorB, 'post', '/assignments', 403, body(math, []));
      await check('student creates', rahul, 'post', '/assignments', 403, body(math, [stu(rahul)]));
      await check('anonymous creates', null, 'post', '/assignments', 401, body(math, []));
      expect(await prisma.assignment.count({ where: { title: { startsWith: run } } })).toBe(0);
    });
    it('creates for Rahul and Amit, then publishes', async () => {
      const made = await check('create', tutorA, 'post', '/assignments', 201, body(math, [stu(rahul), stu(amit)]));
      assignmentId = made.body.data.id;
      expect(made.body.data.status).toBe('DRAFT');
      // A draft is invisible to students.
      await check('draft hidden from Rahul', rahul, 'get', `/students/me/assignments/${assignmentId}`, 404);
      await check('publish', tutorA, 'post', `/assignments/${assignmentId}/publish`, 201);
      const row = await prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId }, include: { targets: true } });
      expect(row).toMatchObject({ courseId: math, createdBy: tutorA.id, status: 'PUBLISHED' });
      expect(row.targets.map((t) => t.targetId).sort()).toEqual([rahul.id, amit.id].sort());
      expect(row.targets.every((t) => t.targetType === 'STUDENT')).toBe(true);
    });
    it('overview shows two pending recipients to Tutor A only', async () => {
      const o = (await check('overview A', tutorA, 'get', '/tutors/me/assignments/overview', 200)).body.data;
      expect(o.totals).toMatchObject({ totalAssignments: 1, pending: 2, submitted: 0, evaluated: 0, overdue: 0 });
      expect(o.items[0]).toMatchObject({ assignedStudents: 2, subjectName: `${run} Mathematics` });
      const b = (await check('overview B', tutorB, 'get', '/tutors/me/assignments/overview', 200)).body.data;
      expect(b.totals.totalAssignments).toBe(0);
      expect(b.items).toEqual([]);
    });
  });

  describe('Scenario B: independent submissions', () => {
    it('Rahul and Amit see the assignment; Priya and Foreign do not', async () => {
      for (const s of [rahul, amit]) {
        const list = (await check('student list', s, 'get', '/students/me/assignments', 200)).body.data;
        expect(list.map((a: { id: string }) => a.id)).toContain(assignmentId);
      }
      for (const s of [priya, foreign]) {
        const list = (await check('unrelated student list', s, 'get', '/students/me/assignments', 200)).body.data;
        expect(list.map((a: { id: string }) => a.id)).not.toContain(assignmentId);
        await check('unrelated student detail', s, 'get', `/students/me/assignments/${assignmentId}`, 403);
      }
    });
    it('each submits different work', async () => {
      const r = await ok(call(rahul, 'post', `/assignments/${assignmentId}/submissions`, { writtenAnswer: 'Rahul: x = 2 or 3' }));
      rahulSub = (await ok(call(rahul, 'post', `/assignments/submissions/${r.id}/submit`))).id;
      // Amit is untouched by Rahul's hand-in.
      expect(await prisma.assignmentSubmission.count({ where: { assignmentId, studentId: amit.id } })).toBe(0);
      const o1 = (await call(tutorA, 'get', '/tutors/me/assignments/overview')).body.data;
      expect(o1.items[0].counts).toMatchObject({ SUBMITTED: 1, PENDING: 1 });
      const a = await ok(call(amit, 'post', `/assignments/${assignmentId}/submissions`, { writtenAnswer: 'Amit: roots are 2, 3' }));
      amitSub = (await ok(call(amit, 'post', `/assignments/submissions/${a.id}/submit`))).id;
      const rows = await prisma.assignmentSubmission.findMany({ where: { assignmentId }, orderBy: { createdAt: 'asc' } });
      expect(rows.map((x) => [x.studentId, x.writtenAnswer, x.submissionStatus])).toEqual([
        [rahul.id, 'Rahul: x = 2 or 3', 'SUBMITTED'],
        [amit.id, 'Amit: roots are 2, 3', 'SUBMITTED'],
      ]);
      expect(rahulSub).not.toBe(amitSub);
    });
    it('cross-student access is refused', async () => {
      await check('Rahul reads Amit submission', rahul, 'get', `/assignments/submissions/${amitSub}/status`, [403, 404]);
      await check('Amit edits Rahul submission', amit, 'patch', `/assignments/submissions/${rahulSub}`, [403, 404], { writtenAnswer: 'tampered' });
      await check('Amit resubmits Rahul submission', amit, 'post', `/assignments/submissions/${rahulSub}/resubmit`, [403, 404]);
      expect((await prisma.assignmentSubmission.findUniqueOrThrow({ where: { id: rahulSub } })).writtenAnswer).toBe('Rahul: x = 2 or 3');
    });
  });

  describe('Scenario C: independent evaluation and tutor-side security', () => {
    it('refuses evaluation and management by anyone but Tutor A', async () => {
      await check('student evaluates self', rahul, 'post', `/assignments/submissions/${rahulSub}/evaluate`, 403, { marksObtained: 100 });
      await check('Tutor B evaluates', tutorB, 'post', `/assignments/submissions/${rahulSub}/evaluate`, 403, { marksObtained: 1 });
      await check('anonymous evaluates', null, 'post', `/assignments/submissions/${rahulSub}/evaluate`, 401, { marksObtained: 1 });
      await check('Tutor B reads assignment', tutorB, 'get', `/assignments/${assignmentId}`, 403);
      await check('Tutor B lists submissions', tutorB, 'get', `/assignments/${assignmentId}/submissions`, 403);
      await check('Tutor B edits', tutorB, 'patch', `/assignments/${assignmentId}`, 403, { description: 'hijack' });
      await check('Tutor B cancels', tutorB, 'post', `/assignments/${assignmentId}/cancel`, 403);
      await check('student reads tutor detail', rahul, 'get', `/assignments/${assignmentId}`, 403);
      await check('student lists all submissions', rahul, 'get', `/assignments/${assignmentId}/submissions`, 403);
      await check('student cancels', rahul, 'post', `/assignments/${assignmentId}/cancel`, 403);
      expect(await prisma.assignmentEvaluation.count({ where: { submissionId: { in: [rahulSub, amitSub] } } })).toBe(0);
      expect((await prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } })).status).toBe('PUBLISHED');
    });
    it('rejects marks above the maximum', async () => {
      await check('over max', tutorA, 'post', `/assignments/submissions/${rahulSub}/evaluate`, 400, { marksObtained: 101 });
    });
    it('grades Rahul without touching Amit, then Amit separately', async () => {
      await check('evaluate Rahul', tutorA, 'post', `/assignments/submissions/${rahulSub}/evaluate`, 201, { marksObtained: 85, feedback: 'Good, show more steps', privateNotes: 'PRIVATE-NOTE' });
      const amitNow = await prisma.assignmentSubmission.findUniqueOrThrow({ where: { id: amitSub } });
      expect(amitNow.submissionStatus).toBe('SUBMITTED');
      expect(await prisma.assignmentEvaluation.count({ where: { submissionId: amitSub } })).toBe(0);
      const o = (await call(tutorA, 'get', '/tutors/me/assignments/overview')).body.data;
      expect(o.items[0].counts).toMatchObject({ EVALUATED: 1, SUBMITTED: 1 });
      await check('evaluate Amit', tutorA, 'post', `/assignments/submissions/${amitSub}/evaluate`, 201, { marksObtained: 62, feedback: 'Check the discriminant' });
      const evals = await prisma.assignmentEvaluation.findMany({ where: { submissionId: { in: [rahulSub, amitSub] } } });
      const by = new Map(evals.map((e) => [e.submissionId, e]));
      expect(Number(by.get(rahulSub)!.marksObtained)).toBe(85);
      expect(by.get(rahulSub)!.feedback).toBe('Good, show more steps');
      expect(Number(by.get(amitSub)!.marksObtained)).toBe(62);
      expect(by.get(amitSub)!.feedback).toBe('Check the discriminant');
    });
    it('students see only their own released grade and never private notes', async () => {
      const mine = (await check('Rahul status', rahul, 'get', `/assignments/submissions/${rahulSub}/status`, 200)).body.data;
      expect(mine.evaluations[0]).toMatchObject({ marksObtained: 85, privateNotes: null });
      expect(JSON.stringify(mine)).not.toContain('PRIVATE-NOTE');
      const detail = (await check('Amit detail', amit, 'get', `/students/me/assignments/${assignmentId}`, 200)).body.data;
      expect(JSON.stringify(detail)).not.toContain('Rahul');
      expect(JSON.stringify(detail)).not.toContain('PRIVATE-NOTE');
      const o = (await call(tutorA, 'get', '/tutors/me/assignments/overview')).body.data;
      expect(o.totals).toMatchObject({ pending: 0, submitted: 0, evaluated: 2 });
    });
    it('students cannot modify a graded submission or its marks', async () => {
      await check('Rahul edits graded', rahul, 'patch', `/assignments/submissions/${rahulSub}`, [400, 403, 409], { writtenAnswer: 'new', marksObtained: 100 });
      expect(Number((await prisma.assignmentEvaluation.findFirstOrThrow({ where: { submissionId: rahulSub } })).marksObtained)).toBe(85);
    });
  });

  describe('Parent consent', () => {
    const link = async (guardian: User, student: User) => {
      const invite = await ok(call(guardian, 'post', '/parents/me/invitations', { direction: 'PARENT_TO_STUDENT', targetEmail: student.email, relationshipType: 'MOTHER' }));
      const accepted = await ok(call(student, 'post', '/parents/invitations/accept', { invitationToken: invite.invitationToken }));
      await ok(call(student, 'post', `/parents/relationships/${accepted.relationshipId}/verify`, {}));
    };
    it('shows a child assignment only after link + VIEW_ASSIGNMENTS, and only that child', async () => {
      await check('unlinked parent', otherParent, 'get', `/parents/me/children/${rahul.id}/assignments`, 403);
      await link(parent, rahul);
      await check('linked, default permissions', parent, 'get', `/parents/me/children/${rahul.id}/assignments`, 403);
      await ok(call(rahul, 'put', `/parents/me/children/${rahul.id}/permissions`, { guardianUserId: parent.id, permissions: [{ permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus: 'GRANTED' }] }));
      const res = await check('granted', parent, 'get', `/parents/me/children/${rahul.id}/assignments`, 200);
      expect(JSON.stringify(res.body.data)).not.toContain(amit.id);
      expect(JSON.stringify(res.body.data)).not.toContain('PRIVATE-NOTE');
      await check("parent reads Amit's work", parent, 'get', `/parents/me/children/${amit.id}/assignments`, 403);
      await check('parent cannot grade', parent, 'post', `/assignments/submissions/${rahulSub}/evaluate`, 403, { marksObtained: 1 });
    });
  });

  describe('Scenario D: persistence after restart', () => {
    it('keeps assignment, submissions and evaluations after the application is restarted', async () => {
      await app.close();
      app = await boot();
      prisma = app.get((await import('../../../database/prisma.service')).PrismaService);
      const detail = (await check('after restart: detail', tutorA, 'get', `/assignments/${assignmentId}`, 200)).body.data;
      expect(detail.targets).toHaveLength(2);
      const subs = (await check('after restart: submissions', tutorA, 'get', `/assignments/${assignmentId}/submissions`, 200)).body.data;
      expect(subs).toHaveLength(2);
      const one = (await check('after restart: Rahul graded', rahul, 'get', `/assignments/submissions/${rahulSub}/status`, 200)).body.data;
      expect(one.evaluations[0]).toMatchObject({ marksObtained: 85, feedback: 'Good, show more steps' });
      const two = (await check('after restart: Amit graded', amit, 'get', `/assignments/submissions/${amitSub}/status`, 200)).body.data;
      expect(two.evaluations[0]).toMatchObject({ marksObtained: 62, feedback: 'Check the discriminant' });
    });
  });

  describe('Cancellation preserves history', () => {
    it('keeps submissions and grades when the assignment is cancelled', async () => {
      await check('cancel', tutorA, 'post', `/assignments/${assignmentId}/cancel`, 201);
      expect(await prisma.assignmentSubmission.count({ where: { assignmentId } })).toBe(2);
      expect(await prisma.assignmentEvaluation.count({ where: { submissionId: { in: [rahulSub, amitSub] } } })).toBe(2);
    });
  });
});
