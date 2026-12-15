/**
 * A parent's view of their children's assignments, over HTTP against the real schema (EDU-WEB-035).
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
type Kid = 'asha' | 'ben' | 'cara' | 'stranger';

(url ? describe : describe.skip)('parent view of children’s assignments (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `pa${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  let admin: User;
  let tutor: User;
  let parent: User;
  let secondParent: User;
  let childless: User;
  const kids = {} as Record<Kid, User>;
  const links = {} as Record<Kid, string>;
  const ids: Record<string, string> = {};
  let courseId: string;
  // Ben's and the stranger's course: work can only be set for students enrolled on the course.
  let otherCourseId: string;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`),
    post: (path: string, body: object = {}) =>
      http().post(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    put: (path: string, body: object) =>
      http().put(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    patch: (path: string, body: object) =>
      http().patch(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
  });
  const ok = async (req: PromiseLike<request.Response>) => {
    const res = await req;
    if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };

  const register = async (name: string, role: string): Promise<User> => {
    const email = `${run}-${name}@example.test`;
    const data = await ok(http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }));
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    return { id: user.id, token: data.accessToken, email };
  };

  /** The real linking steps: parent invites, student accepts and verifies. */
  const link = async (guardian: User, student: User) => {
    const invite = await ok(
      as(guardian).post('/parents/me/invitations', {
        direction: 'PARENT_TO_STUDENT',
        targetEmail: student.email,
        relationshipType: 'MOTHER',
      }),
    );
    const accepted = await ok(as(student).post('/parents/invitations/accept', { invitationToken: invite.invitationToken }));
    await ok(as(student).post(`/parents/relationships/${accepted.relationshipId}/verify`, {}));
    return accepted.relationshipId as string;
  };

  const share = (student: User, guardian: User, permissionStatus: 'GRANTED' | 'REVOKED' = 'GRANTED') =>
    ok(
      as(student).put(`/parents/me/children/${student.id}/permissions`, {
        guardianUserId: guardian.id,
        permissions: [{ permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus }],
      }),
    );

  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  const assignment = async (key: string, targets: object[], extra: object = {}, publish = true) => {
    const created = await ok(
      as(admin).post('/assignments', {
        courseId,
        title: `${run} ${key}`,
        instructions: `Instructions for ${key}`,
        assignmentType: 'WRITTEN_HOMEWORK',
        maximumMarks: 20,
        startAt: day(-10),
        dueAt: day(5),
        targets,
        ...extra,
      }),
    );
    if (publish) await ok(as(admin).post(`/assignments/${created.id}/publish`));
    ids[key] = created.id;
  };
  const to = (kid: Kid) => [{ targetType: 'STUDENT', targetId: kids[kid].id }];

  const draft = (kid: Kid, key: string) =>
    ok(as(kids[kid]).post(`/assignments/${ids[key]}/submissions`, { writtenAnswer: `Private answer of ${kid}` }));
  const submit = async (kid: Kid, key: string) => {
    const made = await draft(kid, key);
    await ok(as(kids[kid]).post(`/assignments/submissions/${made.id}/submit`));
    return made.id as string;
  };

  const list = async (user: User, query = '') => (await ok(as(user).get(`/parents/me/children/assignments${query}`)));
  const titles = (data: { items: { title: string }[] }) => data.items.map((i) => i.title.replace(`${run} `, '')).sort();
  const item = (data: { items: { assignmentId: string }[] }, key: string) =>
    data.items.find((i) => i.assignmentId === ids[key]) as Record<string, any>;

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
    await bootstrapAdmin(prisma, `${run}-admin@example.test`, PASSWORD);
    const login = await ok(
      http().post('/api/v1/identity/login').send({ identifier: `${run}-admin@example.test`, password: PASSWORD }) as request.Test,
    );
    admin = { id: '', token: login.accessToken, email: `${run}-admin@example.test` };

    tutor = await register('tutor', 'TUTOR');
    parent = await register('parent', 'PARENT');
    secondParent = await register('second', 'PARENT');
    childless = await register('childless', 'PARENT');
    for (const kid of ['asha', 'ben', 'cara', 'stranger'] as const) {
      kids[kid] = await register(kid, 'STUDENT');
      const displayName = kid[0].toUpperCase() + kid.slice(1);
      await prisma.userProfile.upsert({
        where: { userId: kids[kid].id },
        update: { displayName },
        create: { userId: kids[kid].id, firstName: displayName, lastName: 'Test', displayName },
      });
    }

    const options = await ok(as(admin).get('/admin/courses/options'));
    const subjectId = (await ok(as(admin).post('/admin/courses/subjects', { name: `${run} subject` }))).id;
    const levelId = (await ok(as(admin).post('/admin/courses/levels', { name: `${run} level`, pathwayId: options.pathways[0].id }))).id;
    courseId = (await ok(as(admin).post('/admin/courses', { title: `${run} Physics`, description: 'Motion, speed and force for class nine', subjectId, educationLevelId: levelId }))).id;
    const moduleId = (await ok(as(admin).post(`/courses/${courseId}/modules`, { title: 'Motion' }))).id;
    await ok(
      as(admin).post(`/modules/${moduleId}/lessons`, {
        title: 'Speed',
        lessonType: 'TEXT',
        contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: 'One' }, sequenceNumber: 1 }],
      }),
    );
    await ok(as(admin).post(`/admin/courses/${courseId}/publish`));
    await prisma.$executeRaw`INSERT INTO student_course_enrolments (student_id, course_id, enrolment_source, status)
      VALUES (${kids.asha.id}::uuid, ${courseId}::uuid, 'DIRECT', 'ACTIVE')`;
    otherCourseId = (await ok(as(admin).post('/admin/courses', { title: `${run} Chemistry`, description: 'Atoms, mixtures and reactions for class nine', subjectId, educationLevelId: levelId }))).id;
    const otherModuleId = (await ok(as(admin).post(`/courses/${otherCourseId}/modules`, { title: 'Atoms' }))).id;
    await ok(
      as(admin).post(`/modules/${otherModuleId}/lessons`, {
        title: 'Elements',
        lessonType: 'TEXT',
        contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: 'One' }, sequenceNumber: 1 }],
      }),
    );
    await ok(as(admin).post(`/admin/courses/${otherCourseId}/publish`));
    for (const kid of ['ben', 'stranger'] as const) {
      await prisma.$executeRaw`INSERT INTO student_course_enrolments (student_id, course_id, enrolment_source, status)
        VALUES (${kids[kid].id}::uuid, ${otherCourseId}::uuid, 'DIRECT', 'ACTIVE')`;
    }

    // Created directly: the upload endpoint writes a status that the real schema rejects (see the report).
    const owner = await prisma.user.findFirstOrThrow({ where: { email: admin.email } });
    const worksheet = await prisma.learningResource.create({
      data: { resourceType: 'PDF', title: 'Worksheet', ownerUserId: owner.id, status: 'READY', externalUrl: 'https://example.test/never-shown.pdf' },
    });
    await assignment('new', [{ targetType: 'COURSE_ENROLMENT', targetId: courseId }], {
      // No lessonId: the schema still ties it to the old `lessons` table (see the report).
      moduleId,
      resources: [{ resourceId: worksheet.id, displayTitle: 'Worksheet.pdf', sequenceNumber: 1 }],
    });
    await assignment('overdue', to('asha'), { dueAt: day(-1) });
    await assignment('submitted', to('asha'));
    await assignment('graded', to('asha'));
    await assignment('unreleased', to('asha'));
    await assignment('returned', to('asha'));
    await assignment('drafting', to('asha'));
    await assignment('unpublished', to('asha'), {}, false);
    await assignment('late', to('ben'), { courseId: otherCourseId, dueAt: day(-2), allowLateSubmission: true });
    await assignment('someoneElse', to('stranger'), { courseId: otherCourseId });

    await submit('asha', 'submitted');
    await ok(
      as(admin).post(`/assignments/submissions/${await submit('asha', 'graded')}/evaluate`, {
        marksObtained: 17,
        feedback: 'Well explained.',
        privateNotes: 'PRIVATE-MODERATION',
        publish: true,
      }),
    );
    await ok(
      as(admin).post(`/assignments/submissions/${await submit('asha', 'unreleased')}/evaluate`, {
        marksObtained: 3,
        feedback: 'UNRELEASED-FEEDBACK',
        publish: false,
      }),
    );
    await ok(
      as(admin).post(`/assignments/submissions/${await submit('asha', 'returned')}/return`, {
        revisionInstructions: 'Show your working.',
      }),
    );
    await draft('asha', 'drafting');
    await submit('ben', 'late');

    for (const kid of ['asha', 'ben', 'cara'] as const) {
      links[kid] = await link(parent, kids[kid]);
      await share(kids[kid], parent);
    }
    // Linked, but with the default permissions only.
    await link(secondParent, kids.asha);
  }, 180000);

  afterAll(async () => {
    await app?.close();
  });

  it('shows every shared child’s published assignments with a status taken from the real records', async () => {
    const data = await list(parent);
    expect(titles(data)).toEqual(['drafting', 'graded', 'late', 'new', 'overdue', 'returned', 'submitted', 'unreleased']);
    expect(Object.fromEntries(['new', 'overdue', 'submitted', 'graded', 'unreleased', 'returned', 'drafting', 'late'].map((k) => [k, item(data, k).status]))).toEqual({
      new: 'NOT_STARTED',
      overdue: 'OVERDUE',
      submitted: 'SUBMITTED',
      graded: 'GRADED',
      unreleased: 'SUBMITTED',
      returned: 'REVISION_REQUIRED',
      drafting: 'IN_PROGRESS',
      late: 'SUBMITTED',
    });
    expect(data.summary).toEqual({ total: 8, pending: 4, submitted: 3, graded: 1, overdue: 1 });
    expect(item(data, 'late')).toMatchObject({ studentName: 'Ben', isLate: true });
    expect(item(data, 'new')).toMatchObject({
      studentName: 'Asha',
      courseName: `${run} Physics`,
      moduleTitle: 'Motion',
      lessonTitle: null,
      submittedAt: null,
    });
  });

  it('counts per child, including a child with no assignments', async () => {
    const data = await list(parent);
    const byName = Object.fromEntries(data.children.map((c: any) => [c.studentName, c]));
    expect(byName.Asha.summary).toEqual({ total: 7, pending: 4, submitted: 2, graded: 1, overdue: 1 });
    expect(byName.Ben.summary).toEqual({ total: 1, pending: 0, submitted: 1, graded: 0, overdue: 0 });
    expect(byName.Cara).toMatchObject({ shared: true, summary: { total: 0 } });
  });

  it('filters by child, course, status and group', async () => {
    expect(titles(await list(parent, `?studentId=${kids.ben.id}`))).toEqual(['late']);
    expect((await list(parent, `?studentId=${kids.cara.id}`)).items).toEqual([]);
    expect((await list(parent, `?courseId=${courseId}`)).items).toHaveLength(7);
    expect(titles(await list(parent, `?courseId=${otherCourseId}`))).toEqual(['late']);
    expect((await list(parent, `?courseId=${kids.ben.id}`)).items).toEqual([]);
    expect(titles(await list(parent, '?status=GRADED'))).toEqual(['graded']);
    expect(titles(await list(parent, '?group=PENDING'))).toEqual(['drafting', 'new', 'overdue', 'returned']);
    await as(parent).get('/parents/me/children/assignments?status=DONE').expect(400);
    await as(parent).get('/parents/me/children/assignments?parentId=x').expect(400);
  });

  it('shows a grade and feedback only once released, and never private material', async () => {
    const data = await list(parent);
    expect(item(data, 'graded').grade).toMatchObject({ marksObtained: 17, maximumMarks: 20, percentage: 85 });
    expect(item(data, 'graded').feedback).toBe('Well explained.');
    expect(item(data, 'unreleased')).toMatchObject({ grade: null, feedback: null });

    for (const key of ['graded', 'unreleased']) {
      const body = JSON.stringify(
        await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/assignments/${ids[key]}`)),
      );
      expect(body).not.toMatch(/PRIVATE-MODERATION|UNRELEASED-FEEDBACK|Private answer|evaluator|privateNotes|createdBy|storageKey|never-shown/);
    }
    expect(JSON.stringify(data)).not.toMatch(/PRIVATE-MODERATION|UNRELEASED-FEEDBACK|Private answer/);
  });

  it('gives one assignment with its instructions and attachment names', async () => {
    const data = await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/assignments/${ids.new}`));
    expect(data).toMatchObject({
      studentName: 'Asha',
      instructions: 'Instructions for new',
      maximumMarks: 20,
      resources: [{ title: 'Worksheet.pdf' }],
      submittedFiles: [],
    });
  });

  it('refuses anyone without an active, shared link', async () => {
    await http().get('/api/v1/parents/me/children/assignments').expect(401);
    await http().get(`/api/v1/parents/me/children/${kids.asha.id}/assignments/${ids.graded}`).expect(401);
    await as(kids.asha).get('/parents/me/children/assignments').expect(403);
    await as(tutor).get('/parents/me/children/assignments').expect(403);

    await as(parent).get(`/parents/me/children/assignments?studentId=${kids.stranger.id}`).expect(403);
    await as(parent).get(`/parents/me/children/${kids.stranger.id}/assignments/${ids.someoneElse}`).expect(403);
    await as(childless).get(`/parents/me/children/${kids.asha.id}/assignments/${ids.graded}`).expect(403);
    // Another child's assignment, or an unpublished one, under an allowed child ID.
    await as(parent).get(`/parents/me/children/${kids.asha.id}/assignments/${ids.someoneElse}`).expect(404);
    await as(parent).get(`/parents/me/children/${kids.asha.id}/assignments/${ids.late}`).expect(404);
    await as(parent).get(`/parents/me/children/${kids.asha.id}/assignments/${ids.unpublished}`).expect(404);

    expect(await list(childless)).toMatchObject({ children: [], items: [], summary: { total: 0 } });
  });

  it('keeps assignments from a linked parent who was not given VIEW_ASSIGNMENTS, until they are', async () => {
    const before = await list(secondParent);
    expect(before.children).toEqual([expect.objectContaining({ studentName: 'Asha', shared: false, summary: null })]);
    expect(before.items).toEqual([]);
    await as(secondParent).get(`/parents/me/children/assignments?studentId=${kids.asha.id}`).expect(403);
    await as(secondParent).get(`/parents/me/children/${kids.asha.id}/assignments/${ids.graded}`).expect(403);
    await as(secondParent).get(`/parents/me/children/${kids.asha.id}/assignments`).expect(403);
    // A parent cannot grant it to themself.
    await as(secondParent)
      .put(`/parents/me/children/${kids.asha.id}/permissions`, {
        permissions: [{ permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus: 'GRANTED' }],
      })
      .expect(403);

    await share(kids.asha, secondParent);
    expect((await list(secondParent)).items).toHaveLength(7);
    await share(kids.asha, secondParent, 'REVOKED');
    expect((await list(secondParent)).items).toEqual([]);
  });

  it('feeds the dashboard from the same records', async () => {
    const home = await ok(as(parent).get(`/parents/me/dashboard?studentId=${kids.asha.id}`));
    expect(home.summary.assignments).toMatchObject({
      integrationStatus: 'AVAILABLE',
      totalAssigned: 7,
      pendingCount: 4,
      submittedCount: 2,
      evaluatedCount: 1,
      overdueCount: 1,
    });
    const child = await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/assignments`));
    expect(child.items).toHaveLength(7);
    const summaryPage = await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/dashboard`));
    expect(summaryPage.assignments).toMatchObject({ status: 'AVAILABLE', pendingCount: 4 });
    const restricted = await ok(as(secondParent).get(`/parents/me/dashboard?studentId=${kids.asha.id}`));
    expect(restricted.summary.assignments).toMatchObject({ status: 'RESTRICTED' });
    expect(await prisma.parentDashboardAccessLog.count({ where: { studentId: kids.asha.id, resourceType: 'ASSIGNMENTS' } })).toBeGreaterThan(0);
  });

  it('lets a parent change nothing, and leaves the student and staff views as they were', async () => {
    await as(parent).patch(`/assignments/${ids.graded}`, { title: 'Changed' }).expect(403);
    await as(parent).post(`/assignments/${ids.new}/submissions`, { writtenAnswer: 'By a parent' }).expect(403);
    await as(parent).post(`/assignments/${ids.new}/publish`).expect(403);
    await as(parent).post(`/parents/me/children/${kids.asha.id}/assignments/${ids.new}`).expect(404);

    const own = await ok(as(kids.asha).get('/students/me/assignments'));
    expect(own).toHaveLength(7);
    const submissions = await ok(as(admin).get(`/assignments/${ids.graded}/submissions`));
    expect(submissions).toHaveLength(1);
  });

  it('closes access as soon as the link is revoked', async () => {
    await ok(as(kids.ben).post(`/parents/me/children/${kids.ben.id}/revoke`, { guardianUserId: parent.id }));
    const data = await list(parent);
    expect(data.children.map((c: any) => c.studentName).sort()).toEqual(['Asha', 'Cara']);
    expect(titles(data)).not.toContain('late');
    await as(parent).get(`/parents/me/children/${kids.ben.id}/assignments/${ids.late}`).expect(403);
  });
});
