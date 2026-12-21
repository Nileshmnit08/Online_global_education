/**
 * Who is given a class meeting link, over HTTP with real sign-in and the real global guards (EDU-SEC-031).
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('class join authorization (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `ja${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const LINK = 'https://meet.example.test/secret-room';
  const MINUTE = 60_000;

  interface Person { id: string; token: string }
  let asha: Person, vikram: Person, meera: Person, ravi: Person, admin: Person;
  let courseId: string;
  let subjectId: string;
  let meeraProfile: string;
  let classId: string;

  const http = () => request(app.getHttpServer());
  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const get = (who: Person, path: string) => http().get(`/api/v1/${path}`).set('Authorization', `Bearer ${who.token}`);
  const putLink = (who: Person, meetingUrl: string, target = classId) =>
    http().put(`/api/v1/tutors/me/classes/${target}/meeting-link`).set('Authorization', `Bearer ${who.token}`).send({ meetingUrl });
  const student = () => `students/me/classes`;
  const tutor = () => `tutors/me/classes`;

  /** Every way a signed-in participant can read a class. */
  const views = async (who: Person, base: string) => {
    const detail = (await get(who, `${base}/${classId}`).expect(200)).body.data;
    const list = (await get(who, `${base}?limit=100`).expect(200)).body.data.items.find((c: { id: string }) => c.id === classId);
    const summary = (await get(who, `${base}/summary`).expect(200)).body.data;
    return { detail, list, next: summary.next };
  };

  const person = async (name: string, role: 'STUDENT' | 'TUTOR'): Promise<Person> => {
    const email = `${run}-${name}@example.test`;
    await http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }).expect(201);
    const data = (await http().post('/api/v1/identity/login').send({ identifier: email, password: PASSWORD }).expect(200)).body.data;
    return { id: data.user.id ?? data.user.userId, token: data.accessToken };
  };

  const tutorProfile = async (p: Person) => {
    const existing = await prisma.tutorProfile.findUnique({ where: { userId: p.id }, select: { id: true } });
    const profileId = existing?.id ?? (await id(`insert into tutor_profiles (user_id) values ($1::uuid) returning id::text`, p.id));
    await exec(`update tutor_profiles set verification_status='APPROVED' where id=$1::uuid`, profileId);
    return profileId;
  };

  const assign = (profileId: string) =>
    exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`, profileId, subjectId, courseId);

  /** Places the class relative to now, so each test says where in its life the class is. */
  const place = (startsInMinutes: number, status = 'SCHEDULED') =>
    prisma.liveClass.update({
      where: { id: classId },
      data: { status, startAt: new Date(Date.now() + startsInMinutes * MINUTE), endAt: new Date(Date.now() + (startsInMinutes + 60) * MINUTE) },
    });

  beforeAll(async () => {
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

    subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Access','GENERAL',now()) returning id::text`, run);
    courseId = await id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$2,$1,$3::uuid,'PUBLISHED',now()) returning id::text`, run, `Access ${run}`, subjectId);

    asha = await person('asha', 'STUDENT');
    vikram = await person('vikram', 'STUDENT');
    meera = await person('meera', 'TUTOR');
    ravi = await person('ravi', 'TUTOR');
    meeraProfile = await tutorProfile(meera);
    await assign(meeraProfile);
    await assign(await tutorProfile(ravi));

    const superRole = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.deleteMany({ where: { roleId: superRole.id } });
    const adminEmail = `${run}-admin@example.test`;
    await bootstrapAdmin(prisma, adminEmail, PASSWORD);
    const signedIn = (await http().post('/api/v1/identity/login').send({ identifier: adminEmail, password: PASSWORD }).expect(200)).body.data;
    admin = { id: signedIn.user.id ?? signedIn.user.userId, token: signedIn.accessToken };

    await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','ACTIVE')`, asha.id, courseId);
    classId = (await prisma.liveClass.create({
      data: {
        courseId, tutorId: meeraProfile, title: 'Access class', startAt: new Date(Date.now() + 5 * MINUTE), endAt: new Date(Date.now() + 65 * MINUTE),
        timezone: 'UTC', providerCode: 'EXTERNAL_LINK', meetingUrl: LINK, createdBy: meera.id,
        participants: { create: [{ userId: meera.id, participantRole: 'TUTOR' }, { userId: asha.id, participantRole: 'STUDENT' }] },
      },
    })).id;
  }, 120000);

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await place(5);
  });

  const expectAllowed = async () => {
    for (const view of Object.values(await views(asha, student()))) {
      expect(view).toMatchObject({ canJoin: true, joinBlocked: false, meetingUrl: LINK });
    }
    for (const view of Object.values(await views(meera, tutor()))) {
      expect(view).toMatchObject({ canJoin: true, canEditLink: true, joinBlocked: false, meetingUrl: LINK });
    }
  };

  const expectWithheld = async (who: Person, base: string) => {
    const seen = await views(who, base);
    for (const view of Object.values(seen)) {
      expect(view).toMatchObject({ canJoin: false, canEditLink: false, joinBlocked: true, hasMeetingLink: false, meetingUrl: null });
    }
    expect(JSON.stringify(seen)).not.toContain('secret-room');
  };

  it('gives the link to the enrolled student and the assigned tutor while the class can be joined', async () => {
    await expectAllowed();
  });

  const enrolment = (status: string) => () => exec(`update student_course_enrolments set status=$2 where student_id=$1::uuid`, asha.id, status);
  const verification = (status: string) => () => exec(`update tutor_profiles set verification_status=$2 where id=$1::uuid`, meeraProfile, status);
  const account = (who: () => Person, status: string) => () => exec(`update users set account_status=$2 where id=$1::uuid`, who().id, status);

  const lapses: { name: string; end: () => unknown; restore: () => unknown; signedOut?: 'student' | 'tutor' }[] = [
    { name: 'the enrolment is dropped', end: enrolment('DROPPED'), restore: enrolment('ACTIVE') },
    { name: 'the enrolment is completed', end: enrolment('COMPLETED'), restore: enrolment('ACTIVE') },
    { name: 'the tutor’s approval is suspended', end: verification('SUSPENDED'), restore: verification('APPROVED') },
    { name: 'the tutor is taken off the course', end: () => exec(`delete from tutor_subject_expertise where tutor_id=$1::uuid`, meeraProfile), restore: () => assign(meeraProfile) },
    { name: 'the tutor’s account is suspended', end: account(() => meera, 'SUSPENDED'), restore: account(() => meera, 'ACTIVE'), signedOut: 'tutor' },
    { name: 'the student’s account is suspended', end: account(() => asha, 'SUSPENDED'), restore: account(() => asha, 'ACTIVE'), signedOut: 'student' },
  ];

  it.each(lapses)('withholds the link and refuses changes to it when $name', async ({ end, restore, signedOut }) => {
    await end();
    try {
      if (signedOut === 'student') await get(asha, `${student()}/${classId}`).expect(401);
      else await expectWithheld(asha, student());

      if (signedOut === 'tutor') {
        await get(meera, `${tutor()}/${classId}`).expect(401);
        await putLink(meera, 'https://meet.example.test/elsewhere').expect(401);
      } else {
        await expectWithheld(meera, tutor());
        const refused = await putLink(meera, 'https://meet.example.test/elsewhere').expect(403);
        expect(refused.body.error.message).toBe('Joining is no longer available for this class');
        await putLink(meera, '').expect(403);
      }
      expect((await prisma.liveClass.findUniqueOrThrow({ where: { id: classId } })).meetingUrl).toBe(LINK);
    } finally {
      await restore();
    }
    await expectAllowed();
  });

  it('gives no link to the student before joining opens, and to nobody after the class is over, completed or cancelled', async () => {
    await place(60);
    const early = (await get(asha, `${student()}/${classId}`).expect(200)).body.data;
    expect(early).toMatchObject({ canJoin: false, joinBlocked: false, hasMeetingLink: true, meetingUrl: null });
    expect((await get(meera, `${tutor()}/${classId}`).expect(200)).body.data).toMatchObject({ canJoin: false, meetingUrl: LINK });

    for (const [startsIn, status] of [[-120, 'SCHEDULED'], [-10, 'COMPLETED'], [5, 'CANCELLED']] as const) {
      await place(startsIn, status);
      for (const [who, base] of [[asha, student()], [meera, tutor()]] as const) {
        const view = (await get(who, `${base}/${classId}`).expect(200)).body.data;
        expect(view).toMatchObject({ canJoin: false, canEditLink: false, joinBlocked: false, meetingUrl: null });
      }
    }
  });

  it('never gives an administrator the link', async () => {
    const view = (await get(admin, `admin/classes/${classId}`).expect(200)).body.data;
    expect(view).toMatchObject({ canJoin: false, joinBlocked: false, meetingUrl: null });
  });

  it('answers 401 without a valid sign-in', async () => {
    const path = `/api/v1/students/me/classes/${classId}`;
    const sign = app.get(JwtService, { strict: false });
    const expired = sign.sign({ sub: asha.id, sid: 'x', roles: ['STUDENT'], type: 'access' }, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: -60 });
    const forged = sign.sign({ sub: asha.id, sid: 'x', roles: ['STUDENT'], type: 'access' }, { secret: 'not-the-server-secret-0123456789abcdef' });
    await http().get(path).expect(401);
    for (const token of ['not-a-token', expired, forged]) await http().get(path).set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('answers 403 to the wrong role and 404 to someone else’s class, without the link', async () => {
    const answers = [
      await get(asha, `${tutor()}/${classId}`).expect(403),
      // Learn Mode (33242e3) opened the student routes to tutors as learners, so the wrong-role 403 became the same 404
      // any non-seat-holder gets. Still refused, and still without the link (checked below).
      await get(meera, `${student()}/${classId}`).expect(404),
      await get(asha, `admin/classes/${classId}`).expect(403),
      await putLink(asha, LINK).expect(403),
      await get(vikram, `${student()}/${classId}`).expect(404),
      await get(ravi, `${tutor()}/${classId}`).expect(404),
      await putLink(ravi, 'https://meet.example.test/elsewhere').expect(404),
    ];
    for (const answer of answers) expect(JSON.stringify(answer.body)).not.toContain('secret-room');
    expect((await get(vikram, `${student()}?limit=100`).expect(200)).body.data.items).toEqual([]);
    expect((await get(ravi, `${tutor()}?limit=100`).expect(200)).body.data.items).toEqual([]);
  });
});
