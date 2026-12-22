/**
 * EDU-STUDENT-ASK-TUTOR-001: who may ask whom, who may see what, and the statuses, are decided by database queries, so
 * they are tested against a real database. Attachments go to a LOCAL STAND-IN for Supabase Storage. Runs only when
 * TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations (including 0039).
 */
import { randomUUID } from 'crypto';
import { HttpException } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma.service';
import { FAKE_SERVICE_KEY, FakeSupabaseStorage } from '../../../learning-content/tests/fake-supabase-storage';
import { MockEmailNotificationAdapter, MockPushAdapter } from '../../../notifications/adapters/mock-notification-providers';
import { NotificationsRepository } from '../../../notifications/notifications.repository';
import { NotificationsService } from '../../../notifications/notifications.service';
import { AskTutorService } from '../ask-tutor/ask-tutor.service';
import type { CreateQuestionDto } from '../ask-tutor/ask-tutor.dto';
import { QueryObjectStorage } from '../ask-tutor/query-object-storage';
import { StudentTutorAccess } from '../ask-tutor/student-tutor-access';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

(url ? describe : describe.skip)('Ask My Tutor (real database)', () => {
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let svc: AskTutorService;
  const storage = new FakeSupabaseStorage();
  const saved = { ...process.env };
  const run = `at${Date.now().toString(36)}`;
  let cA: string, cB: string, subjA: string, subjB: string;
  let mA: string, lA: string, mB: string;
  let u: Record<'t1' | 't2' | 't3' | 's1' | 's2' | 's3' | 's4', string>;
  let p: Record<'t1' | 't2' | 't3', string>; // tutor_profiles.id

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = async (name: string) => {
    const uid = await id(`insert into users (email, normalized_email, password_hash, account_status) values ($1,$1,'x','ACTIVE') returning id::text`, `${run}-${name}@example.test`);
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,'Test')`, uid, name.toUpperCase());
    return uid;
  };
  const inbox = async (uid: string) => (await notifications.listInbox(uid, {})).notifications;
  const ask = (student: string, tutorProfile: string, over: Partial<CreateQuestionDto> = {}): Promise<{ question: { id: string; status: string }; deduplicated: boolean }> =>
    svc.createQuestion(student, { tutorId: tutorProfile, courseId: cA, question: 'How do I solve x² + 5x + 6 = 0?', inputMethod: 'TEXT', requestId: randomUUID(), ...over }) as never;
  const refusal = (promise: Promise<unknown>) => promise.then(() => 0, (e: HttpException) => e.getStatus());

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    await storage.start();
    process.env.SUPABASE_STORAGE_URL = storage.url;
    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_SERVICE_KEY;
    prisma = new PrismaService();
    await prisma.$connect();
    notifications = new NotificationsService(new NotificationsRepository(prisma), new MockPushAdapter(), new MockEmailNotificationAdapter(),
      { findUserById: async (uid: string) => ({ id: uid }) } as never,
      { listEnrolmentsByStudent: async () => [], listCourseEnrolmentsByStudent: async () => [] } as never,
      { listGroupsForStudent: async () => [] } as never);
    svc = new AskTutorService(prisma, new StudentTutorAccess(prisma), notifications, new QueryObjectStorage());
    await new QueryObjectStorage().ensureBucket({ fileSizeLimit: 10 * 1024 * 1024, allowedMimeTypes: ['image/png', 'application/pdf'] });

    subjA = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Mathematics','GENERAL',now()) returning id::text`, `${run}a`);
    subjB = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Biology','GENERAL',now()) returning id::text`, `${run}b`);
    const course = (code: string, subject: string) => id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$1,$1,$2::uuid,'PUBLISHED',now()) returning id::text`, `${run}-${code}`, subject);
    cA = await course('maths10', subjA);
    cB = await course('bio10', subjB);
    const content = async (c: string, title: string) => {
      const v = await id(`insert into course_versions (course_id, version_number, status) values ($1::uuid,1,'PUBLISHED') returning id::text`, c);
      const m = await id(`insert into course_modules (course_id, course_version_id, title, status, sequence_number) values ($1::uuid,$2::uuid,$3,'PUBLISHED',1) returning id::text`, c, v, title);
      const l = await id(`insert into course_lessons (module_id, title, lesson_type, sequence_number, status, created_by) values ($1::uuid,$2,'TEXT',1,'PUBLISHED',(select id from users limit 1)) returning id::text`, m, `${title} lesson`);
      return { v, m, l };
    };
    const a = await content(cA, 'Quadratic Equations');
    const b = await content(cB, 'Photosynthesis');
    mA = a.m; lA = a.l; mB = b.m;

    const names = ['t1', 't2', 't3', 's1', 's2', 's3', 's4'] as const;
    u = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await user(n)]))) as typeof u;
    p = {} as typeof p;
    for (const [t, course] of [['t1', cA], ['t2', cB], ['t3', null]] as const) {
      p[t] = await id(`insert into tutor_profiles (user_id, verification_status) values ($1::uuid,'APPROVED') returning id::text`, u[t]);
      if (course) await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`, p[t], course === cA ? subjA : subjB, course);
    }
    const enrol = (student: string, course: string, version: string, status = 'ACTIVE') =>
      exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN',$4)`, student, course, version, status);
    await enrol(u.s1, cA, a.v);
    await enrol(u.s2, cA, a.v, 'DROPPED');
    await enrol(u.s4, cB, b.v);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await storage.stop();
    for (const k of ['SUPABASE_STORAGE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  });

  it('offers a student only the subjects, courses and tutors they study with now', async () => {
    const o = await svc.options(u.s1);
    expect(o.subjects).toHaveLength(1);
    expect(o.subjects[0]).toMatchObject({ subjectName: 'Mathematics' });
    expect(o.subjects[0].courses[0].tutors.map((t) => t.tutorId)).toEqual([p.t1]); // not t2 (another subject), not t3 (no course)
    expect(o.attachments.enabled).toBe(true);
    expect((await svc.options(u.s2)).subjects).toEqual([]); // withdrawn
    expect((await svc.options(u.s3)).subjects).toEqual([]); // never enrolled
    expect((await svc.options(u.s4)).subjects[0].subjectName).toBe('Biology');
  });

  it('lists the published chapters and topics of a studied course only', async () => {
    const c = await svc.chapters(u.s1, cA);
    expect(c.chapters).toEqual([{ id: mA, title: 'Quadratic Equations', topics: [{ id: lA, title: 'Quadratic Equations lesson' }] }]);
    expect(await refusal(svc.chapters(u.s1, cB))).toBe(403);
    expect(await refusal(svc.chapters(u.s2, cA))).toBe(403);
  });

  it('records a question with its chapter, input method and language, and tells the tutor once', async () => {
    const requestId = randomUUID();
    const first = await ask(u.s1, p.t1, { moduleId: mA, lessonId: lA, inputMethod: 'VOICE', inputLanguage: 'hi-IN', question: 'द्विघात समीकरण कैसे हल करें?', requestId });
    expect(first.deduplicated).toBe(false);
    expect(first.question).toMatchObject({
      status: 'NEW', inputMethod: 'VOICE', inputLanguage: 'hi-IN', question: 'द्विघात समीकरण कैसे हल करें?', // the language is kept, never translated
      subject: { name: 'Mathematics' }, chapter: { title: 'Quadratic Equations' }, topic: { title: 'Quadratic Equations lesson' }, tutor: { id: p.t1 },
    });
    const again = await ask(u.s1, p.t1, { requestId, question: 'something else entirely' });
    expect(again.deduplicated).toBe(true);
    expect(again.question.id).toBe(first.question.id);
    expect((await prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int as n from tutor_enquiries where client_request_id = $1::uuid`, requestId))[0].n).toBe(1);
    expect((await inbox(u.t1)).filter((n) => n.sourceRecordId === first.question.id)).toHaveLength(1);
    const audit = await prisma.$queryRawUnsafe<{ action: string }[]>(`select action from audit_logs where entity_id = $1::uuid`, first.question.id);
    expect(audit.map((a) => a.action)).toEqual(['STUDENT_QUESTION_CREATED']);
  });

  it('refuses a tutor the student does not study with, a withdrawn enrolment, and a chapter of another course', async () => {
    expect(await refusal(ask(u.s1, p.t2))).toBe(403); // teaches another subject
    expect(await refusal(ask(u.s1, p.t3))).toBe(403); // teaches nobody
    expect(await refusal(ask(u.s2, p.t1))).toBe(403); // enrolment withdrawn
    expect(await refusal(ask(u.s3, p.t1))).toBe(403); // never enrolled
    expect(await refusal(ask(u.s1, p.t1, { courseId: cB }))).toBe(403); // not their course
    expect(await refusal(ask(u.s1, p.t1, { moduleId: mB }))).toBe(400);
    expect(await refusal(ask(u.s1, p.t1, { lessonId: lA }))).toBe(400); // a topic needs its chapter
  });

  it('keeps students apart and the tutor inbox to the tutor’s own students, with filters and counts', async () => {
    const mine = await ask(u.s1, p.t1, { question: 'Only mine' });
    const other = await ask(u.s4, p.t2, { courseId: cB, question: 'Biology question' });
    expect(await refusal(svc.getForStudent(u.s3, mine.question.id))).toBe(404);
    expect(await refusal(svc.getForStudent(u.s4, mine.question.id))).toBe(404);
    expect((await svc.listForStudent(u.s1, {})).items.every((q) => q.student.id === u.s1)).toBe(true);
    expect((await svc.listForStudent(u.s3, {})).total).toBe(0);

    const t1 = await svc.listForTutor(u.t1, {});
    expect(t1.items.map((q) => q.id)).toContain(mine.question.id);
    expect(t1.items.map((q) => q.id)).not.toContain(other.question.id);
    expect(await refusal(svc.getForTutor(u.t1, other.question.id))).toBe(404);
    expect(await refusal(svc.getForTutor(u.t2, mine.question.id))).toBe(404);
    expect(await refusal(svc.getForTutor(u.t3, mine.question.id))).toBe(404);
    expect((await svc.listForTutor(u.t3, {})).total).toBe(0);
    expect((await svc.listForTutor(u.t1, { subjectId: subjB })).total).toBe(0);
    expect((await svc.listForTutor(u.t1, { studentId: u.s1 })).total).toBe(t1.total);
    expect((await svc.listForTutor(u.t1, { studentId: u.s4 })).total).toBe(0);
    expect(t1.counts.NEW).toBeGreaterThan(0);
    expect(t1.facets.subjects).toEqual([{ id: subjA, name: 'Mathematics' }]); // only what this tutor has questions about
    expect(t1.facets.students.map((s) => s.id)).toEqual([u.s1]);
    expect(await refusal(svc.reply(u.t2, 'TUTOR', mine.question.id, { message: 'not mine' }))).toBe(404);
    expect(await refusal(svc.reply(u.s3, 'STUDENT', mine.question.id, { message: 'not mine' }))).toBe(404);
    expect(await refusal(svc.resolve(u.t2, 'TUTOR', mine.question.id))).toBe(404);
  });

  it('moves NEW → IN_PROGRESS → RESPONDED → IN_PROGRESS → RESOLVED → IN_PROGRESS, notifying the other side once', async () => {
    const q = (await ask(u.s1, p.t1, { question: 'Status walk' })).question;
    const statusFor = async (viewer: 'S' | 'T') => (viewer === 'S' ? await svc.getForStudent(u.s1, q.id) : await svc.getForTutor(u.t1, q.id)).question.status;
    expect(q.status).toBe('NEW');
    expect(await statusFor('T')).toBe('IN_PROGRESS'); // the tutor opened it
    await svc.reply(u.t1, 'TUTOR', q.id, { message: 'Factorise: (x+2)(x+3).' });
    expect((await inbox(u.s1)).filter((n) => n.sourceRecordId === q.id && n.notificationType === 'TUTOR_REPLIED')).toHaveLength(1);
    const list = await svc.listForStudent(u.s1, {});
    expect(list.items.find((i) => i.id === q.id)).toMatchObject({ status: 'RESPONDED', hasUnread: true, replyCount: 1 });
    expect(await statusFor('S')).toBe('RESPONDED'); // reading it clears the unread mark
    expect((await svc.listForStudent(u.s1, {})).items.find((i) => i.id === q.id)?.hasUnread).toBe(false);

    await svc.reply(u.s1, 'STUDENT', q.id, { message: 'Thank you. And if the roots are equal?' });
    expect(await statusFor('S')).toBe('IN_PROGRESS');
    expect((await svc.listForTutor(u.t1, { status: 'IN_PROGRESS' })).items.map((i) => i.id)).toContain(q.id);
    await svc.resolve(u.t1, 'TUTOR', q.id);
    expect(await statusFor('S')).toBe('RESOLVED');
    expect((await inbox(u.s1)).filter((n) => n.sourceRecordId === q.id && n.notificationType === 'QUESTION_RESOLVED')).toHaveLength(1);
    expect(await refusal(svc.reopen(u.t2, q.id))).toBe(404);
    expect((await svc.reopen(u.t1, q.id)).status).toBe('IN_PROGRESS');
    expect(await refusal(svc.reopen(u.t1, q.id))).toBe(409); // not resolved any more
    await svc.resolve(u.s1, 'STUDENT', q.id);
    expect(await statusFor('S')).toBe('RESOLVED');
    // A student's follow-up to a resolved question reopens it.
    await svc.reply(u.s1, 'STUDENT', q.id, { message: 'One more thing.' });
    expect(await statusFor('S')).toBe('IN_PROGRESS');
    const thread = await svc.getForStudent(u.s1, q.id);
    expect(thread.messages.map((m) => m.from)).toEqual(['STUDENT', 'TUTOR', 'STUDENT', 'STUDENT']);
    const actions = (await prisma.$queryRawUnsafe<{ action: string }[]>(`select action from audit_logs where entity_id = $1::uuid order by created_at, id`, q.id)).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['STUDENT_QUESTION_CREATED', 'TUTOR_REPLY_CREATED', 'STUDENT_FOLLOWUP_CREATED', 'QUESTION_RESOLVED', 'QUESTION_REOPENED']));
  });

  it('does not duplicate a reply that arrives twice', async () => {
    const q = (await ask(u.s1, p.t1, { question: 'Double click' })).question;
    const one = await svc.reply(u.t1, 'TUTOR', q.id, { message: 'Same answer.' });
    const two = await svc.reply(u.t1, 'TUTOR', q.id, { message: 'Same answer.' });
    expect(two).toMatchObject({ deduplicated: true, messageId: one.messageId });
    expect((await svc.getForStudent(u.s1, q.id)).messages).toHaveLength(2);
    expect((await inbox(u.s1)).filter((n) => n.sourceRecordId === q.id)).toHaveLength(1);
  });

  it('stops new messages and hides the question from the tutor once the relationship ends', async () => {
    const lonely = await user('s5');
    const v = (await prisma.$queryRawUnsafe<{ id: string }[]>(`select id::text from course_versions where course_id = $1::uuid limit 1`, cA))[0].id;
    await exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN','ACTIVE')`, lonely, cA, v);
    const q = (await ask(lonely, p.t1, { question: 'Before withdrawal' })).question;
    await exec(`update student_course_enrolments set status = 'DROPPED' where student_id = $1::uuid`, lonely);
    expect(await refusal(svc.reply(lonely, 'STUDENT', q.id, { message: 'Hello?' }))).toBe(403);
    expect(await refusal(svc.reply(u.t1, 'TUTOR', q.id, { message: 'Hello?' }))).toBe(404);
    expect(await refusal(svc.getForTutor(u.t1, q.id))).toBe(404);
    expect((await svc.listForTutor(u.t1, { studentId: lonely })).total).toBe(0);
    expect((await svc.getForStudent(lonely, q.id)).question.id).toBe(q.id); // the student can still read their own history
  });

  it('keeps students of another institution out', async () => {
    const country = await id(`select id::text from countries limit 1`);
    const inst = (code: string) => id(`insert into institutions (name, code, institution_type, country_id) values ($1,$1,'SCHOOL',$2::uuid) returning id::text`, `${run}${code}`, country);
    const [i1, i2] = [await inst('i1'), await inst('i2')];
    await exec(`update courses set institution_id = $1::uuid where id = $2::uuid`, i1, cA);
    const s = await user('s6');
    await exec(`insert into student_profiles (user_id, student_code, institution_id) values ($1::uuid,$2,$3::uuid)`, s, `${run}-s6`, i2);
    const v = (await prisma.$queryRawUnsafe<{ id: string }[]>(`select id::text from course_versions where course_id = $1::uuid limit 1`, cA))[0].id;
    await exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN','ACTIVE')`, s, cA, v);
    expect((await svc.options(s)).subjects).toEqual([]);
    expect(await refusal(ask(s, p.t1))).toBe(403);
    await exec(`update student_profiles set institution_id = $1::uuid where user_id = $2::uuid`, i1, s);
    expect((await svc.options(s)).subjects).toHaveLength(1);
    await exec(`update courses set institution_id = null where id = $1::uuid`, cA);
  });

  it('carries a verified private attachment, hands out short-lived links only to the two participants, and refuses forgeries', async () => {
    const upload = async (who: string, body: Buffer, mime = 'image/png', name = 'my work.png') => {
      const init = await svc.initiateAttachment(who, { fileName: name, mimeType: mime, fileSize: body.length });
      expect(init.storageReference.startsWith(`ask-tutor/${who}/`)).toBe(true);
      const res = await fetch(init.upload.uploadUrl, { method: 'PUT', headers: init.upload.requiredHeaders, body: new Uint8Array(body) });
      expect(res.status).toBe(200);
      return { storageReference: init.storageReference, fileName: name, mimeType: mime, fileSize: body.length };
    };
    const good = await upload(u.s1, PNG);
    const q = (await ask(u.s1, p.t1, { question: 'See my working', attachments: [good] })).question;
    const detail = await svc.getForTutor(u.t1, q.id);
    const att = detail.messages[0].attachments[0];
    expect(att).toMatchObject({ fileName: 'my work.png', mimeType: 'image/png', fileSize: PNG.length });
    expect(JSON.stringify(detail)).not.toContain('ask-tutor/'); // the storage path never leaves the server
    const link = await svc.attachmentDownload(u.t1, 'TUTOR', att.id);
    const bytes = Buffer.from(await (await fetch(link.downloadUrl)).arrayBuffer());
    expect(bytes.equals(PNG)).toBe(true);
    expect((await svc.attachmentDownload(u.s1, 'STUDENT', att.id)).downloadUrl).toContain('token=');
    for (const [who, role] of [[u.t2, 'TUTOR'], [u.s3, 'STUDENT'], [u.s4, 'STUDENT'], [u.t3, 'TUTOR']] as const) {
      expect(await refusal(svc.attachmentDownload(who, role, att.id))).toBe(404);
    }
    // A reference to someone else's file, a file that was never uploaded, a wrong size and wrong contents are all refused.
    const theirs = await upload(u.s4, PNG);
    expect(await refusal(ask(u.s1, p.t1, { attachments: [theirs] }))).toBe(400);
    expect(await refusal(ask(u.s1, p.t1, { attachments: [{ ...good, storageReference: `ask-tutor/${u.s1}/never-uploaded.png` }] }))).toBe(400);
    expect(await refusal(ask(u.s1, p.t1, { attachments: [{ ...(await upload(u.s1, PNG)), fileSize: 5 }] }))).toBe(400);
    const fake = await upload(u.s1, Buffer.from('<html>not a png</html>'));
    expect(await refusal(ask(u.s1, p.t1, { attachments: [fake] }))).toBe(400);
    expect(storage.objects.has(`student-tutor-queries/${fake.storageReference}`)).toBe(false); // and it was deleted
    expect(await refusal(ask(u.s1, p.t1, { attachments: [{ ...good, storageReference: `ask-tutor/${u.s1}/../${u.s4}/x.png` }] }))).toBe(400);
    // The tutor may attach a worked solution to a reply.
    const solution = await upload(u.t1, PNG, 'image/png', 'solution.png');
    await svc.reply(u.t1, 'TUTOR', q.id, { message: 'Worked solution attached.', attachments: [solution] });
    expect((await svc.getForStudent(u.s1, q.id)).messages[1].attachments[0].fileName).toBe('solution.png');
  });

  it('says attachments are unavailable, rather than pretending, when storage is not configured', async () => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      expect(await refusal(svc.initiateAttachment(u.s1, { fileName: 'a.png', mimeType: 'image/png', fileSize: 10 }))).toBe(503);
      expect((await svc.options(u.s1)).attachments.enabled).toBe(false);
      expect((await ask(u.s1, p.t1, { question: 'Text still works' })).question.status).toBe('NEW');
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = key;
    }
  });

  it('limits how many questions one student can ask in a day', async () => {
    const heavy = await user('s7');
    const v = (await prisma.$queryRawUnsafe<{ id: string }[]>(`select id::text from course_versions where course_id = $1::uuid limit 1`, cA))[0].id;
    await exec(`insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN','ACTIVE')`, heavy, cA, v);
    await exec(`insert into tutor_enquiries (tutor_id, student_id, initiated_by_user_id, enquiry_category, initial_message)
                select $1::uuid, $2::uuid, $2::uuid, 'LEARNING_QUESTION', 'filler' from generate_series(1, 50)`, p.t1, heavy);
    expect(await refusal(ask(heavy, p.t1))).toBe(429);
  });
});
