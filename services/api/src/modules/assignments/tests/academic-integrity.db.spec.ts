/**
 * EDU-E2E-002: marks, attempts, targeting and parent access over HTTP against the real schema.
 * Each case reproduces a defect from the EDU-E2E-001 audit (D1–D11) and checks the corrected behaviour.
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

interface User {
  id: string;
  token: string;
  email: string;
}

(url ? describe : describe.skip)('academic records integrity (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(60_000);
  const run = `ai${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const HOUR = 3_600_000;

  let admin: User;
  let tutor: User;
  let otherTutor: User;
  let a: User; // on the course
  let b: User; // on the course
  let w: User; // on the course, withdraws
  let outsider: User; // on another course only
  let parent: User;
  let course: string;
  let otherCourse: string;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`),
    post: (path: string, body: object = {}) => http().post(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    put: (path: string, body: object) => http().put(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
  });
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
  const relogin = async (u: User) => {
    u.token = (await ok(http().post('/api/v1/identity/login').send({ identifier: u.email, password: PASSWORD }))).accessToken;
  };

  const assignment = async (title: string, targets: object[], extra: object = {}) =>
    as(tutor).post('/assignments', {
      courseId: course, title, assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 100,
      startAt: new Date(Date.now() - HOUR).toISOString(), dueAt: new Date(Date.now() + 24 * HOUR).toISOString(),
      targets, ...extra,
    });
  const published = async (title: string, students: User[], extra: object = {}) => {
    const made = await ok(assignment(title, students.map((s) => ({ targetType: 'STUDENT', targetId: s.id })), extra));
    await ok(as(tutor).post(`/assignments/${made.id}/publish`));
    return made.id as string;
  };
  const submitted = async (student: User, assignmentId: string, text = 'My working') => {
    const draft = await ok(as(student).post(`/assignments/${assignmentId}/submissions`, { writtenAnswer: text }));
    return (await ok(as(student).post(`/assignments/submissions/${draft.id}/submit`))).id as string;
  };

  beforeAll(async () => {
    // Set before the application is imported, so no .env file can point it anywhere else.
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';

    const { AppModule } = await import('../../../app.module');
    const { PrismaService } = await import('../../../database/prisma.service');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    admin = await register('admin', 'STUDENT');
    // There is no public way to become an administrator; the throwaway database is changed directly.
    await prisma.userRole.deleteMany({ where: { userId: admin.id } });
    const superAdmin = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({ data: { userId: admin.id, roleId: superAdmin.id } });
    await relogin(admin);

    tutor = await register('tutor', 'TUTOR');
    otherTutor = await register('other', 'TUTOR');
    for (const t of [tutor, otherTutor]) {
      await ok(as(t).post('/tutors/me/onboarding'));
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      // SETUP: an application is approved only once submitted (EDU-TUTOR-VERIFY-001 / ADMIN-USERS-002).
      await prisma.tutorProfile.update({ where: { id: profile.id }, data: { verificationStatus: 'SUBMITTED', submittedAt: new Date() } });
      await ok(as(admin).post(`/admin/tutors/${profile.id}/approve`, { reviewNotes: 'db test' }));
      await relogin(t);
    }

    const pathway = await prisma.educationPathway.findFirstOrThrow();
    const subject = await ok(as(admin).post('/admin/courses/subjects', { name: `${run} Mathematics` }));
    const level = await ok(as(admin).post('/admin/courses/levels', { name: `${run} Grade 6-7`, pathwayId: pathway.id }));
    const makeCourse = async (title: string, t: User) => {
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: t.id } });
      const made = await ok(as(admin).post('/admin/courses', { title: `${run} ${title}`, subjectId: subject.id, educationLevelId: level.id, tutorId: profile.id }));
      const id = (made.id ?? made.courseId) as string;
      await ok(as(t).post(`/courses/${id}/modules`, { title: 'Module 1', sequenceNumber: 1 }));
      // Publishing needs lesson content, which these tests do not exercise.
      await prisma.course.update({ where: { id }, data: { status: 'PUBLISHED' } });
      await prisma.courseVersion.updateMany({ where: { courseId: id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
      return id;
    };
    course = await makeCourse('Mathematics', tutor);
    otherCourse = await makeCourse('Other', otherTutor);

    a = await register('a', 'STUDENT');
    b = await register('b', 'STUDENT');
    w = await register('w', 'STUDENT');
    outsider = await register('outsider', 'STUDENT');
    parent = await register('parent', 'PARENT');
    for (const s of [a, b, w]) await ok(as(s).post('/enrolments/courses', { courseId: course }));
    await ok(as(outsider).post('/enrolments/courses', { courseId: otherCourse }));
  }, 180_000);

  afterAll(async () => {
    if (app) await app.close();
  });

  describe('D1 grades', () => {
    it('releases a grade that was first saved as a draft, keeping one evaluation per submission', async () => {
      const id = await published(`${run} D1`, [a]);
      const sub = await submitted(a, id);
      await ok(as(tutor).post(`/assignments/submissions/${sub}/evaluate`, { marksObtained: 60, feedback: 'draft', publish: false }));
      await ok(as(tutor).post(`/assignments/submissions/${sub}/evaluate`, { marksObtained: 72, feedback: 'Well argued', publish: false }));

      let mine = await ok(as(a).get(`/assignments/submissions/${sub}/status`));
      expect(mine.evaluations).toHaveLength(0);

      const released = await as(tutor).post(`/assignments/submissions/${sub}/evaluate`, { marksObtained: 80, feedback: 'Released' });
      expect(released.status).toBe(201);
      mine = await ok(as(a).get(`/assignments/submissions/${sub}/status`));
      expect(mine.submissionStatus).toBe('EVALUATED');
      expect(mine.evaluations).toHaveLength(1);
      expect(mine.evaluations[0]).toMatchObject({ marksObtained: 80, feedback: 'Released', privateNotes: null });
      expect(await prisma.assignmentEvaluation.count({ where: { submissionId: sub } })).toBe(1);
      const audit = await prisma.assignmentAuditLog.findMany({ where: { assignmentId: id }, orderBy: { createdAt: 'asc' } });
      expect(audit.map((l) => l.action)).toEqual(['CREATE_ASSIGNMENT', 'PUBLISH_ASSIGNMENT', 'SAVE_DRAFT_EVALUATION', 'SAVE_DRAFT_EVALUATION', 'PUBLISH_EVALUATION']);
    });

    it('refuses to change a released grade through evaluate', async () => {
      const id = await published(`${run} D1b`, [a]);
      const sub = await submitted(a, id);
      await ok(as(tutor).post(`/assignments/submissions/${sub}/evaluate`, { marksObtained: 50 }));
      expect((await as(tutor).post(`/assignments/submissions/${sub}/evaluate`, { marksObtained: 90 })).status).toBe(409);
      expect(Number((await prisma.assignmentEvaluation.findFirstOrThrow({ where: { submissionId: sub } })).marksObtained)).toBe(50);
    });
  });

  describe('D2 examination papers', () => {
    it('sends students only the question fields they need before answers are released', async () => {
      const bank = await ok(as(tutor).post('/question-banks', { name: `${run} bank`, courseId: course }));
      const add = (body: object) => ok(as(tutor).post(`/question-banks/${bank.id}/questions`, body));
      const mcq = await add({ questionType: 'MCQ_SINGLE', questionText: 'Pick', questionData: { correctOptionSequence: 1, hint: 'SECRET-HINT' }, options: [{ optionText: 'one', sequenceNumber: 1 }, { optionText: 'two', sequenceNumber: 2 }] });
      const short = await add({ questionType: 'SHORT_ANSWER', questionText: 'Explain', questionData: { sampleAnswer: 'SECRET-SAMPLE', keywords: ['SECRET-KEYWORD'] } });
      const long = await add({ questionType: 'LONG_ANSWER', questionText: 'Prove', questionData: { modelAnswer: 'SECRET-MODEL', rubric: 'SECRET-RUBRIC' } });
      const match = await add({ questionType: 'MATCH_FOLLOWING', questionText: 'Match', questionData: { pairs: [{ left: 'L1', right: 'R1' }, { left: 'L2', right: 'R2' }], notes: 'SECRET-NOTE' } });
      const order = await add({ questionType: 'ORDERING', questionText: 'Order', questionData: { items: ['x', 'y', 'z'], correctOrder: ['x', 'y', 'z'] } });
      const questions = [mcq, short, long, match, order].map((q, i) => ({ questionId: q.id, marks: 2, sequenceNumber: i + 1 }));
      const exam = await ok(as(tutor).post('/examinations', {
        title: `${run} D2`, courseId: course, durationMinutes: 30,
        startAt: new Date(Date.now() - 60_000).toISOString(), endAt: new Date(Date.now() + 24 * HOUR).toISOString(),
        questions, targets: [{ targetType: 'STUDENT', targetId: b.id }],
      }));
      await ok(as(tutor).post(`/examinations/${exam.id}/publish`));

      const res = await as(b).post(`/examinations/${exam.id}/start`);
      expect(res.status).toBe(201);
      const text = JSON.stringify(res.body.data);
      for (const secret of ['SECRET-HINT', 'SECRET-SAMPLE', 'SECRET-KEYWORD', 'SECRET-MODEL', 'SECRET-RUBRIC', 'SECRET-NOTE', 'correctOption', 'correctOrder']) {
        expect(text).not.toContain(secret);
      }
      const data = (type: string) => res.body.data.questions.find((q: { questionSnapshot: { questionType: string } }) => q.questionSnapshot.questionType === type).questionSnapshot.questionData;
      expect(data('MATCH_FOLLOWING').leftItems).toEqual(['L1', 'L2']);
      expect([...data('MATCH_FOLLOWING').rightItems].sort()).toEqual(['R1', 'R2']);
      expect([...data('ORDERING').items].sort()).toEqual(['x', 'y', 'z']);
      expect(data('SHORT_ANSWER')).toEqual({});
    });
  });

  describe('D3 and D9 examination results', () => {
    let exam: { id: string };
    beforeAll(async () => {
      const bank = await ok(as(tutor).post('/question-banks', { name: `${run} results`, courseId: course }));
      const mcq = await ok(as(tutor).post(`/question-banks/${bank.id}/questions`, { questionType: 'MCQ_SINGLE', questionText: 'Pick', questionData: { correctOptionSequence: 1 }, options: [{ optionText: 'one', sequenceNumber: 1 }, { optionText: 'two', sequenceNumber: 2 }] }));
      const short = await ok(as(tutor).post(`/question-banks/${bank.id}/questions`, { questionType: 'SHORT_ANSWER', questionText: 'Explain', questionData: {} }));
      const long = await ok(as(tutor).post(`/question-banks/${bank.id}/questions`, { questionType: 'LONG_ANSWER', questionText: 'Prove', questionData: {} }));
      exam = await ok(as(tutor).post('/examinations', {
        title: `${run} D3`, courseId: course, durationMinutes: 30,
        startAt: new Date(Date.now() - 60_000).toISOString(), endAt: new Date(Date.now() + 24 * HOUR).toISOString(),
        questions: [{ questionId: mcq.id, marks: 1, sequenceNumber: 1 }, { questionId: short.id, marks: 2, sequenceNumber: 2 }, { questionId: long.id, marks: 5, sequenceNumber: 3 }],
        targets: [a, b].map((s) => ({ targetType: 'STUDENT', targetId: s.id })),
      }));
      await ok(as(tutor).post(`/examinations/${exam.id}/publish`));
    });

    it('does not release the result of an attempt that is still in progress', async () => {
      const attempt = await ok(as(a).post(`/examinations/${exam.id}/start`));
      const res = await as(tutor).post(`/examination-attempts/${attempt.id}/publish-result`);
      expect(res.status).toBe(409);
      expect(await prisma.examinationResult.count({ where: { attemptId: attempt.id } })).toBe(0);
      // The student can still finish.
      await ok(as(a).put(`/examination-attempts/${attempt.id}/answers/${attempt.questions[0].questionId}`, { answerData: { selectedOptionSequence: 1 } }));
      const both = await Promise.all([0, 1].map(() => as(a).post(`/examination-attempts/${attempt.id}/submit`)));
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('releases a result only after every written answer is marked', async () => {
      const attempt = (await prisma.examinationAttempt.findFirstOrThrow({ where: { examinationId: exam.id, studentId: a.id }, include: { questions: { orderBy: { sequenceNumber: 'asc' } } } }));
      expect(attempt.resultStatus).toBe('PENDING');
      expect((await as(tutor).post(`/examination-attempts/${attempt.id}/publish-result`)).status).toBe(409);

      const [, short, long] = attempt.questions;
      const partly = await ok(as(tutor).post(`/examination-attempts/${attempt.id}/evaluate`, { evaluations: [{ attemptQuestionId: short.id, awardedMarks: 2 }] }));
      expect(partly.resultStatus).toBe('PENDING');
      expect((await as(tutor).post(`/examination-attempts/${attempt.id}/publish-result`)).status).toBe(409);

      const marked = await ok(as(tutor).post(`/examination-attempts/${attempt.id}/evaluate`, { evaluations: [{ attemptQuestionId: long.id, awardedMarks: 3 }] }));
      expect(marked).toMatchObject({ resultStatus: 'EVALUATED', marksObtained: 6 });
      const result = await ok(as(tutor).post(`/examination-attempts/${attempt.id}/publish-result`));
      expect(result).toMatchObject({ marksObtained: 6, totalMarks: 8, percentage: 75 });
      expect((await ok(as(a).get(`/examination-attempts/${attempt.id}/result`))).marksObtained).toBe(6);
      // A released result is not re-marked behind the student's back.
      expect((await as(tutor).post(`/examination-attempts/${attempt.id}/evaluate`, { evaluations: [{ attemptQuestionId: long.id, awardedMarks: 5 }] })).status).toBe(409);
    });
  });

  describe('D4 and D5 tutor scope', () => {
    it('refuses assignment targets outside the course', async () => {
      expect((await assignment(`${run} D4`, [{ targetType: 'STUDENT', targetId: outsider.id }])).status).toBe(403);
      expect((await assignment(`${run} D4b`, [{ targetType: 'COURSE_ENROLMENT', targetId: otherCourse }])).status).toBe(403);
      expect((await assignment(`${run} D4c`, [{ targetType: 'STUDENT', targetId: a.id }])).status).toBe(201);
    });

    it('ends access to assignments when the tutor is removed from the course', async () => {
      const id = await published(`${run} D5`, [a]);
      await submitted(a, id);
      const profile = await prisma.tutorProfile.findUniqueOrThrow({ where: { userId: tutor.id } });
      const removed = await prisma.tutorSubjectExpertise.findMany({ where: { tutorId: profile.id, courseId: course } });
      await prisma.tutorSubjectExpertise.deleteMany({ where: { tutorId: profile.id, courseId: course } });
      try {
        expect((await as(tutor).get(`/assignments/${id}/submissions`)).status).toBe(403);
        expect((await ok(as(tutor).get('/assignments'))).map((x: { id: string }) => x.id)).not.toContain(id);
      } finally {
        await prisma.tutorSubjectExpertise.createMany({ data: removed });
      }
      expect((await as(tutor).get(`/assignments/${id}/submissions`)).status).toBe(200);
    });
  });

  describe('D6 withdrawn students', () => {
    it('stops a withdrawn student starting or handing in work for the course', async () => {
      const id = await published(`${run} D6`, [w]);
      const draft = await ok(as(w).post(`/assignments/${id}/submissions`, { writtenAnswer: 'before leaving' }));
      const bank = await ok(as(tutor).post('/question-banks', { name: `${run} D6`, courseId: course }));
      const q = await ok(as(tutor).post(`/question-banks/${bank.id}/questions`, { questionType: 'TRUE_FALSE', questionText: 'Yes?', questionData: { correctAnswer: true } }));
      const exam = await ok(as(tutor).post('/examinations', {
        title: `${run} D6`, courseId: course, durationMinutes: 30,
        startAt: new Date(Date.now() - 60_000).toISOString(), endAt: new Date(Date.now() + 24 * HOUR).toISOString(),
        questions: [{ questionId: q.id, marks: 1, sequenceNumber: 1 }], targets: [{ targetType: 'STUDENT', targetId: w.id }],
      }));
      await ok(as(tutor).post(`/examinations/${exam.id}/publish`));

      const enrolment = await prisma.studentCourseEnrolment.findFirstOrThrow({ where: { studentId: w.id, courseId: course } });
      await ok(as(w).post(`/enrolments/courses/${enrolment.id}/cancel`));

      expect((await as(w).post(`/assignments/submissions/${draft.id}/submit`)).status).toBe(403);
      expect((await as(w).post(`/assignments/${id}/start`)).status).toBe(403);
      expect((await as(w).post(`/examinations/${exam.id}/start`)).status).toBe(403);
      expect((await ok(as(w).get('/students/me/examinations'))).map((e: { id: string }) => e.id)).not.toContain(exam.id);
      expect((await ok(as(w).get('/students/me/assignments'))).map((x: { id: string }) => x.id)).not.toContain(id);
    });
  });

  describe('D9 and D10 submission state', () => {
    it('creates one resubmission for a double click', async () => {
      const id = await published(`${run} D9`, [b], { allowResubmission: true, maximumAttempts: 5 });
      const sub = await submitted(b, id);
      const both = await Promise.all([0, 1].map(() => as(b).post(`/assignments/submissions/${sub}/resubmit`, { writtenAnswer: 'second' })));
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await prisma.assignmentSubmission.count({ where: { assignmentId: id, studentId: b.id } })).toBe(2);
    });

    it('returns only submitted work, and only once', async () => {
      const id = await published(`${run} D10`, [b]);
      const draft = await ok(as(b).post(`/assignments/${id}/submissions`, { writtenAnswer: 'unfinished' }));
      expect((await as(tutor).post(`/assignments/submissions/${draft.id}/return`, { revisionInstructions: 'x' })).status).toBe(409);
      await ok(as(b).post(`/assignments/submissions/${draft.id}/submit`));
      const both = await Promise.all([0, 1].map(() => as(tutor).post(`/assignments/submissions/${draft.id}/return`, { revisionInstructions: 'Redo Q2' })));
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await prisma.assignmentRevisionRequest.count({ where: { submissionId: draft.id } })).toBe(1);
    });
  });

  describe('D7 parent analytics', () => {
    const overview = () => as(parent).get(`/analytics/parents/me/children/${a.id}/overview`);
    it('refuses a relationship with no permission records', async () => {
      const rel = await prisma.studentGuardianRelationship.create({
        data: { studentId: a.id, guardianUserId: parent.id, accessStatus: 'ACTIVE', requestedBy: parent.id, verifiedAt: new Date(), activatedAt: new Date() },
      });
      expect((await overview()).status).toBe(403);

      await prisma.guardianAccessPermission.create({ data: { relationshipId: rel.id, permissionCode: 'VIEW_PROGRESS', permissionStatus: 'GRANTED' } });
      const progress = await overview();
      expect(progress.status).toBe(200);
      // Progress alone does not reveal marks.
      expect(progress.body.data).toMatchObject({ examinationAveragePercentage: null, assignmentAveragePercentage: null, overallPerformanceScore: null });

      await prisma.guardianAccessPermission.create({ data: { relationshipId: rel.id, permissionCode: 'VIEW_RESULTS', permissionStatus: 'GRANTED' } });
      expect((await overview()).body.data.examinationAveragePercentage).toBe(75);

      await prisma.guardianAccessPermission.updateMany({ where: { relationshipId: rel.id }, data: { permissionStatus: 'REVOKED' } });
      expect((await overview()).status).toBe(403);
    });
  });

  describe('D8 submission rate', () => {
    it('counts assignments that are due but were never opened', async () => {
      const learner = await register('rate', 'STUDENT');
      await ok(as(learner).post('/enrolments/courses', { courseId: course }));
      const done = await published(`${run} D8 done`, [learner]);
      await submitted(learner, done);
      const missed = await published(`${run} D8 missed`, [learner], { allowLateSubmission: true });
      await prisma.assignment.update({ where: { id: missed }, data: { dueAt: new Date(Date.now() - 60_000) } });
      await published(`${run} D8 open`, [learner]); // not due yet and not started: not counted either way

      const mine = await ok(as(learner).get('/analytics/students/me/overview'));
      expect(mine.assignmentSubmissionRate).toBe(50);
    });
  });

  describe('D11 attachments', () => {
    it('records an upload request instead of failing, and refuses to attach a file that never arrived', async () => {
      const id = await published(`${run} D11`, [a]);
      // With no storage service configured here, no upload address is issued (the full lifecycle is assignment-upload.db.spec.ts).
      const init = await as(a).post('/assignment-uploads/initiate', { assignmentId: id, title: 'work', fileName: 'work.pdf', mimeType: 'application/pdf', fileSizeBytes: 1000, resourceType: 'PDF' });
      expect(init.status).toBe(503);
      // A file that was started but never arrived cannot be attached.
      const [{ id: pending }] = await prisma.$queryRawUnsafe<{ id: string }[]>(
        `insert into learning_resources (owner_user_id, title, resource_type, storage_key, mime_type, file_size_bytes, scan_status, status)
         values ($1::uuid, 'work', 'PDF', $2, 'application/pdf', 1000, 'PENDING', 'DRAFT') returning id::text`,
        a.id, `submissions/${id}/${a.id}/00000000-0000-4000-8000-000000000000-work.pdf`,
      );
      expect((await as(a).post('/assignment-uploads/complete', { resourceId: pending })).status).toBe(503);
      const attach = await as(a).post(`/assignments/${id}/submissions`, {
        writtenAnswer: 'see file', files: [{ resourceId: pending, fileCategory: 'DOCUMENT', displayName: 'work.pdf', sequenceNumber: 1 }],
      });
      expect(attach.status).toBe(400);
    });
  });
});
