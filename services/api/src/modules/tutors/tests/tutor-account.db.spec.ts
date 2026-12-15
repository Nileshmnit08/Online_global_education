/**
 * The tutor's profile, settings, password and notifications over HTTP against the real schema (EDU-WEB-037).
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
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

(url ? describe : describe.skip)('tutor profile, settings and notifications (real database)', () => {
  let app: INestApplication;
  let prisma: import('../../../database/prisma.service').PrismaService;
  jest.setTimeout(30_000);
  const run = `ta${Date.now().toString(36)}`;
  const PASSWORD = 'Local-Only!Passw0rd';
  const NEXT_PASSWORD = 'Another-Local!Passw0rd';
  let tutor: User;
  let other: User;
  let student: User;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`),
    post: (path: string, body: object = {}) => http().post(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    put: (path: string, body: object) => http().put(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`).send(body),
    delete: (path: string) => http().delete(`/api/v1${path}`).set('Authorization', `Bearer ${u.token}`),
  });
  const ok = async (req: PromiseLike<request.Response>) => {
    const res = await req;
    if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body.error)}`);
    return res.body.data;
  };
  const login = (email: string, password: string) => http().post('/api/v1/identity/login').send({ identifier: email, password });
  const register = async (name: string, role: string): Promise<User> => {
    const email = `${run}-${name}@example.test`;
    const data = await ok(http().post('/api/v1/identity/register').send({ email, password: PASSWORD, role }));
    return { id: data.user.id, token: data.accessToken, email };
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

    tutor = await register('tutor', 'TUTOR');
    other = await register('other', 'TUTOR');
    student = await register('student', 'STUDENT');
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  const profile = (u: User) => ok(as(u).get('/tutors/me/profile'));

  describe('who may use the tutor profile', () => {
    it('refuses a student and a visitor, and creates no tutor record for the student', async () => {
      expect((await as(student).get('/tutors/me/profile')).status).toBe(403);
      expect((await as(student).put('/tutors/me/profile', { headline: 'no' })).status).toBe(403);
      expect((await http().get('/api/v1/tutors/me/profile')).status).toBe(401);
      expect(await prisma.tutorProfile.findUnique({ where: { userId: student.id } })).toBeNull();
    });
  });

  describe('profile', () => {
    it('saves to the signed-in tutor only, keeps what was not sent, and stores a cleared field as empty', async () => {
      await ok(as(tutor).put('/tutors/me/profile', { professionalDisplayName: 'Meera Rao', headline: 'Physics', city: 'Pune', experienceYears: 4, timezone: 'Asia/Kolkata' }));
      const saved = await ok(as(tutor).put('/tutors/me/profile', { headline: 'Physics and maths' }));
      expect(saved.profile).toMatchObject({ professionalDisplayName: 'Meera Rao', headline: 'Physics and maths', city: 'Pune', experienceYears: 4 });

      await ok(as(tutor).put('/tutors/me/profile', { city: '' }));
      expect((await profile(tutor)).profile.city).toBeNull();
      expect((await profile(other)).profile.headline).toBeNull();
    });

    it('rejects bad values with a message per field and changes nothing', async () => {
      const res = await as(tutor).put('/tutors/me/profile', { timezone: 'Mars/Olympus', experienceYears: 200 });
      expect(res.status).toBe(400);
      expect(res.body.error.details.join(' ')).toMatch(/timezone/);
      expect((await profile(tutor)).profile).toMatchObject({ timezone: 'Asia/Kolkata', experienceYears: 4 });
      expect((await as(tutor).put('/tutors/me/profile', { verificationStatus: 'APPROVED' })).status).toBe(400);
    });

    it('replaces teaching languages as a whole, and keeps the old ones when the new list cannot be saved', async () => {
      const list = [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }, { languageCode: 'hi', proficiencyLevel: 'NATIVE', isPrimary: false }];
      await ok(as(tutor).put('/tutors/me/languages', { languages: list }));
      const failed = await as(tutor).put('/tutors/me/languages', { languages: [{ languageCode: 'fr', proficiencyLevel: 'BASIC', isPrimary: true }, { languageCode: 'fr', proficiencyLevel: 'BASIC', isPrimary: false }] });
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect((await profile(tutor)).languages.map((l: { languageCode: string }) => l.languageCode).sort()).toEqual(['en', 'hi']);
    });

    it('adds, changes and removes a qualification, and not another tutor’s', async () => {
      await ok(as(tutor).post('/tutors/me/qualifications', { qualificationName: 'BSc', institutionName: 'Pune University', completionYear: 2015 }));
      const [q] = (await profile(tutor)).qualifications;
      expect((await as(other).put(`/tutors/me/qualifications/${q.id}`, { qualificationName: 'Taken' })).status).toBeGreaterThanOrEqual(403);
      expect((await as(other).delete(`/tutors/me/qualifications/${q.id}`)).status).toBeGreaterThanOrEqual(403);
      await ok(as(tutor).put(`/tutors/me/qualifications/${q.id}`, { qualificationName: 'MSc' }));
      expect((await profile(tutor)).qualifications[0]).toMatchObject({ qualificationName: 'MSc', institutionName: 'Pune University' });
      await ok(as(tutor).delete(`/tutors/me/qualifications/${q.id}`));
      expect((await profile(tutor)).qualifications).toEqual([]);
    });
  });

  describe('teaching experience', () => {
    it('adds, changes and removes an entry, checks the dates, and not another tutor’s', async () => {
      const body = { organisationName: 'City School', designation: 'Teacher', startDate: '2018-06-01' };
      expect((await as(tutor).post('/tutors/me/experience', { ...body, endDate: '2017-01-01' })).status).toBe(400);
      await ok(as(tutor).post('/tutors/me/experience', { ...body, endDate: '2020-05-31' }));
      const [e] = (await profile(tutor)).experiences;
      expect((await as(other).put(`/tutors/me/experience/${e.id}`, { designation: 'Taken' })).status).toBe(403);
      expect((await as(other).delete(`/tutors/me/experience/${e.id}`)).status).toBe(403);
      await ok(as(tutor).put(`/tutors/me/experience/${e.id}`, { designation: 'Head of physics', currentlyWorking: true }));
      expect((await profile(tutor)).experiences[0]).toMatchObject({ designation: 'Head of physics', currentlyWorking: true, endDate: null });
      await ok(as(tutor).delete(`/tutors/me/experience/${e.id}`));
      expect((await profile(tutor)).experiences).toEqual([]);
    });
  });

  describe('account settings', () => {
    it('keeps preferences after signing in again, and rejects a time zone that does not exist', async () => {
      await ok(as(tutor).put('/users/me/preferences', { language: 'hi', timezone: 'Asia/Kolkata', dateFormat: 'DD/MM/YYYY' }));
      expect((await as(tutor).put('/users/me/preferences', { timezone: 'Nowhere/Town' })).status).toBe(400);
      const again = await ok(login(tutor.email, PASSWORD));
      expect(await ok(as({ ...tutor, token: again.accessToken }).get('/users/me/preferences'))).toMatchObject({ language: 'hi', timezone: 'Asia/Kolkata', dateFormat: 'DD/MM/YYYY' });
    });

    it('saves the notification switches together and reads them back', async () => {
      const preferences = ['ASSIGNMENT', 'CLASS_REMINDER', 'INSTITUTION'].map((notificationCategory) => ({ notificationCategory, channel: 'IN_APP', enabled: notificationCategory !== 'INSTITUTION', timezone: 'Asia/Kolkata' }));
      await ok(as(tutor).put('/students/me/notification-preferences', { preferences }));
      const rows = (await ok(as(tutor).get('/students/me/notification-preferences'))).preferences;
      expect(rows.find((r: { notificationCategory: string }) => r.notificationCategory === 'INSTITUTION').enabled).toBe(false);
      expect((await ok(as(other).get('/students/me/notification-preferences'))).preferences.filter((r: { enabled: boolean }) => !r.enabled)).toEqual([]);
    });
  });

  describe('notifications', () => {
    let first: string;
    beforeAll(async () => {
      await prisma.notification.createMany({
        data: [1, 2, 3].map((n) => ({
          recipientUserId: other.id, idempotencyKey: `${run}-${n}`, notificationType: 'ANNOUNCEMENT', category: 'INSTITUTION',
          title: `Notice ${n}`, message: 'Test', sourceModule: 'TEST', sourceRecordId: randomUUID(), priority: 'MEDIUM',
        })),
      });
      first = (await prisma.notification.findFirstOrThrow({ where: { idempotencyKey: `${run}-1` } })).id;
    });

    const unread = async () => (await ok(as(other).get('/students/me/notifications/unread-count'))).unreadCount;

    it('counts unread, remembers one read and then all, and keeps the history', async () => {
      expect(await unread()).toBe(3);
      await ok(as(other).post(`/students/me/notifications/${first}/read`));
      expect(await unread()).toBe(2);
      await ok(as(other).post('/students/me/notifications/read-all'));
      expect(await unread()).toBe(0);
      expect((await ok(as(other).get('/students/me/notifications'))).notifications).toHaveLength(3);
    });

    it('does not show or change another tutor’s notification', async () => {
      expect((await as(tutor).post(`/students/me/notifications/${first}/unread`)).status).toBe(404);
      expect((await as(tutor).get(`/students/me/notifications/${first}`)).status).toBe(404);
      expect((await ok(as(tutor).get('/students/me/notifications'))).notifications.map((n: { id: string }) => n.id)).not.toContain(first);
    });
  });

  describe('changing the password', () => {
    const change = (u: User, currentPassword: string, newPassword: string, confirmPassword = newPassword) =>
      as(u).post('/identity/password/change', { currentPassword, newPassword, confirmPassword });

    it('needs a session, the current password and an acceptable new one', async () => {
      expect((await http().post('/api/v1/identity/password/change').send({ currentPassword: PASSWORD, newPassword: NEXT_PASSWORD, confirmPassword: NEXT_PASSWORD })).status).toBe(401);
      const wrong = await change(tutor, 'not-the-password', NEXT_PASSWORD);
      expect(wrong.status).toBe(400);
      expect(wrong.body.error.message).toBe('Your current password is not correct');
      expect((await change(tutor, PASSWORD, 'short')).status).toBe(400);
      expect((await change(tutor, PASSWORD, NEXT_PASSWORD, `${NEXT_PASSWORD}x`)).status).toBe(400);
      expect((await change(tutor, PASSWORD, PASSWORD)).status).toBe(400);
      expect((await login(tutor.email, PASSWORD)).status).toBe(200);
    });

    it('changes it, keeps this session and ends the others', async () => {
      const elsewhere = (await ok(login(tutor.email, PASSWORD))).accessToken;
      await ok(change(tutor, PASSWORD, NEXT_PASSWORD));
      expect((await login(tutor.email, PASSWORD)).status).toBe(401);
      expect((await login(tutor.email, NEXT_PASSWORD)).status).toBe(200);
      expect((await as(tutor).get('/users/me/profile')).status).toBe(200);
      expect((await as({ ...tutor, token: elsewhere }).get('/users/me/profile')).status).toBe(401);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: tutor.id } });
      expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
      const events = await ok(as(tutor).get('/identity/password/security-events'));
      expect(events.map((e: { eventType: string }) => e.eventType)).toContain('PASSWORD_CHANGED');
      expect(JSON.stringify(events)).not.toContain(NEXT_PASSWORD);
    });

    it('stops guessing after five wrong passwords, for that account only', async () => {
      for (let i = 0; i < 5; i++) expect((await change(student, `guess-${i}`, NEXT_PASSWORD)).status).toBe(400);
      expect((await change(student, PASSWORD, NEXT_PASSWORD)).status).toBe(429);
      expect((await change(other, PASSWORD, NEXT_PASSWORD)).status).toBe(200);
    });
  });
});
