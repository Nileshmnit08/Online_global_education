/**
 * Course creation, curriculum, tutor assignment, review and publication against the real schema (EDU-WEB-028).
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

(url ? describe : describe.skip)('course management (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  const run = `cm${Date.now().toString(36)}`;
  const email = (name: string) => `${run}-${name}@example.test`;
  const PASSWORD = 'Local-Only!Passw0rd';

  type Who = 'admin' | 'student' | 'late' | 'tutorA' | 'tutorB' | 'unapproved';
  const token = {} as Record<Who, string>;
  const userId = {} as Record<Who, string>;
  const profileId = {} as Record<'tutorA' | 'tutorB' | 'unapproved', string>;
  let subjectId: string;
  let levelId: string;
  let courseId: string;
  let versionId: string;
  const modules: string[] = [];
  const lessons: string[] = [];

  const http = () => request(app.getHttpServer());
  const call = (who: Who | null, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => {
    const req = http()[method](`/api/v1${path}`);
    if (who) req.set('Authorization', `Bearer ${token[who]}`);
    return body ? req.send(body) : req;
  };
  const data = async (who: Who, method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object) => {
    const res = await call(who, method, path, body);
    if (res.status >= 300) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  const textBlock = (text: string) => [{ blockType: 'TEXT', contentPayload: { text }, sequenceNumber: 1 }];
  const titles = async () =>
    (await data('admin', 'get', `/admin/courses/${courseId}`)).modules.map((m: { title: string; lessons: { title: string }[] }) => [
      m.title,
      m.lessons.map((l) => l.title),
    ]);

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
    userId.admin = (await bootstrapAdmin(prisma, email('admin'), PASSWORD)).userId;

    const signIn = async (who: Who) =>
      (await http().post('/api/v1/identity/login').send({ identifier: email(who), password: PASSWORD }).expect(200)).body.data;
    token.admin = (await signIn('admin')).accessToken;

    for (const who of ['student', 'late', 'tutorA', 'tutorB', 'unapproved'] as const) {
      const role = who === 'student' || who === 'late' ? 'STUDENT' : 'TUTOR';
      await http().post('/api/v1/identity/register').send({ email: email(who), password: PASSWORD, role }).expect(201);
      userId[who] = (await prisma.user.findFirstOrThrow({ where: { normalizedEmail: email(who).toLowerCase() } })).id;
      token[who] = (await signIn(who)).accessToken;
    }
    for (const who of ['tutorA', 'tutorB', 'unapproved'] as const) {
      const values = { verificationStatus: who === 'unapproved' ? 'SUBMITTED' : 'APPROVED', professionalDisplayName: `${run} ${who}` };
      profileId[who] = (await prisma.tutorProfile.upsert({ where: { userId: userId[who] }, update: values, create: { userId: userId[who], ...values } })).id;
    }

    const options = await data('admin', 'get', '/admin/courses/options');
    subjectId = (await data('admin', 'post', '/admin/courses/subjects', { name: `${run} subject` })).id;
    levelId = (await data('admin', 'post', '/admin/courses/levels', { name: `${run} level`, pathwayId: options.pathways[0].id })).id;
  }, 90000);

  afterAll(async () => {
    await app?.close();
  });

  it('keeps course administration away from visitors, students and tutors', async () => {
    const body = { title: `${run} intruder`, subjectId, educationLevelId: levelId };
    for (const [method, path] of [['get', '/admin/courses'], ['get', '/admin/courses/tutors'], ['post', '/admin/courses']] as const) {
      await call(null, method, path, method === 'post' ? body : undefined).expect(401);
      await call('student', method, path, method === 'post' ? body : undefined).expect(403);
      await call('tutorA', method, path, method === 'post' ? body : undefined).expect(403);
    }
    expect(await prisma.course.count({ where: { title: body.title } })).toBe(0);
  });

  it('offers and accepts only approved tutors with active accounts', async () => {
    const listed = (await data('admin', 'get', '/admin/courses/tutors')).map((t: { id: string }) => t.id);
    expect(listed).toEqual(expect.arrayContaining([profileId.tutorA, profileId.tutorB]));
    expect(listed).not.toContain(profileId.unapproved);

    const body = { title: `${run} course`, description: 'A course that teaches one clear thing.', subjectId, educationLevelId: levelId };
    await call('admin', 'post', '/admin/courses', { ...body, tutorId: profileId.unapproved }).expect(400);
    await prisma.user.update({ where: { id: userId.tutorB }, data: { accountStatus: 'SUSPENDED' } });
    await call('admin', 'post', '/admin/courses', { ...body, tutorId: profileId.tutorB }).expect(400);
    await prisma.user.update({ where: { id: userId.tutorB }, data: { accountStatus: 'ACTIVE' } });
    expect(await prisma.course.count({ where: { title: body.title } })).toBe(0);

    const course = await data('admin', 'post', '/admin/courses', { ...body, tutorId: profileId.tutorA });
    courseId = course.id;
    expect([course.status, course.tutors.map((t: { id: string }) => t.id)]).toEqual(['DRAFT', [profileId.tutorA]]);
    const offered = (await data('admin', 'get', '/admin/courses/tutors')).find((t: { id: string }) => t.id === profileId.tutorA);
    expect(offered.courses.map((c: { id: string }) => c.id)).toContain(courseId);
  });

  it('lets the assigned tutor build the curriculum and nobody else', async () => {
    for (const title of ['Module one', 'Module two']) modules.push((await data('tutorA', 'post', `/courses/${courseId}/modules`, { title })).id);
    for (const title of ['Alpha', 'Beta', 'Gamma']) {
      lessons.push((await data('tutorA', 'post', `/modules/${modules[0]}/lessons`, { title, lessonType: 'TEXT', contentBlocks: textBlock(title) })).id);
    }
    await data('tutorA', 'post', `/modules/${modules[1]}/lessons`, { title: 'Delta', lessonType: 'TEXT', contentBlocks: textBlock('Delta') });

    const attempts: ['post' | 'patch' | 'delete', string, object][] = [
      ['post', `/courses/${courseId}/modules`, { title: 'Intrusion' }],
      ['patch', `/modules/${modules[0]}`, { title: 'Intrusion' }],
      ['patch', `/modules/${modules[0]}/reorder`, { sequenceNumber: 2 }],
      ['delete', `/modules/${modules[0]}`, {}],
      ['patch', `/lessons/${lessons[0]}`, { title: 'Intrusion' }],
      ['patch', `/lessons/${lessons[0]}/reorder`, { sequenceNumber: 3 }],
      ['delete', `/lessons/${lessons[0]}`, {}],
    ];
    for (const [method, path, body] of attempts) {
      await call('tutorB', method, path, body).expect(403);
      await call('student', method, path, body).expect(403);
    }
  });

  it('reorders lessons and modules, and keeps descriptions, resources and completion rules', async () => {
    await data('admin', 'patch', `/lessons/${lessons[2]}/reorder`, { sequenceNumber: 1 });
    await data('admin', 'patch', `/modules/${modules[1]}/reorder`, { sequenceNumber: 1 });
    expect(await titles()).toEqual([['Module two', ['Delta']], ['Module one', ['Gamma', 'Alpha', 'Beta']]]);
    await data('admin', 'patch', `/modules/${modules[1]}/reorder`, { sequenceNumber: 2 });

    await data('admin', 'patch', `/modules/${modules[0]}`, { description: 'What module one covers.' });
    await data('admin', 'patch', `/lessons/${lessons[0]}`, { description: 'About Alpha.', durationMinutes: 12, isMandatory: false });
    const resource = await data('admin', 'post', '/resources/external', {
      resourceType: 'REFERENCE_LINK', title: 'Further reading', externalUrl: 'https://example.com/reading',
    });
    await data('admin', 'post', `/lessons/${lessons[0]}/resources`, { resourceId: resource.id });

    const detail = await data('admin', 'get', `/admin/courses/${courseId}`);
    const alpha = detail.modules[0].lessons.find((l: { id: string }) => l.id === lessons[0]);
    expect(detail.modules[0].description).toBe('What module one covers.');
    expect([alpha.description, alpha.durationMinutes, alpha.isMandatory, alpha.resources.map((r: { url: string }) => r.url)]).toEqual([
      'About Alpha.', 12, false, ['https://example.com/reading'],
    ]);
    versionId = detail.version.id;
  });

  it('runs review and publication, which only administrators can decide', async () => {
    await call('tutorB', 'post', `/content/${versionId}/submit-review`, { contentType: 'VERSION' }).expect(403);
    await data('tutorA', 'post', `/content/${versionId}/submit-review`, { contentType: 'VERSION' });
    await call('tutorA', 'post', `/content/${versionId}/submit-review`, { contentType: 'VERSION' }).expect(409);

    const queue = await data('admin', 'get', `/admin/courses?status=IN_REVIEW&search=${run}`);
    expect([queue.total, queue.items[0].underReview]).toEqual([1, true]);
    expect((await data('admin', 'get', '/admin/courses/summary')).courses.underReview).toBeGreaterThanOrEqual(1);

    for (const who of ['tutorA', 'student'] as const) {
      await call(who, 'post', `/content/${versionId}/approve`, {}).expect(403);
      await call(who, 'post', `/admin/courses/${courseId}/publish`).expect(403);
      await call(who, 'post', `/courses/${courseId}/versions/${versionId}/publish`, {}).expect(403);
    }
    await call(null, 'get', `/courses/${courseId}`).expect(403);
    await data('admin', 'post', `/content/${versionId}/reject`, { reviewNotes: 'Add more detail.' });
    await data('tutorA', 'post', `/content/${versionId}/submit-review`, { contentType: 'VERSION' });
    // EDU-COURSE-003: publishing no longer answers a pending review; the reviewer approves first.
    await call('admin', 'post', `/admin/courses/${courseId}/publish`).expect(409);
    await data('admin', 'post', `/content/${versionId}/approve`, { reviewNotes: 'Approved.' });
    await data('admin', 'post', `/admin/courses/${courseId}/publish`);
    expect(await prisma.contentPublicationReview.count({ where: { contentId: versionId, decision: 'IN_REVIEW' } })).toBe(0);
  });

  it('filters the list by level and tutor', async () => {
    for (const query of [`educationLevelId=${levelId}`, `tutorId=${profileId.tutorA}`]) {
      const list = await data('admin', 'get', `/admin/courses?${query}&search=${run}`);
      expect(list.items.map((c: { id: string }) => c.id)).toEqual([courseId]);
    }
    expect((await data('admin', 'get', `/admin/courses?tutorId=${profileId.tutorB}`)).total).toBe(0);
    expect((await data('admin', 'get', '/admin/courses/options')).tutors.map((t: { id: string }) => t.id)).toContain(profileId.tutorA);
  });

  it('keeps enrolment, progress and history through new versions, reassignment and archiving', async () => {
    await data('student', 'post', '/enrolments/courses', { courseId });
    await data('student', 'post', `/learning/lessons/${lessons[1]}/start`, { eventId: `start-${run}` });
    await data('student', 'post', `/learning/lessons/${lessons[1]}/complete`, { eventId: `done-${run}`, occurredAt: new Date().toISOString(), confirmedCompletion: true });
    const done = async () => (await data('student', 'get', `/learning/progress/lessons/${lessons[1]}`)).status;
    const before = await done();

    const draft = await data('admin', 'post', `/courses/${courseId}/versions`, { cloneFromVersionId: versionId });
    const copy = await data('admin', 'get', `/admin/courses/${courseId}`);
    expect(copy.version.id).toBe(draft.id);
    const alpha = copy.modules[0].lessons.find((l: { title: string }) => l.title === 'Alpha');
    expect([alpha.description, alpha.isMandatory, alpha.resources.length]).toEqual(['About Alpha.', false, 1]);
    expect(copy.modules[0].lessons.map((l: { title: string }) => l.title)).toEqual(['Gamma', 'Alpha', 'Beta']);
    await data('admin', 'patch', `/lessons/${alpha.id}`, { title: 'Alpha revised' });
    await call('student', 'get', `/learning/lessons/${lessons[0]}`).expect(200);
    expect(await done()).toBe(before);

    await data('admin', 'post', `/admin/courses/${courseId}/unpublish`);
    await data('admin', 'put', `/admin/courses/${courseId}`, { tutorId: profileId.tutorB });
    await call('tutorA', 'post', `/courses/${courseId}/modules`, { title: 'Former tutor' }).expect(403);
    await data('tutorB', 'post', `/courses/${courseId}/modules`, { title: 'New tutor' });
    const change = await prisma.contentAuditLog.findFirstOrThrow({
      where: { entityId: courseId, actionType: 'COURSE_TUTOR_CHANGED' }, orderBy: { createdAt: 'desc' },
    });
    expect(change.details).toEqual({ previousTutorIds: [profileId.tutorA], tutorIds: [profileId.tutorB] });

    await data('admin', 'post', `/admin/courses/${courseId}/archive`);
    const refused = await call('late', 'post', '/enrolments/courses', { courseId });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    await call('late', 'get', `/courses/${courseId}`).expect(403);
    await call('student', 'get', `/courses/${courseId}`).expect(200);
    expect(await done()).toBe(before);

    const actions = (await prisma.contentAuditLog.findMany({ where: { actorUserId: userId.admin } })).map((a) => a.actionType);
    expect(actions).toEqual(expect.arrayContaining(['COURSE_CREATED', 'COURSE_PUBLISHED', 'COURSE_ARCHIVED', 'REORDER_LESSON', 'REORDER_MODULE', 'REJECT_CONTENT']));
  });
});
