/**
 * Booking rules depend on real transactions, locks and queries, so they are tested against a real database.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { PrismaService } from '../../../database/prisma.service';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { MockEmailNotificationAdapter, MockPushAdapter } from '../../notifications/adapters/mock-notification-providers';
import { NotificationSyncService } from '../../notifications/notification-sync.service';
import { NotificationsRepository } from '../../notifications/notifications.repository';
import { NotificationsService } from '../../notifications/notifications.service';
import { TutorAvailabilityRepository } from '../../tutors/availability/tutor-availability.repository';
import { TutorAvailabilityService } from '../../tutors/availability/tutor-availability.service';
import { TutorsRepository } from '../../tutors/tutors.repository';
import { ClassesService, Scope } from '../classes.service';
import { addDays, localDate } from '../slots';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('classes (real database)', () => {
  let prisma: PrismaService;
  let classes: ClassesService;
  let notifications: NotificationsService;
  let sync: NotificationSyncService;
  const run = `cl${Date.now().toString(36)}`;
  const DAY = 86_400_000;
  const zone = 'Asia/Kolkata';
  let courseId: string;

  interface Person { user: AuthenticatedUser; scope: Scope; tutorId?: string }
  let asha: Person, vikram: Person, meera: Person, ravi: Person, outsider: Person, admin: Person;

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);

  const person = async (name: string, first: string, role: string): Promise<Person> => {
    const userId = await id(`insert into users (email, normalized_email, password_hash, account_status) values ($1,$1,'x','ACTIVE') returning id::text`, `${run}-${name}@example.test`);
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,'Test')`, userId, first);
    await exec(`insert into roles (code, name) values ($1,$1) on conflict (code) do nothing`, role);
    await exec(`insert into user_roles (user_id, role_id) select $1::uuid, id from roles where code=$2`, userId, role);
    const audience = role === 'STUDENT' ? 'student' : role === 'TUTOR' ? 'tutor' : 'admin';
    return { user: { userId, roles: [role] } as unknown as AuthenticatedUser, scope: { audience, userId } };
  };

  const tutor = async (name: string, first: string, subjectId: string): Promise<Person> => {
    const p = await person(name, first, 'TUTOR');
    p.tutorId = await id(`insert into tutor_profiles (user_id, verification_status) values ($1::uuid,'APPROVED') returning id::text`, p.user.userId);
    p.scope.tutorId = p.tutorId;
    await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`, p.tutorId, subjectId, courseId);
    await exec(`insert into tutor_public_profile_settings (tutor_id, publication_status, updated_at) values ($1::uuid,'PUBLISHED',now())`, p.tutorId);
    await prisma.tutorAvailabilityRule.create({
      data: {
        tutorId: p.tutorId, ruleName: 'Every day', effectiveFrom: new Date(Date.now() - 7 * DAY), timezone: zone,
        windows: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '09:00', endTime: '17:00' })) },
      },
    });
    return p;
  };

  const day = (offset: number) => addDays(localDate(Date.now(), zone), offset);
  /** An instant at a wall-clock time in the tutors' zone, which has no clock changes. */
  const at = (offset: number, time: string) => new Date(`${day(offset)}T${time}:00+05:30`).toISOString();
  const book = (who: Person, t: Person, startAt: string, durationMinutes = 60) =>
    classes.create(who.scope, { courseId, tutorId: t.tutorId, startAt, durationMinutes });
  const slotsFor = async (who: Person, t: Person, offset: number) =>
    (await classes.slots(who.scope, { courseId, tutorId: t.tutorId, from: day(offset), to: day(offset), durationMinutes: 60 })).slots.map((s) => s.startAt).filter((s) => localDate(Date.parse(s), zone) === day(offset));
  const inbox = async (who: Person) => (await notifications.listInbox(who.user.userId, {})).notifications;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    const repo = new NotificationsRepository(prisma);
    notifications = new NotificationsService(repo, new MockPushAdapter(), new MockEmailNotificationAdapter(),
      { findUserById: async (uid: string) => ({ id: uid }) } as never,
      { listEnrolmentsByStudent: async () => [], listCourseEnrolmentsByStudent: async () => [] } as never,
      { listGroupsForStudent: async () => [] } as never);
    sync = new NotificationSyncService(prisma, notifications);
    const availability = new TutorAvailabilityService(new TutorAvailabilityRepository(prisma), new TutorsRepository(prisma));
    classes = new ClassesService(prisma, availability, notifications, repo);

    const subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Classes','GENERAL',now()) returning id::text`, run);
    courseId = await id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$2,$1,$3::uuid,'PUBLISHED',now()) returning id::text`, run, `Algebra ${run}`, subjectId);
    meera = await tutor('meera', 'Meera', subjectId);
    ravi = await tutor('ravi', 'Ravi', subjectId);
    asha = await person('asha', 'Asha', 'STUDENT');
    vikram = await person('vikram', 'Vikram', 'STUDENT');
    outsider = await person('outsider', 'Nobody', 'STUDENT');
    admin = await person('admin', 'Admin', 'PLATFORM_ADMIN');
    for (const s of [asha, vikram]) {
      await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','ACTIVE')`, s.user.userId, courseId);
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('offers times from the tutor’s availability, only to eligible people', async () => {
    const slots = await slotsFor(asha, meera, 2);
    expect(slots[0]).toBe(at(2, '09:00'));
    expect(slots[slots.length - 1]).toBe(at(2, '16:00'));
    expect((await classes.options(asha.scope) as { courses: { tutors: unknown[] }[] }).courses[0].tutors).toHaveLength(2);
    await expect(slotsFor(outsider, meera, 2)).rejects.toThrow('not enrolled');
    await expect(classes.create(meera.scope, { courseId, studentId: outsider.user.userId, startAt: at(2, '09:00'), durationMinutes: 60 })).rejects.toThrow('not enrolled');
    await expect(classes.create(meera.scope, { courseId, tutorId: ravi.tutorId, studentId: asha.user.userId, startAt: at(2, '09:00'), durationMinutes: 60 })).rejects.toThrow('your own');
    await expect(classes.create(asha.scope, { courseId, tutorId: meera.tutorId, studentId: vikram.user.userId, startAt: at(2, '09:00'), durationMinutes: 60 })).rejects.toThrow('yourself');
    await expect(book(asha, meera, at(2, '09:00'), 75)).rejects.toThrow('length');
  });

  it('refuses times outside availability, off the offered grid, or too soon', async () => {
    for (const startAt of [at(2, '08:00'), at(2, '16:30'), at(2, '09:10'), at(-1, '09:00')]) {
      await expect(book(asha, meera, startAt)).rejects.toThrow('no longer available');
    }
    expect(await prisma.liveClass.count({ where: { courseId } })).toBe(0);
  });

  it('saves one class with its people, history and a notice each, and blocks every overlap', async () => {
    const made = await book(asha, meera, at(3, '10:00'));
    expect(made).toEqual(expect.objectContaining({ status: 'SCHEDULED', title: `Algebra ${run} class`, timezone: zone, hasMeetingLink: false }));
    expect(made.history.map((h) => h.type)).toEqual(['CREATED']);
    for (const who of [asha, meera]) expect((await inbox(who)).filter((n) => n.sourceRecordId === made.id)).toHaveLength(1);

    await expect(book(vikram, meera, at(3, '10:00'))).rejects.toThrow('no longer available');
    await expect(book(vikram, meera, at(3, '10:30'))).rejects.toThrow('no longer available');
    await expect(book(vikram, meera, at(3, '11:00'))).rejects.toThrow('no longer available'); // inside the 10-minute buffer
    await expect(book(asha, ravi, at(3, '10:30'))).rejects.toThrow('no longer available'); // the student is busy
    const open = await slotsFor(vikram, meera, 3);
    expect(open).not.toContain(at(3, '10:00'));
    expect(open).toContain(at(3, '11:30'));
  });

  it('lets only one of two simultaneous requests win, for a tutor and for a student', async () => {
    for (let round = 4; round < 8; round++) {
      const sameTutor = await Promise.allSettled([book(asha, meera, at(round, '09:00')), book(vikram, meera, at(round, '09:00'))]);
      expect(sameTutor.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const sameStudent = await Promise.allSettled([book(asha, meera, at(round, '13:00')), book(asha, ravi, at(round, '13:30'))]);
      expect(sameStudent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    }
  });

  it('keeps every person to their own classes', async () => {
    const made = await book(asha, meera, at(9, '10:00'));
    for (const who of [vikram, ravi]) {
      await expect(classes.detail(who.scope, made.id)).rejects.toThrow('Class not found');
      await expect(classes.cancel(who.scope, made.id, { reason: 'x' })).rejects.toThrow('Class not found');
      await expect(classes.reschedule(who.scope, made.id, { startAt: at(9, '14:00'), durationMinutes: 60 })).rejects.toThrow('Class not found');
      expect(JSON.stringify(await classes.list(who.scope, { limit: 200 }))).not.toContain(made.id);
    }
    await expect(classes.setMeetingLink(ravi.scope, made.id, { meetingUrl: 'https://meet.example.test/x' })).rejects.toThrow('Class not found');
    await expect(classes.list(vikram.scope, { studentId: asha.user.userId })).rejects.toThrow('administrators');
    expect((await classes.detail(admin.scope, made.id)).id).toBe(made.id);
    expect((await classes.list(admin.scope, { q: 'Asha', limit: 200 })).items.map((c) => c.id)).toContain(made.id);
  });

  it('moves a class only to a free time, keeps the history and tells both people', async () => {
    const first = await book(asha, meera, at(10, '10:00'));
    await book(vikram, meera, at(10, '14:00'));
    await expect(classes.reschedule(asha.scope, first.id, { startAt: at(10, '14:00'), durationMinutes: 60 })).rejects.toThrow('no longer available');
    expect((await classes.detail(asha.scope, first.id)).startAt.toISOString()).toBe(at(10, '10:00'));
    await expect(classes.reschedule(admin.scope, first.id, { startAt: at(10, '12:00'), durationMinutes: 60 })).rejects.toThrow('reason');
    const offered = (await classes.rescheduleSlots(asha.scope, first.id, { from: day(10), to: day(10), durationMinutes: 60 })).slots.map((s) => s.startAt);
    expect(offered).toContain(at(10, '10:30')); // its own time does not block it from moving a little
    expect(offered).not.toContain(at(10, '10:00')); // but staying put is not offered

    const moved = await classes.reschedule(asha.scope, first.id, { startAt: at(10, '10:30'), durationMinutes: 60 });
    expect(moved.startAt.toISOString()).toBe(at(10, '10:30'));
    expect(moved.history.map((h) => h.type)).toEqual(['CREATED', 'RESCHEDULED']);
    expect(moved.history[1].previousStartAt?.toISOString()).toBe(at(10, '10:00'));
    for (const who of [asha, meera]) {
      expect((await inbox(who)).filter((n) => n.sourceRecordId === first.id && n.notificationType === 'CLASS_RESCHEDULED')).toHaveLength(1);
    }
  });

  it('cancels with a reason, keeps the record and frees the time', async () => {
    const made = await book(asha, meera, at(11, '10:00'));
    await classes.setMeetingLink(meera.scope, made.id, { meetingUrl: 'https://meet.example.test/room' });
    const cancelled = await classes.cancel(asha.scope, made.id, { reason: 'Unwell' });
    expect(cancelled).toEqual(expect.objectContaining({ status: 'CANCELLED', cancellationReason: 'Unwell', meetingUrl: null, canJoin: false, hasMeetingLink: false }));
    await expect(classes.cancel(meera.scope, made.id, { reason: 'again' })).rejects.toThrow('Only a scheduled class');
    await expect(classes.complete(meera.scope, made.id)).rejects.toThrow();
    expect(await slotsFor(vikram, meera, 11)).toContain(at(11, '10:00'));
    expect((await book(vikram, meera, at(11, '10:00'))).status).toBe('SCHEDULED');
    expect(await prisma.liveClass.count({ where: { id: made.id } })).toBe(1);
  });

  it('lets an administrator cancel any class, records who did it and tells both people', async () => {
    const made = await book(asha, meera, at(14, '10:00'));
    const cancelled = await classes.cancel(admin.scope, made.id, { reason: 'Centre closed' });
    expect(cancelled).toEqual(expect.objectContaining({ status: 'CANCELLED', cancellationReason: 'Centre closed' }));
    expect(cancelled.history.map((h) => [h.type, h.by])).toEqual([['CREATED', 'Asha Test'], ['CANCELLED', 'Admin Test']]);
    for (const who of [asha, meera]) {
      expect((await inbox(who)).filter((n) => n.sourceRecordId === made.id && n.notificationType === 'CLASS_CANCELLED')).toHaveLength(1);
    }
  });

  it('shows the meeting link to the student only while the class can be joined, and never in a notice', async () => {
    const made = await book(asha, ravi, at(12, '10:00'));
    for (const bad of ['http://meet.example.test/a', 'javascript:alert(1)', 'meet', 'https://user:pw@example.test/a']) {
      await expect(classes.setMeetingLink(ravi.scope, made.id, { meetingUrl: bad })).rejects.toThrow('https://');
    }
    await classes.setMeetingLink(ravi.scope, made.id, { meetingUrl: 'https://meet.example.test/secret-room' });
    expect((await classes.detail(ravi.scope, made.id)).meetingUrl).toBe('https://meet.example.test/secret-room');
    expect(await classes.detail(asha.scope, made.id)).toEqual(expect.objectContaining({ hasMeetingLink: true, meetingUrl: null, canJoin: false }));
    expect((await classes.detail(admin.scope, made.id)).meetingUrl).toBeNull();
    expect(JSON.stringify(await inbox(asha))).not.toContain('secret-room');

    // Ten minutes before the start.
    await prisma.liveClass.update({ where: { id: made.id }, data: { startAt: new Date(Date.now() + 10 * 60_000), endAt: new Date(Date.now() + 70 * 60_000) } });
    expect(await classes.detail(asha.scope, made.id)).toEqual(expect.objectContaining({ canJoin: true, meetingUrl: 'https://meet.example.test/secret-room' }));
  });

  it('keeps today’s classes in upcoming, and splits every class into exactly one of four lists', async () => {
    const later = await book(asha, meera, at(15, '10:00'));
    const ended = await book(asha, meera, at(15, '14:00'));
    const move = (classId: string, startsIn: number) =>
      prisma.liveClass.update({ where: { id: classId }, data: { startAt: new Date(Date.now() + startsIn), endAt: new Date(Date.now() + startsIn + 60_000 * 30) } });
    await move(later.id, 60_000 * 2); // later today (or just past midnight)
    await move(ended.id, -60_000 * 31); // ended a minute ago and not marked

    const ids = async (query: object) => (await classes.list(asha.scope, { limit: 200, timezone: zone, ...query })).items.map((c) => c.id);
    expect(await ids({ tab: 'upcoming' })).toContain(later.id);
    expect(await ids({ tab: 'upcoming' })).not.toContain(ended.id);
    expect(await ids({ tab: 'review' })).toContain(ended.id);
    const parts = (await Promise.all(['upcoming', 'completed', 'cancelled', 'review'].map((tab) => ids({ tab })))).flat();
    expect(parts.sort()).toEqual((await ids({})).sort());
    const s = await classes.summary(asha.scope, zone);
    expect(s.upcoming + s.completed + s.cancelled + s.review).toBe(s.total);
  });

  it('lets a student or tutor search and filter their own classes, and nobody else’s', async () => {
    const own = (await classes.list(asha.scope, { limit: 200 })).items.map((c) => c.id);
    const byTutor = (await classes.list(asha.scope, { tutorId: ravi.tutorId, limit: 200 })).items;
    expect(byTutor.length).toBeGreaterThan(0);
    expect(byTutor.every((c) => c.tutor.id === ravi.tutorId && own.includes(c.id))).toBe(true);
    const named = (await classes.list(asha.scope, { q: 'Vikram', limit: 200 })).items;
    expect(named).toEqual([]);
    expect((await classes.list(meera.scope, { q: 'Vikram', limit: 200 })).items.every((c) => c.tutor.id === meera.tutorId)).toBe(true);
    await expect(classes.list(meera.scope, { tutorId: ravi.tutorId })).rejects.toThrow('administrators');

    const mine = await classes.filters(asha.scope);
    expect(mine.students).toEqual(expect.not.arrayContaining([expect.objectContaining({ id: vikram.user.userId })]));
    expect(mine.tutors.map((t) => t.id).sort()).toEqual([meera.tutorId, ravi.tutorId].sort());
    expect((await classes.filters(outsider.scope))).toEqual({ tutors: [], students: [], courses: [] });
    expect((await classes.filters(ravi.scope)).tutors.map((t) => t.id)).toEqual([ravi.tutorId]);
  });

  it('counts a class as completed only when the tutor says so, and reminds once', async () => {
    const made = await book(vikram, ravi, at(13, '10:00'));
    await expect(classes.complete(ravi.scope, made.id)).rejects.toThrow('before it starts');
    await prisma.liveClass.update({ where: { id: made.id }, data: { startAt: new Date(Date.now() - 2 * DAY), endAt: new Date(Date.now() - 2 * DAY + 3_600_000) } });
    const before = await classes.summary(vikram.scope, zone);
    expect(before.review).toBe(1);
    expect((await classes.complete(ravi.scope, made.id)).status).toBe('COMPLETED');
    const after = await classes.summary(vikram.scope, zone);
    expect(after).toEqual(expect.objectContaining({ review: 0, completed: before.completed + 1 }));
    expect(after.recentCompleted.map((c) => c.id)).toContain(made.id);

    const soon = await book(vikram, ravi, at(13, '12:00'));
    await prisma.liveClass.update({ where: { id: soon.id }, data: { startAt: new Date(Date.now() + 3 * 3_600_000), endAt: new Date(Date.now() + 4 * 3_600_000) } });
    // Booked long enough ago for the day-before reminder to be due.
    await prisma.liveClassEvent.updateMany({ where: { liveClassId: soon.id }, data: { createdAt: new Date(Date.now() - 2 * DAY) } });
    await sync.sync(vikram.user);
    await sync.sync(vikram.user);
    expect((await inbox(vikram)).filter((n) => n.notificationType === 'CLASS_REMINDER' && n.sourceRecordId === soon.id)).toHaveLength(1);
    await classes.cancel(ravi.scope, soon.id, { reason: 'Moved' });
    expect((await inbox(vikram)).some((n) => n.notificationType === 'CLASS_REMINDER' && n.sourceRecordId === soon.id)).toBe(false);
  });
});
