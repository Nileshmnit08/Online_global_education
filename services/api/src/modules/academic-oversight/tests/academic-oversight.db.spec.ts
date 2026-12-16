/**
 * The administrator's academic views are database queries, so they are tested against a real database.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { PrismaService } from '../../../database/prisma.service';
import { AcademicOversightService } from '../academic-oversight.service';
import { tutorCourseIds } from '../../learning-content/tutor-course-access';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('academic oversight (real database)', () => {
  let prisma: PrismaService;
  let service: AcademicOversightService;
  let student: string;
  let tutor: string;
  let courseId: string;
  let enrolmentId: string;
  const run = `ov${Date.now().toString(36)}`;

  const id = async (sql: string, ...args: unknown[]) =>
    (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);

  const user = async (name: string, first: string, role: string) => {
    const userId = await id(
      `insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`,
      `${run}-${name}@example.test`,
    );
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,$3)`, userId, first, run);
    await exec(
      `insert into roles (code, name) values ($1,$1) on conflict (code) do nothing`,
      role,
    );
    await exec(`insert into user_roles (user_id, role_id) select $1::uuid, id from roles where code=$2`, userId, role);
    return userId;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    service = new AcademicOversightService(prisma);
    student = await user('student', 'Asha', 'STUDENT');
    tutor = await user('tutor', 'Meera', 'TUTOR');
    const profile = await id(`insert into tutor_profiles (user_id) values ($1::uuid) returning id::text`, tutor);
    const subjectId = await id(
      `insert into subjects (code, name, subject_category, updated_at) values ($1,'Oversight','GENERAL',now()) returning id::text`,
      run,
    );
    courseId = await id(
      `insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$2,$1,$3::uuid,'PUBLISHED',now()) returning id::text`,
      run,
      `Course ${run}`,
      subjectId,
    );
    await exec(
      `insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id)
       select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`,
      profile,
      subjectId,
      courseId,
    );
    // An earlier, dropped enrolment and the current one: history must show both.
    await exec(
      `insert into student_course_enrolments (student_id, course_id, enrolment_source, status, created_at) values ($1::uuid,$2::uuid,'DIRECT','DROPPED', now() - interval '1 day')`,
      student,
      courseId,
    );
    enrolmentId = await id(
      `insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','ACTIVE') returning id::text`,
      student,
      courseId,
    );
    await prisma.studentCourseProgress.create({
      data: { studentId: student, courseId, totalRequiredLessons: 4, completedLessons: 1, progressPercentage: 25, courseStatus: 'IN_PROGRESS' },
    });

    const assignment = await prisma.assignment.create({
      data: {
        courseId, title: 'Essay', instructions: 'x', assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 10,
        startAt: new Date('2026-01-01'), dueAt: new Date('2026-02-01'), status: 'PUBLISHED', createdBy: tutor,
      },
    });
    const submission = await prisma.assignmentSubmission.create({
      data: { assignmentId: assignment.id, studentId: student, submissionStatus: 'SUBMITTED', submittedAt: new Date() },
    });
    await prisma.assignmentEvaluation.create({
      data: {
        submissionId: submission.id, evaluatorId: tutor, marksObtained: 7, maximumMarks: 10, percentage: 70,
        evaluationStatus: 'DRAFT', privateNotes: 'SECRET-NOTE',
      },
    });

    const exam = async (title: string, resultStatus: string, publishedAt: Date | null, marks: number) => {
      const e = await prisma.examination.create({
        data: { courseId, subjectId, title, durationMinutes: 30, startAt: new Date('2026-01-01'), endAt: new Date('2026-01-02'), status: 'PUBLISHED', createdBy: tutor },
      });
      const attempt = await prisma.examinationAttempt.create({
        data: { examinationId: e.id, studentId: student, attemptStatus: 'SUBMITTED', resultStatus, serverDeadlineAt: new Date('2026-01-01T01:00:00Z'), submittedAt: new Date() },
      });
      await prisma.examinationResult.create({
        data: { attemptId: attempt.id, studentId: student, totalMarks: 100, marksObtained: marks, percentage: marks, passStatus: 'PASS', publishedAt },
      });
    };
    await exam('Released', 'PUBLISHED', new Date(), 81);
    await exam('Held', 'HELD', null, 37);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('finds a student by name or email, and filters by enrolment status', async () => {
    for (const search of [`asha ${run}`, `${run}-student@`]) {
      const found = await service.students({ search });
      expect(found.items).toEqual([expect.objectContaining({ id: student, enrolledCourses: 1, completedCourses: 0 })]);
    }
    expect((await service.students({ search: run, enrolmentStatus: 'COMPLETED' })).total).toBe(0);
    expect((await service.students({ search: run, enrolmentStatus: 'DROPPED' })).total).toBe(1);
  });

  it('shows marks only for released work, and never private notes, answers or password data', async () => {
    const detail = await service.student(student);
    expect(detail.assignments).toEqual([expect.objectContaining({ state: 'EVALUATED_NOT_RELEASED', marks: null })]);
    const exams = Object.fromEntries(detail.examinations.map((e) => [e.title, e]));
    expect(exams.Released).toMatchObject({ state: 'RELEASED', marks: 81, passStatus: 'PASS' });
    expect(exams.Held).toMatchObject({ state: 'EVALUATED_NOT_RELEASED', marks: null, percentage: null, passStatus: null });
    expect(JSON.stringify(detail)).not.toMatch(/SECRET-NOTE|password|writtenAnswer|correct/i);
  });

  it('does not treat a tutor as a student, or a student as a tutor', async () => {
    await expect(service.student(tutor)).rejects.toThrow('Student not found.');
    await expect(service.tutor(student)).rejects.toThrow('Tutor not found.');
  });

  it('shows a tutor’s courses with how they were assigned', async () => {
    const detail = await service.tutor(tutor);
    expect(detail.courses).toEqual([expect.objectContaining({ courseId, enrolled: 1, assignedThrough: 'DIRECT' })]);
  });

  it('lists a course’s tutors, leaving out an ended group assignment', async () => {
    const former = await user('former', 'Gone', 'TUTOR');
    await exec(`insert into tutor_profiles (user_id) values ($1::uuid)`, former);
    const group = await id(
      `insert into academic_groups (group_code, group_name, group_type, status, course_id) values ($1,'G','BATCH','ACTIVE',$2::uuid) returning id::text`,
      `G-${run}`,
      courseId,
    );
    await exec(
      `insert into group_instructors (group_id, instructor_id, assigned_from, assigned_to, status) values ($1::uuid,$2::uuid,'2020-01-01','2021-01-01','ACTIVE')`,
      group,
      former,
    );
    expect((await service.courseTutors(courseId)).tutors).toEqual([expect.objectContaining({ userId: tutor, assignedThrough: 'DIRECT' })]);
  });

  it('lists tutors with course and distinct-student counts that match the course-access rule', async () => {
    const found = await service.tutors({ search: run });
    const row = found.items.find((i) => i.id === tutor)!;
    expect(row).toBeDefined();
    // One course by expertise; the student has a dropped and an active enrolment but is counted once.
    expect(row.courses).toBe((await tutorCourseIds(prisma, tutor)).length);
    expect(row.courses).toBe(1);
    expect(row.students).toBe(1);
    // A person who is only a student never appears among tutors.
    expect(found.items.some((i) => i.id === student)).toBe(false);
    // Paging is applied on the server.
    expect((await service.tutors({ search: run, limit: 1, page: 1 })).items.length).toBeLessThanOrEqual(1);
  });

  it('lists enrolments with progress, searchable by student or course, with their history', async () => {
    for (const search of [`asha ${run}`, `Course ${run}`]) {
      const found = await service.enrolments({ search, status: 'ACTIVE' });
      expect(found.items).toEqual([expect.objectContaining({ id: enrolmentId, progressPercentage: 25, completionStatus: 'IN_PROGRESS' })]);
    }
    const history = await service.enrolmentHistory(enrolmentId);
    expect(history.enrolments.map((e) => e.status)).toEqual(['DROPPED', 'ACTIVE']);
  });

  it('counts performance without exposing anyone’s marks', async () => {
    const item = (await service.performance()).items.find((i) => i.courseId === courseId)!;
    expect(item).toMatchObject({
      enrolled: 1,
      completionRate: 0,
      averageProgress: 25,
      assignments: { submitted: 1, evaluatedNotReleased: 1, released: 0 },
      examinations: { participants: 1, evaluatedNotReleased: 1, released: 1, passRate: 100 },
    });
  });

  it('counts the dashboard from stored records', async () => {
    const summary = await service.summary();
    expect(summary.students).toBeGreaterThanOrEqual(1);
    expect(summary.activeEnrolments).toBeGreaterThanOrEqual(1);
    expect(summary.recentRegistrations.length).toBeGreaterThan(0);
  });
});
