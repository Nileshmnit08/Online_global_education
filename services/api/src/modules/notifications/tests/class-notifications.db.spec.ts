/**
 * Class notices, reminders, preferences and delivery monitoring (EDU-WEB-032), over HTTP with real sign-in and guards.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { addDays, localDate } from '../../classes/slots';
import { NotificationSyncService } from '../notification-sync.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('class notifications (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  let notifications: import('../notifications.service').NotificationsService;
  let monitor: import('../notification-monitor.service').NotificationMonitorService;
  let sync: import('../notification-sync.service').NotificationSyncService;
  /** The sync service's private freshness bookkeeping, so a test can say how long ago a person was last looked at. */
  const syncState = () => sync as unknown as { lastSync: Map<string, number>; running: Map<string, { promise: Promise<void> }> };
  const run = `cn${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const SECRET = 'db-test-only-job-secret-0123456789abcdef';
  const HOUR = 3_600_000;
  const MINUTE = 60_000;
  const ZONE = 'Asia/Kolkata';

  /** Stands in for a real email service, so failure and retry can be exercised. Off unless a test turns it on. */
  const email = {
    providerName: 'TEST_EMAIL', available: false, fail: false, sent: 0,
    async sendEmail() {
      if (this.fail) return { success: false, error: 'Mailbox unavailable' };
      this.sent += 1;
      return { success: true, providerMessageId: `test-${this.sent}` };
    },
  };

  interface Person { id: string; token: string; email: string }
  let asha: Person, vikram: Person, meera: Person, admin: Person;
  let courseId: string;
  let day = 3;

  const http = () => request(app.getHttpServer());
  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const auth = (who: Person) => ({ Authorization: `Bearer ${who.token}` });
  const inbox = async (who: Person) => (await http().get('/api/v1/students/me/notifications?limit=100').set(auth(who)).expect(200)).body.data;

  const person = async (name: string, role: 'STUDENT' | 'TUTOR'): Promise<Person> => {
    const address = `${run}-${name}@example.test`;
    await http().post('/api/v1/identity/register').send({ email: address, password: PASSWORD, role }).expect(201);
    const data = (await http().post('/api/v1/identity/login').send({ identifier: address, password: PASSWORD }).expect(200)).body.data;
    return { id: data.user.id ?? data.user.userId, token: data.accessToken, email: address };
  };

  const timeZoneOf = (who: Person, timezone: string | null) =>
    prisma.userProfile.upsert({ where: { userId: who.id }, create: { userId: who.id, firstName: 'Test', timezone }, update: { timezone } });

  /** A wall-clock time on a day in the tutor's zone, which has no clock changes. */
  const at = (offset: number, time: string) => new Date(`${addDays(localDate(Date.now(), ZONE), offset)}T${time}:00+05:30`);
  const nextDay = () => (day += 1);

  const schedule = async (startAt = at(nextDay(), '10:00')) => {
    const made = (await http().post('/api/v1/tutors/me/classes').set(auth(meera))
      .send({ courseId, studentId: asha.id, startAt: startAt.toISOString(), durationMinutes: 60 }).expect(201)).body.data;
    return { id: made.id as string, start: startAt.getTime() };
  };

  const notices = (classId: string, type: string, who?: Person) =>
    prisma.notification.findMany({
      where: { sourceRecordId: classId, notificationType: type, ...(who ? { recipientUserId: who.id } : {}) },
      orderBy: { createdAt: 'asc' },
    });
  const jobAt = (ms: number) => monitor.run(new Date(ms));
  const preference = (who: Person, notificationCategory: string, enabled: boolean, channel = 'IN_APP') =>
    http().put('/api/v1/students/me/notification-preferences').set(auth(who))
      .send({ preferences: [{ notificationCategory, channel, enabled, timezone: ZONE }] }).expect(200);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_ACCESS_SECRET = 'db-test-only-access-secret-0123456789abcdef';
    process.env.JWT_REFRESH_SECRET = 'db-test-only-refresh-secret-0123456789abcdef';

    const { AppModule } = await import('../../../app.module');
    const { PrismaService } = await import('../../../database/prisma.service');
    const { bootstrapAdmin } = await import('../../../cli/bootstrap-admin');
    const { NotificationsService } = await import('../notifications.service');
    const { NotificationMonitorService } = await import('../notification-monitor.service');
    const { EMAIL_NOTIFICATION_PROVIDER } = await import('../interfaces/notifications.interfaces');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      .overrideProvider(EMAIL_NOTIFICATION_PROVIDER)
      .useValue(email)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService, { strict: false });
    monitor = app.get(NotificationMonitorService, { strict: false });
    sync = app.get(NotificationSyncService, { strict: false });

    const subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Notices','GENERAL',now()) returning id::text`, run);
    courseId = await id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$2,$1,$3::uuid,'PUBLISHED',now()) returning id::text`, run, `Notices ${run}`, subjectId);

    asha = await person('asha', 'STUDENT');
    vikram = await person('vikram', 'STUDENT');
    meera = await person('meera', 'TUTOR');
    const profile = await prisma.tutorProfile.findUnique({ where: { userId: meera.id }, select: { id: true } });
    const tutorId = profile?.id ?? (await id(`insert into tutor_profiles (user_id) values ($1::uuid) returning id::text`, meera.id));
    await exec(`update tutor_profiles set verification_status='APPROVED' where id=$1::uuid`, tutorId);
    await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`, tutorId, subjectId, courseId);
    await prisma.tutorAvailabilityRule.create({
      data: {
        tutorId, ruleName: 'Every day', effectiveFrom: new Date(Date.now() - 7 * 24 * HOUR), timezone: ZONE,
        windows: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '00:00', endTime: '23:59' })) },
      },
    });
    await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','ACTIVE')`, asha.id, courseId);
    await timeZoneOf(asha, 'America/New_York');
    await timeZoneOf(meera, null);

    const superRole = await prisma.role.findFirstOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.deleteMany({ where: { roleId: superRole.id } });
    const adminEmail = `${run}-admin@example.test`;
    await bootstrapAdmin(prisma, adminEmail, PASSWORD);
    const signedIn = (await http().post('/api/v1/identity/login').send({ identifier: adminEmail, password: PASSWORD }).expect(200)).body.data;
    admin = { id: signedIn.user.id ?? signedIn.user.userId, token: signedIn.accessToken, email: adminEmail };
  }, 120000);

  afterAll(async () => {
    delete process.env.NOTIFICATION_JOB_SECRET;
    await app?.close();
  });

  it('tells the student and the tutor about a new class, each in their own time zone, once', async () => {
    const made = await schedule();
    const [mine] = await notices(made.id, 'CLASS_SCHEDULED', asha);
    const [theirs] = await notices(made.id, 'CLASS_SCHEDULED', meera);
    expect(mine.message).toContain('(America/New_York)');
    expect(theirs.message).toContain('(Asia/Kolkata)'); // none set: the default
    expect((await inbox(asha)).notifications.map((n: { id: string }) => n.id)).toContain(mine.id);

    const { publishClassEvent } = await import('../../classes/class-notices');
    const event = await prisma.liveClassEvent.findFirstOrThrow({ where: { liveClassId: made.id, eventType: 'CREATED' } });
    expect(await publishClassEvent(prisma, notifications, event.id)).toBe(0);
    expect(await notices(made.id, 'CLASS_SCHEDULED')).toHaveLength(2);
  });

  it('reminds both people at 24 hours, 1 hour and 15 minutes, once each however often it runs', async () => {
    const made = await schedule();
    await jobAt(made.start - 30 * HOUR);
    expect(await notices(made.id, 'CLASS_REMINDER')).toHaveLength(0);

    await jobAt(made.start - 23 * HOUR);
    await Promise.all([jobAt(made.start - 23 * HOUR), jobAt(made.start - 22 * HOUR)]);
    expect(await notices(made.id, 'CLASS_REMINDER')).toHaveLength(2);
    await jobAt(made.start - 59 * MINUTE);
    expect(await notices(made.id, 'CLASS_REMINDER')).toHaveLength(4);
    await jobAt(made.start - 14 * MINUTE);
    await jobAt(made.start - 1 * MINUTE);
    const mine = await notices(made.id, 'CLASS_REMINDER', asha);
    expect(mine.map((n) => n.title)).toEqual(['Class reminder', 'Class reminder', 'Class starting soon']);
    expect(mine[0].message).toContain('(America/New_York)');
    const attempts = await prisma.notificationDeliveryAttempt.findMany({ where: { notificationId: mine[0].id } });
    expect(attempts).toEqual([expect.objectContaining({ deliveryChannel: 'IN_APP', deliveryStatus: 'DELIVERED' })]);

    await jobAt(made.start + MINUTE);
    expect(await notices(made.id, 'CLASS_REMINDER')).toHaveLength(6);
  });

  it('after a delayed run sends only the nearest reminder, and none for a time already past at booking', async () => {
    const late = await schedule();
    await jobAt(late.start - 10 * MINUTE);
    expect((await notices(late.id, 'CLASS_REMINDER', asha)).map((n) => n.title)).toEqual(['Class starting soon']);

    const soon = await schedule();
    // As if it had been booked five hours before the start.
    await prisma.liveClassEvent.updateMany({ where: { liveClassId: soon.id }, data: { createdAt: new Date(soon.start - 5 * HOUR) } });
    await jobAt(soon.start - 4 * HOUR);
    expect(await notices(soon.id, 'CLASS_REMINDER')).toHaveLength(0);
    await jobAt(soon.start - 30 * MINUTE);
    expect(await notices(soon.id, 'CLASS_REMINDER', asha)).toHaveLength(1);
  });

  it('withdraws old reminders when a class moves, and reminds at the new time', async () => {
    const made = await schedule();
    await jobAt(made.start - 23 * HOUR);
    const moved = at(day, '15:00').getTime();
    await http().post(`/api/v1/tutors/me/classes/${made.id}/reschedule`).set(auth(meera)).send({ startAt: new Date(moved).toISOString(), durationMinutes: 60 }).expect((res) => {
      if (res.status >= 300) throw new Error(`reschedule failed: ${res.status} ${JSON.stringify(res.body)}`);
    });
    const old = await notices(made.id, 'CLASS_REMINDER', asha);
    expect(old).toHaveLength(1);
    expect(old[0].archivedAt).not.toBeNull();
    expect(await notices(made.id, 'CLASS_RESCHEDULED')).toHaveLength(2);

    await jobAt(made.start - 30 * MINUTE); // one hour before the OLD time means nothing now
    const fresh = (await notices(made.id, 'CLASS_REMINDER', meera)).filter((n) => !n.archivedAt);
    expect(fresh).toHaveLength(1); // the 24-hour one, for the new time
    expect(fresh[0].message).toContain('15:00 (Asia/Kolkata)');
    await jobAt(moved - 14 * MINUTE);
    expect((await notices(made.id, 'CLASS_REMINDER', asha)).filter((n) => !n.archivedAt).at(-1)?.title).toBe('Class starting soon');
  });

  it('tells both people of a cancellation and reminds nobody afterwards', async () => {
    const made = await schedule();
    await jobAt(made.start - 23 * HOUR);
    await http().post(`/api/v1/tutors/me/classes/${made.id}/cancel`).set(auth(meera)).send({ reason: 'Unwell' }).expect(201);
    expect(await notices(made.id, 'CLASS_CANCELLED')).toHaveLength(2);
    expect((await notices(made.id, 'CLASS_REMINDER')).every((n) => n.archivedAt)).toBe(true);
    await jobAt(made.start - 59 * MINUTE);
    await jobAt(made.start - 14 * MINUTE);
    expect(await notices(made.id, 'CLASS_REMINDER')).toHaveLength(2);
  });

  it('tells both people when the tutor marks a class completed', async () => {
    const made = await schedule();
    await prisma.liveClass.update({ where: { id: made.id }, data: { startAt: new Date(Date.now() - 2 * HOUR), endAt: new Date(Date.now() - HOUR) } });
    await http().post(`/api/v1/tutors/me/classes/${made.id}/complete`).set(auth(meera)).expect(201);
    expect(await notices(made.id, 'CLASS_COMPLETED', asha)).toHaveLength(1);
    expect(await notices(made.id, 'CLASS_COMPLETED', meera)).toHaveLength(1);
  });

  it('never creates a “class started” notice', async () => {
    const made = await schedule();
    await prisma.liveClass.update({ where: { id: made.id }, data: { startAt: new Date(Date.now() - MINUTE), endAt: new Date(Date.now() + HOUR) } });
    await monitor.run();
    await inbox(asha);
    expect(await prisma.notification.count({ where: { notificationType: { contains: 'STARTED' } } })).toBe(0);
  });

  it('reminds nobody of a class that can no longer be joined', async () => {
    const made = await schedule();
    await exec(`update student_course_enrolments set status='DROPPED' where student_id=$1::uuid`, asha.id);
    try {
      await jobAt(made.start - 14 * MINUTE);
      expect(await notices(made.id, 'CLASS_REMINDER')).toHaveLength(0);
    } finally {
      await exec(`update student_course_enrolments set status='ACTIVE' where student_id=$1::uuid`, asha.id);
    }
  });

  it('makes a due reminder when a person opens their inbox, without waiting for the job', async () => {
    const made = await schedule();
    const start = new Date(Date.now() + 10 * MINUTE);
    await prisma.liveClass.update({ where: { id: made.id }, data: { startAt: start, endAt: new Date(start.getTime() + HOUR) } });
    await prisma.liveClassEvent.updateMany({ where: { liveClassId: made.id }, data: { createdAt: new Date(Date.now() - HOUR) } });
    // The first look by this server for a person is waited for, so the reminder is there in the very response.
    syncState().lastSync.delete(asha.id);
    await inbox(asha);
    expect(await notices(made.id, 'CLASS_REMINDER', asha)).toHaveLength(1);
    expect(await notices(made.id, 'CLASS_REMINDER', meera)).toHaveLength(0); // theirs comes from the job or their own inbox
  });

  it('refreshes a stale look behind the response, so a reminder that became due appears on the next open', async () => {
    const made = await schedule();
    const start = new Date(Date.now() + 10 * MINUTE);
    await prisma.liveClass.update({ where: { id: made.id }, data: { startAt: start, endAt: new Date(start.getTime() + HOUR) } });
    await prisma.liveClassEvent.updateMany({ where: { liveClassId: made.id }, data: { createdAt: new Date(Date.now() - HOUR) } });
    await inbox(asha); // looked at a moment ago: nothing new is made yet
    syncState().lastSync.set(asha.id, Date.now() - 60_000); // the freshness window has passed
    await inbox(asha); // answers at once and starts the refresh behind the response
    await syncState().running.get(asha.id)?.promise;
    await inbox(asha);
    expect(await notices(made.id, 'CLASS_REMINDER', asha)).toHaveLength(1);
  });

  it('respects the reminder switch separately from schedule changes', async () => {
    await preference(asha, 'CLASS_REMINDER', false);
    const quiet = await schedule();
    await jobAt(quiet.start - 14 * MINUTE);
    expect((await notices(quiet.id, 'CLASS_REMINDER', asha))[0].archivedAt).not.toBeNull();
    expect((await notices(quiet.id, 'CLASS_REMINDER', meera))[0].archivedAt).toBeNull();
    expect((await notices(quiet.id, 'CLASS_SCHEDULED', asha))[0].archivedAt).toBeNull();
    await preference(asha, 'CLASS_REMINDER', true);

    // With no reminder setting of their own, a person who switched classes off stays unreminded.
    await preference(vikram, 'LIVE_CLASS', false);
    const sent = await notifications.dispatchNotification({
      recipientUserId: vikram.id, notificationType: 'CLASS_REMINDER', category: 'LIVE_CLASS', preferenceCategory: 'CLASS_REMINDER', title: 't', message: 'm', sourceModule: 'TEST',
    });
    expect(sent.notification.archivedAt).not.toBeNull();
    await expect(preference(asha, 'SECURITY', false)).rejects.toThrow();
  });

  it('keeps each person’s notifications private', async () => {
    const made = await schedule();
    const [mine] = await notices(made.id, 'CLASS_SCHEDULED', asha);
    for (const who of [vikram, meera]) {
      await http().get(`/api/v1/students/me/notifications/${mine.id}`).set(auth(who)).expect(404);
      await http().post(`/api/v1/students/me/notifications/${mine.id}/read`).set(auth(who)).expect(404);
      await http().post(`/api/v1/students/me/notifications/${mine.id}/archive`).set(auth(who)).expect(404);
    }
    await http().post('/api/v1/students/me/notifications/read-all').set(auth(vikram)).expect(201);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: mine.id } })).readAt).toBeNull();
    await http().get('/api/v1/students/me/notifications').expect(401);
    expect((await inbox(vikram)).notifications.some((n: { sourceRecordId: string }) => n.sourceRecordId === made.id)).toBe(false);
  });

  it('keeps the class change when a notice fails, shows it as unsent and sends it on the next run', async () => {
    const made = await schedule();
    const broken = jest.spyOn(notifications, 'dispatchNotification').mockRejectedValue(new Error('storage is down'));
    await http().post(`/api/v1/tutors/me/classes/${made.id}/cancel`).set(auth(meera)).send({ reason: 'Unwell' }).expect(201);
    broken.mockRestore();
    expect((await prisma.liveClass.findUniqueOrThrow({ where: { id: made.id } })).status).toBe('CANCELLED');
    expect(await notices(made.id, 'CLASS_CANCELLED')).toHaveLength(0);

    const later = Date.now() + 2 * MINUTE;
    const before = await monitor.failures(new Date(later));
    expect(before.unsent).toContainEqual(expect.objectContaining({ eventType: 'CANCELLED', missing: 2 }));
    await jobAt(later);
    await jobAt(later);
    expect(await notices(made.id, 'CLASS_CANCELLED')).toHaveLength(2);
    expect((await monitor.failures(new Date(later))).unsent).toEqual([]);
  });

  it('records nothing as sent while no email service is configured', async () => {
    const sent = await notifications.dispatchNotification({
      recipientUserId: asha.id, notificationType: 'PLATFORM_NOTICE', category: 'PLATFORM', title: 't', message: 'm', sourceModule: 'TEST', sendEmail: true,
    });
    expect(await prisma.notificationDeliveryAttempt.findMany({ where: { notificationId: sent.notification.id, deliveryChannel: 'EMAIL' } })).toEqual([]);
    expect(await monitor.retryEmail()).toBe(0);
  });

  it('records a failed email, retries it, and gives up after three tries', async () => {
    email.available = true;
    try {
      const send = async (title: string) => (await notifications.dispatchNotification({
        recipientUserId: asha.id, notificationType: 'PLATFORM_NOTICE', category: 'PLATFORM', title, message: 'm', sourceModule: 'TEST', sendEmail: true,
      })).notification.id;
      const statuses = async (notificationId: string) =>
        (await prisma.notificationDeliveryAttempt.findMany({ where: { notificationId, deliveryChannel: 'EMAIL' }, orderBy: { attemptNumber: 'asc' } })).map((a) => a.deliveryStatus);

      email.fail = true;
      const recovers = await send('recovers');
      expect(await statuses(recovers)).toEqual(['FAILED']);
      expect((await monitor.failures()).attempts).toContainEqual(expect.objectContaining({ channel: 'EMAIL', attempt: 1, retry: 'WILL_RETRY', reason: 'Mailbox unavailable' }));
      email.fail = false;
      expect(await monitor.retryEmail()).toBe(1);
      expect(await statuses(recovers)).toEqual(['FAILED', 'SENT']);
      expect(await monitor.retryEmail()).toBe(0);

      email.fail = true;
      const hopeless = await send('hopeless');
      await monitor.retryEmail();
      await monitor.retryEmail();
      await monitor.retryEmail();
      expect(await statuses(hopeless)).toEqual(['FAILED', 'FAILED', 'DEAD_LETTER']);
    } finally {
      email.available = false;
      email.fail = false;
    }
  });

  it('runs the job only for a caller holding the secret, and returns counts only', async () => {
    const path = '/api/v1/internal/notification-job';
    await http().post(path).set('Authorization', `Bearer ${SECRET}`).expect(401); // none configured
    process.env.NOTIFICATION_JOB_SECRET = 'short';
    await http().post(path).set('Authorization', 'Bearer short').expect(401);
    process.env.NOTIFICATION_JOB_SECRET = SECRET;
    await http().post(path).expect(401);
    await http().post(path).set('Authorization', 'Bearer wrong-secret-wrong-secret-wrong-secret').expect(401);
    await http().post(path).set(auth(admin)).expect(401); // a person's sign-in is not the job secret
    for (const method of ['post', 'get'] as const) {
      const done = await http()[method](path).set('Authorization', `Bearer ${SECRET}`).expect((res) => { if (res.status >= 300) throw new Error(String(res.status)); });
      expect(Object.keys(done.body.data).sort()).toEqual(['recovered', 'reminders', 'retried']);
      expect(Object.values(done.body.data).every((v) => typeof v === 'number')).toBe(true);
    }
  });

  it('shows delivery monitoring to administrators only, without message text or addresses', async () => {
    for (const route of ['stats', 'failures', 'events']) {
      const path = `/api/v1/admin/notifications/${route}`;
      await http().get(path).expect(401);
      await http().get(path).set(auth(asha)).expect(403);
      await http().get(path).set(auth(meera)).expect(403);
      const body = JSON.stringify((await http().get(path).set(auth(admin)).expect(200)).body);
      expect(body).not.toContain(asha.email);
      expect(body).not.toContain('is on ');
    }
    await http().post('/api/v1/admin/notifications/retry').set(auth(asha)).expect(403);
    await http().post('/api/v1/admin/notifications/retry').set(auth(admin)).expect(201);
    const stats = (await http().get('/api/v1/admin/notifications/stats').set(auth(admin)).expect(200)).body.data;
    expect(stats).toMatchObject({ emailAvailable: false, days: 30 });
    expect(stats.delivery).toContainEqual(expect.objectContaining({ channel: 'IN_APP', status: 'DELIVERED' }));
    const events = (await http().get('/api/v1/admin/notifications/events').set(auth(admin)).expect(200)).body.data.events;
    expect(events.length).toBeGreaterThan(0);
  });
});
