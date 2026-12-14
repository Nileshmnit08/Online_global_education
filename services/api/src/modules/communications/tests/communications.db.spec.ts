/**
 * Event notifications, announcements and conversations are database queries, so they are tested against a real database.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { PrismaService } from '../../../database/prisma.service';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { AnnouncementAccessService } from '../../notifications/announcement-access.service';
import { MockEmailNotificationAdapter, MockPushAdapter } from '../../notifications/adapters/mock-notification-providers';
import { NotificationSyncService } from '../../notifications/notification-sync.service';
import { NotificationsRepository } from '../../notifications/notifications.repository';
import { NotificationsService } from '../../notifications/notifications.service';
import { TutorCommunicationRepository } from '../../tutors/communication/tutor-communication.repository';
import { CommunicationsService } from '../communications.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('communications (real database)', () => {
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let sync: NotificationSyncService;
  let access: AnnouncementAccessService;
  let comms: CommunicationsService;
  let student: AuthenticatedUser;
  let other: AuthenticatedUser;
  let tutor: AuthenticatedUser;
  let admin: AuthenticatedUser;
  let courseId: string;
  let otherCourseId: string;
  let enquiryId: string;
  const run = `cm${Date.now().toString(36)}`;
  const day = 86_400_000;

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);

  const user = async (name: string, first: string, role: string): Promise<AuthenticatedUser> => {
    const userId = await id(`insert into users (email, normalized_email, password_hash, account_status) values ($1,$1,'x','ACTIVE') returning id::text`, `${run}-${name}@example.test`);
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,'Test')`, userId, first);
    await exec(`insert into roles (code, name) values ($1,$1) on conflict (code) do nothing`, role);
    await exec(`insert into user_roles (user_id, role_id) select $1::uuid, id from roles where code=$2`, userId, role);
    return { userId, roles: [role] } as unknown as AuthenticatedUser;
  };
  const course = (code: string, subjectId: string) =>
    id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$1,$1,$2::uuid,'PUBLISHED',now()) returning id::text`, code, subjectId);
  const inbox = async (who: AuthenticatedUser) => {
    await sync.sync(who);
    return (await notifications.listInbox(who.userId, {})).notifications;
  };
  const announce = async (by: AuthenticatedUser, title: string, extra: Record<string, unknown>) => {
    const a = await notifications.createAnnouncement(by.userId, { title, message: 'Body', targetType: 'COURSE', ...extra } as never);
    return a.id;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    const repo = new NotificationsRepository(prisma);
    notifications = new NotificationsService(repo, new MockPushAdapter(), new MockEmailNotificationAdapter(),
      { findUserById: async (uid: string) => ({ id: uid }) } as never,
      { listEnrolmentsByStudent: async () => [], listCourseEnrolmentsByStudent: async (uid: string) => prisma.studentCourseEnrolment.findMany({ where: { studentId: uid } }) } as never,
      { listGroupsForStudent: async () => [] } as never);
    sync = new NotificationSyncService(prisma, notifications);
    access = new AnnouncementAccessService(prisma, repo);
    comms = new CommunicationsService(prisma);

    student = await user('student', 'Asha', 'STUDENT');
    other = await user('other', 'Vikram', 'STUDENT');
    tutor = await user('tutor', 'Meera', 'TUTOR');
    admin = await user('admin', 'Admin', 'PLATFORM_ADMIN');
    const profile = await id(`insert into tutor_profiles (user_id, verification_status) values ($1::uuid,'APPROVED') returning id::text`, tutor.userId);
    const subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Comms','GENERAL',now()) returning id::text`, run);
    courseId = await course(`${run}-a`, subjectId);
    otherCourseId = await course(`${run}-b`, subjectId);
    await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`, profile, subjectId, courseId);
    await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','ACTIVE')`, student.userId, courseId);

    const assignment = await prisma.assignment.create({
      data: { courseId, title: 'Essay', instructions: 'x', assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 10, startAt: new Date(Date.now() - day), dueAt: new Date(Date.now() + day), status: 'PUBLISHED', createdBy: tutor.userId },
    });
    await prisma.assignmentTarget.create({ data: { assignmentId: assignment.id, targetType: 'COURSE_ENROLMENT', targetId: courseId } });
    const result = async (title: string, resultStatus: string, publishedAt: Date | null) => {
      const e = await prisma.examination.create({
        data: { courseId, subjectId, title, durationMinutes: 30, startAt: new Date(Date.now() - 2 * day), endAt: new Date(Date.now() - day), status: 'PUBLISHED', createdBy: tutor.userId },
      });
      const attempt = await prisma.examinationAttempt.create({
        data: { examinationId: e.id, studentId: student.userId, attemptStatus: 'SUBMITTED', resultStatus, serverDeadlineAt: new Date(), submittedAt: new Date() },
      });
      await prisma.examinationResult.create({ data: { attemptId: attempt.id, studentId: student.userId, totalMarks: 100, marksObtained: 83, percentage: 83, passStatus: 'PASS', publishedAt } });
    };
    await result('Released paper', 'PUBLISHED', new Date());
    await result('Held paper', 'HELD', null);

    const made = await new TutorCommunicationRepository(prisma).createEnquiryWithConversation(
      { tutorId: profile, studentId: student.userId, initiatedByUserId: student.userId, relatedServiceId: null, academicContextId: null, subjectId: null, courseId, enquiryCategory: 'GENERAL_ENQUIRY', initialMessage: 'PRIVATE-QUESTION about lesson 4', preferredLanguage: 'en', enquiryStatus: 'OPEN' },
      [{ userId: student.userId, participantRole: 'STUDENT' }, { userId: tutor.userId, participantRole: 'TUTOR' }],
    );
    enquiryId = made.enquiry.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('derives each event once, for its own student only, and never for an unreleased result', async () => {
    const first = await inbox(student);
    const types = first.map((n) => n.notificationType).sort();
    expect(types).toEqual(['ASSIGNMENT_DUE_SOON', 'ASSIGNMENT_PUBLISHED', 'COURSE_ENROLMENT', 'EXAMINATION_RESULT']);
    expect(JSON.stringify(first)).toContain('Released paper');
    expect(JSON.stringify(first)).not.toMatch(/Held paper|\b83\b/);
    await sync.sync(student);
    expect(await inbox(student)).toHaveLength(first.length);
    expect(await inbox(other)).toHaveLength(0);
  });

  it('lets a tutor announce only to a course they teach, and manage only their own', async () => {
    await expect(access.assertCanTarget(tutor, { targetType: 'ALL_STUDENTS' })).rejects.toThrow('platform administrator');
    await expect(access.assertCanTarget(tutor, { targetType: 'ALL_USERS' })).rejects.toThrow('platform administrator');
    await expect(access.assertCanTarget(tutor, { targetType: 'COURSE', courseId: otherCourseId })).rejects.toThrow('not assigned');
    await expect(access.assertCanTarget(tutor, { targetType: 'COURSE' })).rejects.toThrow('who this announcement is for');
    await access.assertCanTarget(tutor, { targetType: 'COURSE', courseId });
    await access.assertCanTarget(admin, { targetType: 'ALL_TUTORS' });
    const theirs = await announce(admin, 'Admin notice', { courseId });
    await expect(access.assertCanManage(tutor, theirs)).rejects.toThrow('someone else');
    expect(access.visibleTo(tutor, await new NotificationsRepository(prisma).listAnnouncements()).every((a) => a.createdBy === tutor.userId)).toBe(true);
    expect(await access.audienceSize('COURSE', courseId)).toBe(1);
  });

  it('delivers a scheduled announcement only when its time comes, follows edits and withdraws on cancel', async () => {
    const annId = await announce(tutor, 'Class moved', { courseId });
    await expect(notifications.publishAnnouncement(annId, new Date(Date.now() - 1000).toISOString())).rejects.toThrow('future');
    await notifications.publishAnnouncement(annId, new Date(Date.now() + day).toISOString());
    expect((await inbox(student)).some((n) => n.title === 'Class moved')).toBe(false);
    expect((await notifications.listStudentAnnouncements(student.userId)).announcements.some((a) => a.id === annId)).toBe(false);

    await prisma.announcement.update({ where: { id: annId }, data: { publishAt: new Date() } });
    expect((await inbox(student)).filter((n) => n.title === 'Class moved')).toHaveLength(1);
    expect((await inbox(other)).some((n) => n.title === 'Class moved')).toBe(false);
    await notifications.updateAnnouncement(annId, { title: 'Class moved to Friday' });
    expect((await inbox(student)).filter((n) => n.title === 'Class moved to Friday')).toHaveLength(1);
    expect((await access.reach([annId])).get(annId)).toEqual({ delivered: 1, read: 0 });
    await notifications.cancelAnnouncement(annId);
    expect((await inbox(student)).some((n) => n.sourceRecordId === annId)).toBe(false);
  });

  it('files away a muted category, but never a security or critical notice, and counts only visible ones', async () => {
    await notifications.updatePreferences(student.userId, { preferences: [{ notificationCategory: 'TUTOR', channel: 'IN_APP', enabled: false, timezone: 'UTC' }] });
    const before = (await inbox(student)).length;
    const send = (key: string, category: 'TUTOR' | 'SECURITY', priority?: 'CRITICAL') =>
      notifications.dispatchNotification({ recipientUserId: student.userId, idempotencyKey: `${run}-${key}`, notificationType: 'T', category, priority, title: key, message: 'x', sourceModule: 'TEST' });
    await send('muted', 'TUTOR');
    await send('urgent', 'TUTOR', 'CRITICAL');
    await send('security', 'SECURITY');
    const after = await inbox(student);
    expect(after).toHaveLength(before + 2);
    expect(after.map((n) => n.title)).not.toContain('muted');
    const listed = await notifications.listInbox(student.userId, { limit: 2, page: 2 });
    expect(listed.notifications).toHaveLength(2);
    expect(listed.total).toBe(after.length);
  });

  it('shows conversations only to their participants, with unread counts that reading clears', async () => {
    const forTutor = await comms.conversations(tutor, {});
    expect(forTutor.items).toEqual([expect.objectContaining({ enquiryId, withName: 'Asha Test', unread: 1, courseId })]);
    expect((await comms.conversations(student, {})).items).toEqual([expect.objectContaining({ withName: 'Meera Test', unread: 0 })]);
    expect((await comms.conversations(other, {})).items).toEqual([]);
    expect((await comms.conversations(admin, {})).items).toEqual([]);
    await expect(comms.thread(other, enquiryId)).rejects.toThrow('Not an authorised participant');
    await expect(comms.thread(admin, enquiryId)).rejects.toThrow('Not an authorised participant');

    const thread = await comms.thread(tutor, enquiryId);
    expect(thread.messages).toEqual([expect.objectContaining({ mine: false, senderName: 'Asha Test', text: expect.stringContaining('lesson 4') })]);
    expect((await comms.conversations(tutor, {})).unreadTotal).toBe(0);
    expect((await comms.conversations(tutor, { search: 'nobody' })).items).toEqual([]);
  });

  it('offers a student only published tutors of their own courses', async () => {
    expect((await comms.contacts(student)).contacts).toEqual([]);
    await exec(`insert into tutor_public_profile_settings (tutor_id, publication_status, updated_at) select id, 'PUBLISHED', now() from tutor_profiles where user_id=$1::uuid`, tutor.userId);
    expect((await comms.contacts(student)).contacts).toEqual([expect.objectContaining({ tutorName: 'Meera Test', courseId })]);
    expect((await comms.contacts(other)).contacts).toEqual([]);
  });
});
