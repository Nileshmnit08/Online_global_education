/**
 * Migration 0031 and the certificate service against a real database built from infra/database/migrations.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL.
 */
import { execFileSync } from 'child_process';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { CertificatesService } from '../certificates.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}
const migration = join(__dirname, '../../../../../../infra/database/migrations/0031_certificates.sql');

(url ? describe : describe.skip)('certificates (real database)', () => {
  let prisma: PrismaService;
  let service: CertificatesService;
  let admin: string;

  const user = async (name?: string) => {
    const email = `cert-${randomUUID()}@example.test`;
    const { id } = await prisma.user.create({ data: { email, normalizedEmail: email, passwordHash: 'x' } });
    if (name) await prisma.userProfile.create({ data: { userId: id, firstName: name, lastName: 'Learner' } });
    return id;
  };

  /** A published course with one required lesson, one examination and the rule switched on. */
  const course = async () => {
    const c = await prisma.course.create({ data: { title: 'Certified Algebra', slug: `cert-${randomUUID()}` } });
    const v = await prisma.courseVersion.create({ data: { courseId: c.id, versionNumber: 1, status: 'PUBLISHED' } });
    const m = await prisma.courseModule.create({ data: { courseId: c.id, courseVersionId: v.id, title: 'One', sequenceNumber: 1 } as never });
    const lesson = await prisma.courseLesson.create({
      data: { moduleId: m.id, title: 'Read', lessonType: 'TEXT', sequenceNumber: 1, createdBy: admin, isMandatory: true },
    });
    const exam = await prisma.examination.create({
      data: {
        courseId: c.id, title: 'Final', durationMinutes: 30, status: 'RESULTS_PUBLISHED', createdBy: admin,
        startAt: new Date(Date.now() - 7200_000), endAt: new Date(Date.now() - 3600_000),
      },
    });
    await service.saveRule(c.id, admin, { isEnabled: true, requiredExaminationIds: [exam.id], requiredAssignmentIds: [] });
    return { id: c.id, lessonId: lesson.id, examId: exam.id };
  };

  const enrol = (studentId: string, courseId: string) =>
    prisma.studentCourseEnrolment.create({ data: { studentId, courseId, status: 'ACTIVE', enrolmentSource: 'DIRECT' } });
  const finishLesson = (studentId: string, lessonId: string) =>
    prisma.studentLessonProgress.create({ data: { studentId, lessonId, lessonStatus: 'COMPLETED', completedAt: new Date() } });
  const sit = async (studentId: string, examId: string, passStatus: 'PASS' | 'FAIL', released: boolean, resultStatus = 'PUBLISHED') => {
    const attempt = await prisma.examinationAttempt.create({
      data: { examinationId: examId, studentId, serverDeadlineAt: new Date(), resultStatus },
    });
    await prisma.examinationResult.create({
      data: {
        attemptId: attempt.id, studentId, totalMarks: 10, marksObtained: passStatus === 'PASS' ? 8 : 2,
        percentage: passStatus === 'PASS' ? 80 : 20, passStatus, publishedAt: released ? new Date() : null,
      },
    });
  };
  const ready = async (name = 'Asha') => {
    const c = await course();
    const studentId = await user(name);
    await enrol(studentId, c.id);
    await finishLesson(studentId, c.lessonId);
    return { studentId, course: c };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    service = new CertificatesService(prisma, new ConfigService({ PUBLIC_WEB_URL: 'https://example.test/' }));
    admin = await user('Admin');
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('can be migrated again without error', () => {
    expect(() =>
      execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'execute', '--url', url!, '--file', migration], { stdio: 'pipe' }),
    ).not.toThrow();
  }, 60_000);

  it('hides the three tables from a role that is not the owner', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    await service.claim(studentId, c.id);
    const role = `cert_reader_${Date.now()}`;
    await prisma.$executeRawUnsafe(`create role ${role} nologin`);
    await prisma.$executeRawUnsafe(`grant usage on schema public to ${role}`);
    await prisma.$executeRawUnsafe(`grant select on certificates, certificate_events, course_certificate_rules to ${role}`);
    try {
      for (const table of ['certificates', 'certificate_events', 'course_certificate_rules']) {
        const [, rows] = await prisma.$transaction([
          prisma.$executeRawUnsafe(`set local role ${role}`),
          prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int n from ${table}`),
        ]);
        expect(rows[0].n).toBe(0);
      }
    } finally {
      await prisma.$executeRawUnsafe(`revoke all on certificates, certificate_events, course_certificate_rules from ${role}`);
      await prisma.$executeRawUnsafe(`revoke usage on schema public from ${role}`);
      await prisma.$executeRawUnsafe(`drop role ${role}`);
    }
  });

  it('issues to an eligible student, once, however many times it is asked', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);

    const claims = await Promise.all(Array.from({ length: 5 }, () => service.claim(studentId, c.id)));
    expect(new Set(claims.map((x) => x.id)).size).toBe(1);
    expect(claims[0]).toMatchObject({ recipientName: 'Asha Learner', courseTitle: 'Certified Algebra', status: 'ISSUED' });
    expect(claims[0].certificateNumber).toMatch(/^OGE-[0-9A-F]{32}$/);
    expect(await prisma.certificate.count({ where: { studentId, courseId: c.id } })).toBe(1);
    expect(await prisma.certificateEvent.count({ where: { certificateId: claims[0].id } })).toBe(1);

    const overview = await service.overview(studentId);
    expect(overview.certificates).toHaveLength(1);
    expect(overview.courses).toHaveLength(0);
  });

  it.each<[string, 'PASS' | 'FAIL' | null, boolean, string]>([
    ['has not sat the examination', null, false, 'PUBLISHED'],
    ['failed', 'FAIL', true, 'PUBLISHED'],
    ['passed but the result is unreleased', 'PASS', false, 'EVALUATED'],
    ['passed but the result is held', 'PASS', true, 'HELD'],
  ])('refuses a student who %s', async (_, passStatus, released, resultStatus) => {
    const { studentId, course: c } = await ready();
    if (passStatus) await sit(studentId, c.examId, passStatus, released, resultStatus);
    await expect(service.claim(studentId, c.id)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.certificate.count({ where: { studentId } })).toBe(0);
    expect((await service.achievements(studentId)).examinationsPassed).toHaveLength(0);
  });

  it('refuses a pass without the lessons, or without enrolment', async () => {
    const c = await course();
    const noLessons = await user('Ben');
    await enrol(noLessons, c.id);
    await sit(noLessons, c.examId, 'PASS', true);
    await expect(service.claim(noLessons, c.id)).rejects.toMatchObject({ status: 403 });

    const notEnrolled = await user('Cal');
    await finishLesson(notEnrolled, c.lessonId);
    await sit(notEnrolled, c.examId, 'PASS', true);
    await expect(service.claim(notEnrolled, c.id)).rejects.toMatchObject({ status: 403 });
  });

  it('judges a required assignment by its released marks', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    const assignment = await prisma.assignment.create({
      data: {
        courseId: c.id, title: 'Project', assignmentType: 'ESSAY', maximumMarks: 10, passingMarks: 5, status: 'PUBLISHED',
        startAt: new Date(Date.now() - 7200_000), dueAt: new Date(Date.now() + 3600_000), createdBy: admin,
      },
    });
    await service.saveRule(c.id, admin, { isEnabled: true, requiredExaminationIds: [c.examId], requiredAssignmentIds: [assignment.id] });
    const submission = await prisma.assignmentSubmission.create({ data: { assignmentId: assignment.id, studentId } });
    // One evaluation per submission; re-grading changes it.
    const evaluate = async (marks: number, publishedAt: Date | null) => {
      const data = { evaluatorId: admin, marksObtained: marks, maximumMarks: 10, percentage: marks * 10, publishedAt };
      const existing = await prisma.assignmentEvaluation.findFirst({ where: { submissionId: submission.id } });
      return existing
        ? prisma.assignmentEvaluation.update({ where: { id: existing.id }, data })
        : prisma.assignmentEvaluation.create({ data: { submissionId: submission.id, ...data } });
    };

    await expect(service.claim(studentId, c.id)).rejects.toMatchObject({ status: 403 });
    await evaluate(9, null);
    await expect(service.claim(studentId, c.id)).rejects.toMatchObject({ status: 403 });
    await evaluate(4, new Date(Date.now() - 1000));
    await expect(service.claim(studentId, c.id)).rejects.toMatchObject({ status: 403 });
    await evaluate(7, new Date());
    await expect(service.claim(studentId, c.id)).resolves.toMatchObject({ status: 'ISSUED' });
  });

  it('keeps each student to their own certificates', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    const mine = await service.claim(studentId, c.id);
    const other = await user('Dee');

    await expect(service.getOwn(other, mine.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.downloadOwn(other, mine.id)).rejects.toMatchObject({ status: 404 });
    expect((await service.overview(other)).certificates).toHaveLength(0);
    expect((await service.downloadOwn(studentId, mine.id)).pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('keeps the printed name when the profile changes later', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    const mine = await service.claim(studentId, c.id);
    await prisma.userProfile.update({ where: { userId: studentId }, data: { firstName: 'Someone' } });
    expect((await service.getOwn(studentId, mine.id)).recipientName).toBe('Asha Learner');
  });

  it('verifies with minimal details, and shows a revoked certificate as invalid', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    const mine = await service.claim(studentId, c.id);

    const valid = await service.verify(` ${mine.certificateNumber.toLowerCase()} `);
    expect(valid.status).toBe('VALID');
    expect(Object.keys(valid).sort()).toEqual(
      ['certificateNumber', 'completedAt', 'courseTitle', 'issuedAt', 'issuerName', 'recipientName', 'status'],
    );

    await service.revoke(mine.id, admin, 'Name was not the student’s own');
    expect((await service.verify(mine.certificateNumber)).status).toBe('REVOKED');
    await expect(service.downloadOwn(studentId, mine.id)).rejects.toMatchObject({ status: 409 });
    await expect(service.claim(studentId, c.id)).rejects.toMatchObject({ status: 409 });
    await expect(service.revoke(mine.id, admin, 'Again')).rejects.toMatchObject({ status: 409 });
    await expect(service.verify('OGE-NOPE')).rejects.toMatchObject({ status: 404 });

    const detail = await service.detail(mine.id);
    expect(detail.events.map((e) => e.eventType)).toEqual(['ISSUED', 'REVOKED']);
    expect(detail.events[1]).toMatchObject({ actorUserId: admin, actorName: 'Admin Learner' });
    expect(detail.events[1].createdAt).toBeInstanceOf(Date);
    expect((await service.list({ courseId: c.id })).map((x) => x.id)).toEqual([mine.id]);
    expect(await service.list({ courseId: randomUUID() })).toHaveLength(0);
    expect((await service.list({ search: mine.certificateNumber, status: 'REVOKED' }))).toHaveLength(1);
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: studentId } });
    expect((await service.list({ search: email! })).map((x) => x.id)).toEqual([mine.id]);
  });

  it('counts achievements from released records', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    await service.claim(studentId, c.id);
    const result = await service.achievements(studentId);
    expect(result).toMatchObject({ certificatesEarned: 1, lessonsCompleted: 1 });
    expect(result.examinationsPassed).toEqual([expect.objectContaining({ title: 'Final', percentage: 80 })]);
  });

  it('refuses rules that would certify on lessons alone or borrow another course’s examination', async () => {
    const one = await course();
    const two = await course();
    const save = (requiredExaminationIds: string[]) =>
      service.saveRule(one.id, admin, { isEnabled: true, requiredExaminationIds, requiredAssignmentIds: [] });
    await expect(save([])).rejects.toMatchObject({ status: 400 });
    await expect(save([two.examId])).rejects.toMatchObject({ status: 400 });
  });

  it('enforces one certificate per course and a complete revocation in the database itself', async () => {
    const { studentId, course: c } = await ready();
    await sit(studentId, c.examId, 'PASS', true);
    const mine = await service.claim(studentId, c.id);
    await expect(
      prisma.certificate.create({
        data: { certificateNumber: `OGE-${randomUUID()}`.slice(0, 40), studentId, courseId: c.id, recipientName: 'x', courseTitle: 'x', issuerName: 'x', completedAt: new Date() },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(prisma.certificate.update({ where: { id: mine.id }, data: { status: 'REVOKED' } })).rejects.toThrow(/ck_certificate_revocation/);
    await expect(prisma.user.delete({ where: { id: studentId } })).rejects.toThrow();
  });
});
