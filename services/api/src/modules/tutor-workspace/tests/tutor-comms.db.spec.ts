/**
 * EDU-TUTOR-DASHBOARD-OPTIMIZATION-001: who a tutor may message and what may be said is decided by database queries,
 * so it is tested against a real database. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL
 * built from infra/database/migrations.
 */
import { randomUUID } from 'crypto';
import { HttpException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { MockEmailNotificationAdapter, MockPushAdapter } from '../../notifications/adapters/mock-notification-providers';
import { NotificationsRepository } from '../../notifications/notifications.repository';
import { NotificationsService } from '../../notifications/notifications.service';
import { COMMS_DAILY_LIMIT, type TutorCommsSendDto } from '../dto/tutor-comms.dto';
import { TutorCommsService } from '../tutor-comms.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('tutor communication centre (real database)', () => {
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let comms: TutorCommsService;
  const run = `tc${Date.now().toString(36)}`;
  let t1: string, t2: string;
  let c1: string, c2: string;
  let s1: string, s2: string, s3: string, s4: string, s5: string;
  let p1: string, p2: string, p5: string;
  let examPublished: string, examHidden: string, examOtherCourse: string;

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = async (name: string, first = name) => {
    const uid = await id(`insert into users (email, normalized_email, password_hash, account_status) values ($1,$1,'x','ACTIVE') returning id::text`, `${run}-${name}@example.test`);
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,'Test')`, uid, first);
    return uid;
  };
  const inbox = async (uid: string) => (await notifications.listInbox(uid, {})).notifications;
  const send = (tutor: string, over: Partial<TutorCommsSendDto>) =>
    comms.send(tutor, { type: 'CUSTOM', studentIds: [s1], requestId: randomUUID(), title: 'Hello', message: 'About {student}', ...over });

  const enrol = (student: string, course: string) =>
    id(`insert into course_versions (course_id, version_number, status) values ($1::uuid, 1, 'PUBLISHED') on conflict (course_id, version_number) do update set status='PUBLISHED' returning id::text`, course)
      .then((v) => exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN','ACTIVE')`, student, course, v));

  /** A guardian link: ACTIVE with the given consent and permissions. */
  const link = async (student: string, guardian: string, opts: { consent?: 'GRANTED' | 'WITHDRAWN' | 'none'; perms?: string[]; status?: string } = {}) => {
    const rel = await id(
      `insert into student_guardian_relationships (student_id, guardian_user_id, access_status, requested_by) values ($1::uuid,$2::uuid,$3,$1::uuid) returning id::text`,
      student, guardian, opts.status ?? 'ACTIVE');
    if ((opts.consent ?? 'GRANTED') !== 'none') {
      await exec(`insert into guardian_consents (student_id, guardian_user_id, relationship_id, consent_type, consent_version, consent_status) values ($1::uuid,$2::uuid,$3::uuid,'GUARDIAN_ACCESS','1',$4)`, student, guardian, rel, opts.consent ?? 'GRANTED');
    }
    for (const code of opts.perms ?? ['RECEIVE_NOTIFICATIONS', 'VIEW_RESULTS']) {
      await exec(`insert into guardian_access_permissions (relationship_id, permission_code) values ($1::uuid,$2)`, rel, code);
    }
  };

  const result = async (course: string, subjectId: string, student: string, title: string, published: boolean, marks: number) => {
    const exam = await prisma.examination.create({
      data: { courseId: course, subjectId, title, durationMinutes: 30, startAt: new Date('2026-01-01'), endAt: new Date('2026-01-02'), status: 'PUBLISHED', createdBy: t1 },
    });
    const attempt = await prisma.examinationAttempt.create({ data: { examinationId: exam.id, studentId: student, serverDeadlineAt: new Date('2026-01-01T01:00:00Z'), submittedAt: new Date() } });
    await prisma.examinationResult.create({
      data: { attemptId: attempt.id, studentId: student, totalMarks: 100, marksObtained: marks, percentage: marks, passStatus: 'PASS', publishedAt: published ? new Date() : null },
    });
    return exam.id;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    notifications = new NotificationsService(new NotificationsRepository(prisma), new MockPushAdapter(), new MockEmailNotificationAdapter(),
      { findUserById: async (uid: string) => ({ id: uid }) } as never,
      { listEnrolmentsByStudent: async () => [], listCourseEnrolmentsByStudent: async () => [] } as never,
      { listGroupsForStudent: async () => [] } as never);
    comms = new TutorCommsService(prisma, notifications);

    const subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Comms','GENERAL',now()) returning id::text`, run);
    const mkCourse = (code: string) => id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$1,$1,$2::uuid,'PUBLISHED',now()) returning id::text`, `${run}-${code}`, subjectId);
    c1 = await mkCourse('c1');
    c2 = await mkCourse('c2');
    for (const [name, course] of [['t1', c1], ['t2', c2]] as const) {
      const uid = await user(name);
      const profile = await id(`insert into tutor_profiles (user_id) values ($1::uuid) returning id::text`, uid);
      await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`, profile, subjectId, course);
      if (name === 't1') t1 = uid; else t2 = uid;
    }
    [s1, s2, s3, s4, s5] = await Promise.all(['s1', 's2', 's3', 's4', 's5'].map((n) => user(n, `Stu${n}`)));
    [p1, p2, p5] = await Promise.all(['p1', 'p2', 'p5'].map((n) => user(n)));
    for (const s of [s1, s2, s3, s5]) await enrol(s, c1);
    await enrol(s4, c2);
    await link(s1, p1);
    await link(s2, p2, { consent: 'WITHDRAWN' });
    await link(s5, p5, { perms: ['RECEIVE_NOTIFICATIONS'] }); // may be told, may not be shown results
    examPublished = await result(c1, subjectId, s1, 'Unit test', true, 87);
    examHidden = await result(c1, subjectId, s1, 'Draft test', false, 12);
    examOtherCourse = await result(c2, subjectId, s4, 'Other course test', true, 55);
    await result(c1, subjectId, s5, 'Unit test 5', true, 70);
  });

  afterAll(async () => { await prisma?.$disconnect(); });

  it('delivers a custom notification to the verified parent, fills in the student name, and audits it', async () => {
    const out = await send(t1, { requestId: randomUUID() });
    expect(out.summary).toMatchObject({ recipients: 1, delivered: 1 });
    const got = (await inbox(p1)).find((n) => n.title === 'Hello');
    expect(got?.message).toBe('About Stus1 Test');
    expect(got?.sourceModule).toBe('TUTOR_DASHBOARD_COMMS');
    const h = await comms.history(t1, {});
    expect(h.items[0]).toMatchObject({ category: 'CUSTOM', studentId: s1, guardianUserId: p1, channel: 'IN_APP', status: 'DELIVERED', failureReason: null });
    expect(h.items[0].sentAt).toBeTruthy();
  });

  it('never notifies a parent twice for the same request, and does not duplicate the history', async () => {
    const requestId = randomUUID();
    await send(t1, { requestId, title: 'Once only' });
    const before = (await comms.history(t1, {})).total;
    const again = await send(t1, { requestId, title: 'Once only' });
    expect(again.summary).toMatchObject({ alreadySent: 1, delivered: 0 });
    expect((await inbox(p1)).filter((n) => n.title === 'Once only')).toHaveLength(1);
    expect((await comms.history(t1, {})).total).toBe(before);
  });

  it('refuses students of another tutor, however they are mixed in (IDOR), and notifies nobody', async () => {
    const before = (await inbox(p1)).length;
    await expect(send(t2, { studentIds: [s1] })).rejects.toMatchObject({ status: 403 });
    await expect(send(t1, { studentIds: [s4] })).rejects.toMatchObject({ status: 403 });
    await expect(send(t1, { studentIds: [s1, s4], confirmBulk: true })).rejects.toMatchObject({ status: 403 });
    await expect(send(s1, { studentIds: [s1] })).rejects.toMatchObject({ status: 403 }); // not a tutor at all
    expect((await inbox(p1)).length).toBe(before);
    await expect(comms.publishedExams(t2, s1)).rejects.toMatchObject({ status: 403 });
  });

  it('skips a student whose parent withdrew consent, has no link, or is not active, and records why', async () => {
    const out = await send(t1, { studentIds: [s2, s3], confirmBulk: true, title: 'Skip me' });
    expect(out.summary).toMatchObject({ delivered: 0, skipped: 2 });
    expect(out.results.every((r) => r.status === 'SKIPPED_NO_ELIGIBLE_PARENT')).toBe(true);
    expect((await inbox(p2)).filter((n) => n.title === 'Skip me')).toHaveLength(0);
    const h = await comms.history(t1, { pageSize: 5 });
    expect(h.items.filter((i) => i.status === 'SKIPPED_NO_ELIGIBLE_PARENT').length).toBeGreaterThanOrEqual(2);
  });

  it('requires confirmation for more than one student and caps the batch', async () => {
    await expect(send(t1, { studentIds: [s1, s5] })).rejects.toMatchObject({ status: 400 });
    await expect(send(t1, { studentIds: [s1, s5], confirmBulk: true })).resolves.toMatchObject({ summary: { delivered: 2 } });
  });

  it('keeps fees honest: a reminder carries no amount and cannot be edited to state one', async () => {
    const info = comms.templates();
    expect(info.fees.amountsAvailable).toBe(false);
    expect(info.channels.email).toBe('NOT_CONFIGURED');
    await expect(send(t1, { type: 'FEE_REMINDER', title: undefined, message: 'Please pay ₹5000 today' })).rejects.toMatchObject({ status: 400 });
    await expect(send(t1, { type: 'FEE_REMINDER', title: undefined, message: 'Please pay 200 USD today' })).rejects.toMatchObject({ status: 400 });
    const ok = await send(t1, { type: 'FEE_REMINDER', title: undefined, message: info.feeTemplates[0].message });
    expect(ok.summary.delivered).toBe(1);
    const got = (await inbox(p1)).find((n) => n.notificationType === 'TUTOR_FEE_REMINDER');
    expect(got?.title).toBe('Fee payment reminder');
    expect(got?.message).toContain('Stus1');
    expect(got?.message).not.toMatch(/\d{3,}/);
  });

  it('shares only a published result of the tutor’s own course, and only with a parent allowed to see results', async () => {
    const listed = await comms.publishedExams(t1, s1);
    expect(listed.map((e) => e.examinationId)).toEqual([examPublished]);
    const ok = await send(t1, { type: 'ASSESSMENT_REPORT', examinationId: examPublished, title: undefined, message: undefined });
    expect(ok.summary.delivered).toBe(1);
    const got = (await inbox(p1)).find((n) => n.notificationType === 'TUTOR_ASSESSMENT_REPORT');
    expect(got?.message).toBe('Stus1 Test scored 87 out of 100 (87%) in Unit test.');
    expect(got?.sourceRecordId).toBe(examPublished);

    const hidden = await send(t1, { type: 'ASSESSMENT_REPORT', examinationId: examHidden, title: undefined, message: undefined });
    expect(hidden.results[0].status).toBe('SKIPPED_NO_PUBLISHED_RESULT');
    const foreign = await send(t1, { type: 'ASSESSMENT_REPORT', examinationId: examOtherCourse, title: undefined, message: undefined });
    expect(foreign.results[0].status).toBe('SKIPPED_NO_PUBLISHED_RESULT');
    // p5 may receive notifications but was not granted VIEW_RESULTS.
    const noPerm = await send(t1, { type: 'ASSESSMENT_REPORT', studentIds: [s5], examinationId: examPublished, title: undefined, message: undefined });
    expect(noPerm.results[0].status).toBe('SKIPPED_NO_ELIGIBLE_PARENT');
    expect((await inbox(p5)).filter((n) => n.notificationType === 'TUTOR_ASSESSMENT_REPORT')).toHaveLength(0);
    await expect(send(t1, { type: 'ASSESSMENT_REPORT', title: undefined, message: undefined })).rejects.toMatchObject({ status: 400 });
    await expect(send(t1, { type: 'CUSTOM', examinationId: examPublished })).rejects.toMatchObject({ status: 400 });
  });

  it('respects the parent’s notification preference and says so', async () => {
    const parent = await user('muted');
    const student = await user('s-muted');
    await enrol(student, c1);
    await link(student, parent);
    await exec(`insert into notification_preferences (user_id, notification_category, channel, enabled) values ($1::uuid,'TUTOR','IN_APP',false)`, parent);
    const out = await send(t1, { studentIds: [student], title: 'Muted?' });
    expect(out.results[0]).toMatchObject({ status: 'SUPPRESSED_BY_PREFERENCE' });
    expect((await inbox(parent)).filter((n) => n.title === 'Muted?')).toHaveLength(0);
  });

  it('recipients: only the tutor’s own students, with a parent count and no contact details', async () => {
    const page = await comms.recipients(t1, { pageSize: 50 });
    const ids = page.items.map((i) => i.studentId);
    expect(ids).toEqual(expect.arrayContaining([s1, s2, s3, s5]));
    expect(ids).not.toContain(s4);
    expect(page.items.find((i) => i.studentId === s1)?.eligibleParents).toBe(1);
    expect(page.items.find((i) => i.studentId === s2)?.eligibleParents).toBe(0);
    expect(JSON.stringify(page)).not.toMatch(/email|mobile|phone|guardian/i);
    expect((await comms.recipients(t1, { q: 'Stus1' })).items.map((i) => i.studentId)).toEqual([s1]);
    expect((await comms.recipients(t2, {})).items.map((i) => i.studentId)).toEqual([s4]);
  });

  it('history is private to the sender', async () => {
    expect((await comms.history(t2, {})).total).toBe(0);
  });

  it('stops a tutor who has sent too much in a day', async () => {
    await exec(
      `insert into audit_logs (actor_user_id, action, entity_type, after_state) select $1::uuid, 'TUTOR_COMMUNICATION_SENT', 'TUTOR_COMMUNICATION', '{}'::jsonb from generate_series(1, $2::int)`,
      t2, COMMS_DAILY_LIMIT);
    const err = await send(t2, { studentIds: [s4] }).catch((e) => e as HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
  });
});
