/**
 * A parent's view of their children's classes, over HTTP against the real schema (EDU-WEB-036).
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

const LINK = 'https://meet.example.test/never-for-parents';
const MINUTE = 60_000;
const DAY = 86_400_000;

(url ? describe : describe.skip)('parent view of children’s classes (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `pc${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  let admin: User;
  let tutor: User;
  let parent: User;
  let secondParent: User;
  let childless: User;
  let tutorProfileId: string;
  let courseId: string;
  const kids = {} as Record<Kid, User>;
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`),
    post: (path: string, body: object = {}) => http().post(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    put: (path: string, body: object) => http().put(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    patch: (path: string, body: object) => http().patch(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
  });
  const ok = async (req: PromiseLike<request.Response>) => {
    const res = await req;
    if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };

  const register = async (name: string, role: string, displayName: string): Promise<User> => {
    const email = `${run}-${name}@example.test`;
    const data = await ok(http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }));
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    await prisma.userProfile.upsert({
      where: { userId: user.id },
      update: { displayName },
      create: { userId: user.id, firstName: displayName, lastName: 'Test', displayName },
    });
    return { id: user.id, token: data.accessToken, email };
  };

  /** The real linking steps: parent invites, student accepts and verifies. */
  const link = async (guardian: User, student: User) => {
    const invite = await ok(
      as(guardian).post('/parents/me/invitations', { direction: 'PARENT_TO_STUDENT', targetEmail: student.email, relationshipType: 'MOTHER' }),
    );
    const accepted = await ok(as(student).post('/parents/invitations/accept', { invitationToken: invite.invitationToken }));
    await ok(as(student).post(`/parents/relationships/${accepted.relationshipId}/verify`, {}));
  };

  const enrolmentAccess = (student: User, guardian: User, permissionStatus: 'GRANTED' | 'REVOKED') =>
    ok(
      as(student).put(`/parents/me/children/${student.id}/permissions`, {
        guardianUserId: guardian.id,
        permissions: [{ permissionCode: 'VIEW_ENROLMENT', permissionStatus }],
      }),
    );

  /** Written directly, so that past and in-progress classes can exist. */
  const makeClass = async (key: string, kid: Kid, startsIn: number, status: string = 'SCHEDULED') => {
    const startAt = new Date(Date.now() + startsIn);
    const row = await prisma.liveClass.create({
      data: {
        courseId, tutorId: tutorProfileId, title: `${run} ${key}`, description: 'PRIVATE-DESCRIPTION', startAt, endAt: new Date(startAt.getTime() + 60 * MINUTE),
        timezone: 'UTC', status, providerCode: 'EXTERNAL_LINK', meetingUrl: LINK, createdBy: tutor.id,
        cancellationReason: status === 'CANCELLED' ? 'PRIVATE-REASON' : null,
        participants: { create: [{ userId: tutor.id, participantRole: 'TUTOR' }, { userId: kids[kid].id, participantRole: 'STUDENT' }] },
      },
    });
    await prisma.liveClassEvent.create({ data: { liveClassId: row.id, actorUserId: tutor.id, eventType: 'CREATED', newStartAt: startAt } });
    if (status !== 'SCHEDULED') {
      await prisma.liveClassEvent.create({
        data: { liveClassId: row.id, actorUserId: tutor.id, eventType: status, reason: status === 'CANCELLED' ? 'PRIVATE-REASON' : null },
      });
    }
    ids[key] = row.id;
  };

  const BASE = '/parents/me/children/classes';
  const list = (user: User, query = '') => ok(as(user).get(`${BASE}${query}`));
  const titles = (data: { items: { title: string }[] }) => data.items.map((i) => i.title.replace(`${run} `, '')).sort();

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
    const login = await ok(http().post('/api/v1/identity/login').send({ identifier: `${run}-admin@example.test`, password: PASSWORD }) as request.Test);
    admin = { id: '', token: login.accessToken, email: `${run}-admin@example.test` };

    tutor = await register('tutor', 'TUTOR', 'Meera Rao');
    parent = await register('parent', 'PARENT', 'Pat Parent');
    secondParent = await register('second', 'PARENT', 'Sam Second');
    childless = await register('childless', 'PARENT', 'Chris Childless');
    for (const kid of ['asha', 'ben', 'cara', 'stranger'] as const) {
      kids[kid] = await register(kid, 'STUDENT', kid[0].toUpperCase() + kid.slice(1));
    }

    const existing = await prisma.tutorProfile.findUnique({ where: { userId: tutor.id }, select: { id: true } });
    tutorProfileId = existing?.id ?? (await prisma.tutorProfile.create({ data: { userId: tutor.id } })).id;

    const options = await ok(as(admin).get('/admin/courses/options'));
    const subjectId = (await ok(as(admin).post('/admin/courses/subjects', { name: `${run} subject` }))).id;
    const levelId = (await ok(as(admin).post('/admin/courses/levels', { name: `${run} level`, pathwayId: options.pathways[0].id }))).id;
    courseId = (await ok(as(admin).post('/admin/courses', { title: `${run} Physics`, description: 'Motion, speed and force for class nine', subjectId, educationLevelId: levelId }))).id;

    for (const kid of ['asha', 'ben', 'cara'] as const) await link(parent, kids[kid]);
    await link(secondParent, kids.asha);

    await makeClass('live', 'asha', -10 * MINUTE);
    await makeClass('next', 'asha', 3 * DAY);
    await makeClass('done', 'asha', -5 * DAY, 'COMPLETED');
    await makeClass('cancelled', 'asha', 4 * DAY, 'CANCELLED');
    await makeClass('unmarked', 'asha', -2 * DAY);
    await makeClass('benNext', 'ben', 2 * DAY);
    await makeClass('secret', 'stranger', DAY);
  }, 180000);

  afterAll(async () => {
    await app?.close();
  });

  it('shows every linked child’s classes, and only theirs, with the real course, tutor and status', async () => {
    const data = await list(parent);
    expect(titles(data)).toEqual(['benNext', 'cancelled', 'done', 'live', 'next', 'unmarked']);
    expect(data.total).toBe(6);
    const by = Object.fromEntries(data.items.map((i: any) => [i.title.replace(`${run} `, ''), i]));
    expect(by.benNext).toMatchObject({ studentId: kids.ben.id, studentName: 'Ben', tutorName: 'Meera Rao', courseTitle: `${run} Physics`, status: 'SCHEDULED' });
    expect(by.live).toMatchObject({ inProgress: true, awaitingReview: false });
    expect(by.unmarked).toMatchObject({ status: 'SCHEDULED', inProgress: false, awaitingReview: true });
    expect(by.done.status).toBe('COMPLETED');
  });

  it('separates the tabs so that cancelled and past classes are never upcoming', async () => {
    expect(titles(await list(parent, '?tab=upcoming'))).toEqual(['benNext', 'live', 'next']);
    expect(titles(await list(parent, '?tab=completed'))).toEqual(['done']);
    expect(titles(await list(parent, '?tab=cancelled'))).toEqual(['cancelled']);
    const today = titles(await list(parent, '?tab=today&timezone=UTC'));
    // "live" started ten minutes ago, which is yesterday in the first ten minutes of a UTC day.
    if (new Date(Date.now() - 12 * MINUTE).getUTCDate() === new Date().getUTCDate()) expect(today).toEqual(['live']);
    await as(parent).get(`${BASE}?tab=review`).expect(400);
    await as(parent).get(`${BASE}?timezone=Nowhere/Land`).expect(400);
  });

  it('filters by one or several children, course and status, and pages', async () => {
    expect(titles(await list(parent, `?studentId=${kids.ben.id}`))).toEqual(['benNext']);
    expect(titles(await list(parent, `?studentId=${kids.ben.id},${kids.cara.id}`))).toEqual(['benNext']);
    expect(titles(await list(parent, `?studentId=${kids.ben.id}&studentId=${kids.asha.id}`))).toHaveLength(6);
    expect((await list(parent, `?studentId=${kids.cara.id}`)).items).toEqual([]);
    expect((await list(parent, `?courseId=${kids.ben.id}`)).items).toEqual([]);
    expect(titles(await list(parent, '?status=CANCELLED'))).toEqual(['cancelled']);
    const second = await list(parent, '?limit=4&page=2');
    expect(second).toMatchObject({ total: 6, page: 2, limit: 4 });
    expect(second.items).toHaveLength(2);
    await as(parent).get(`${BASE}?studentId=abc`).expect(400);
    await as(parent).get(`${BASE}?tutorId=${tutor.id}`).expect(400);
  });

  it('counts per child and reports the next class and recent changes', async () => {
    const data = await ok(as(parent).get(`${BASE}/summary?timezone=UTC`));
    const by = Object.fromEntries(data.children.map((c: any) => [c.studentName, c]));
    expect(by.Asha.counts).toMatchObject({ upcoming: 2, completed: 1, cancelled: 1, total: 5 });
    expect(by.Ben.counts).toMatchObject({ upcoming: 1, total: 1 });
    expect(by.Cara).toMatchObject({ shared: true, next: null, counts: { today: 0, upcoming: 0, completed: 0, cancelled: 0, total: 0 } });
    expect(by.Asha.next.title).toBe(`${run} live`);
    expect(data.courses).toEqual([{ id: courseId, title: `${run} Physics` }]);
    expect(data.recentCompleted.map((c: any) => c.title)).toEqual([`${run} done`]);
    expect(data.recentCancelled.map((c: any) => c.title)).toEqual([`${run} cancelled`]);
  });

  it('never gives a parent a meeting link, a join flag, reasons or names from the history', async () => {
    const bodies = [
      await list(parent),
      await ok(as(parent).get(`${BASE}/summary`)),
      await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/classes/${ids.live}`)),
      await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/classes/${ids.cancelled}`)),
      await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/calendar`)),
    ];
    expect(JSON.stringify(bodies)).not.toMatch(/never-for-parents|meetingUrl|meetingLink|canJoin|joinOpens|provider|PRIVATE-REASON|PRIVATE-DESCRIPTION|cancellationReason|createdBy|actor/i);
  });

  it('gives one class with its history and says no attendance is recorded', async () => {
    const data = await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/classes/${ids.cancelled}`));
    expect(data).toMatchObject({ studentName: 'Asha', tutorName: 'Meera Rao', status: 'CANCELLED', attendance: null });
    expect(data.history.map((h: any) => h.type)).toEqual(['CREATED', 'CANCELLED']);
  });

  it('refuses anyone without an active link to that child', async () => {
    await http().get(`/api/v1${BASE}`).expect(401);
    await http().get(`/api/v1${BASE}/summary`).expect(401);
    await http().get(`/api/v1/parents/me/children/${kids.asha.id}/classes/${ids.next}`).expect(401);
    await as(kids.asha).get(BASE).expect(403);
    await as(tutor).get(BASE).expect(403);

    await as(parent).get(`${BASE}?studentId=${kids.stranger.id}`).expect(403);
    await as(parent).get(`${BASE}?studentId=${kids.asha.id},${kids.stranger.id}`).expect(403);
    await as(parent).get(`/parents/me/children/${kids.stranger.id}/classes/${ids.secret}`).expect(403);
    await as(childless).get(`/parents/me/children/${kids.asha.id}/classes/${ids.next}`).expect(403);
    // Another family's class, or a sibling's, under an allowed child ID.
    await as(parent).get(`/parents/me/children/${kids.asha.id}/classes/${ids.secret}`).expect(404);
    await as(parent).get(`/parents/me/children/${kids.asha.id}/classes/${ids.benNext}`).expect(404);

    expect(await list(childless)).toMatchObject({ items: [], total: 0 });
    expect(await ok(as(childless).get(`${BASE}/summary`))).toMatchObject({ children: [], recentCompleted: [], recentCancelled: [] });
  });

  it('gives a parent no way to act on a class or to reach the student’s own view', async () => {
    await as(parent).get('/students/me/classes').expect(403);
    await as(parent).get(`/students/me/classes/${ids.live}`).expect(403);
    await as(parent).post(`/students/me/classes/${ids.next}/cancel`, { reason: 'No' }).expect(403);
    await as(parent).post(`/students/me/classes/${ids.next}/reschedule`, { startAt: new Date().toISOString(), durationMinutes: 60 }).expect(403);
    await as(parent).post(`/tutors/me/classes/${ids.next}/complete`).expect(403);
    await as(parent).post(BASE, {}).expect(404);
    await as(parent).post(`/parents/me/children/${kids.asha.id}/classes/${ids.next}`).expect(404);
  });

  it('leaves the student’s and tutor’s own views working', async () => {
    const own = await ok(as(kids.asha).get('/students/me/classes?tab=upcoming'));
    expect(titles(own)).toEqual(['live', 'next']);
    const taught = await ok(as(tutor).get('/tutors/me/classes?tab=cancelled'));
    expect(titles(taught)).toEqual(['cancelled']);
  });

  it('feeds the child calendar from the same records', async () => {
    const data = await ok(as(parent).get(`/parents/me/children/${kids.asha.id}/calendar`));
    expect(data.scheduledClasses.integrationStatus).toBe('AVAILABLE');
    expect(data.scheduledClasses.classes.map((c: any) => c.title)).toEqual([`${run} live`, `${run} next`]);
  });

  it('shows a parent of one child that child only', async () => {
    expect(titles(await list(secondParent))).toEqual(['cancelled', 'done', 'live', 'next', 'unmarked']);
    const summary = await ok(as(secondParent).get(`${BASE}/summary`));
    expect(summary.children.map((c: any) => c.studentName)).toEqual(['Asha']);
  });

  it('closes access when enrolment access is withdrawn or the link is revoked', async () => {
    await enrolmentAccess(kids.asha, secondParent, 'REVOKED');
    expect(await list(secondParent)).toMatchObject({ items: [], total: 0 });
    const summary = await ok(as(secondParent).get(`${BASE}/summary`));
    expect(summary.children).toEqual([expect.objectContaining({ studentName: 'Asha', shared: false, counts: null, next: null })]);
    await as(secondParent).get(`${BASE}?studentId=${kids.asha.id}`).expect(403);
    await as(secondParent).get(`/parents/me/children/${kids.asha.id}/classes/${ids.next}`).expect(403);

    await ok(as(kids.ben).post(`/parents/me/children/${kids.ben.id}/revoke`, { guardianUserId: parent.id }));
    expect(titles(await list(parent))).not.toContain('benNext');
    await as(parent).get(`/parents/me/children/${kids.ben.id}/classes/${ids.benNext}`).expect(403);
    expect(await prisma.parentDashboardAccessLog.count({ where: { studentId: kids.asha.id, resourceType: 'CLASSES' } })).toBeGreaterThan(0);
  });
});
