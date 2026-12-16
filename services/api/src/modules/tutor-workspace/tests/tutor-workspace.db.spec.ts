/**
 * What a tutor is shown about a student is decided by database queries, so it is tested against a real database.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { PrismaService } from '../../../database/prisma.service';
import { PrismaLearningAnalyticsRepository } from '../../learning-analytics/learning-analytics.repository';
import { TutorWorkspaceService } from '../tutor-workspace.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('tutor workspace and student records (real database)', () => {
  let prisma: PrismaService;
  let analytics: PrismaLearningAnalyticsRepository;
  let workspace: TutorWorkspaceService;
  let tutor: string;
  let student: string;
  let mine: { id: string; lessons: string[] };
  let other: { id: string; lessons: string[] };
  const run = `ws-${Date.now().toString(36)}`;

  const id = async (sql: string, ...args: unknown[]) =>
    (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = (name: string) =>
    id(
      `insert into users (email, normalized_email, password_hash) values ($1,$1,'x') returning id::text`,
      `${run}-${name}@example.test`,
    );

  /** A published course with two required lessons and one record of every kind for the student. */
  const course = async (code: string, subjectId: string, done: number, percentage: number) => {
    const courseId = await id(
      `insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$1,$1,$2::uuid,'PUBLISHED',now()) returning id::text`,
      `${run}-${code}`,
      subjectId,
    );
    const version = await id(
      `insert into course_versions (course_id, version_number, status) values ($1::uuid,1,'PUBLISHED') returning id::text`,
      courseId,
    );
    const module = await id(
      `insert into course_modules (course_id, course_version_id, title, status) values ($1::uuid,$2::uuid,'M','PUBLISHED') returning id::text`,
      courseId,
      version,
    );
    const lessons: string[] = [];
    for (let i = 1; i <= 2; i++) {
      lessons.push(
        await id(
          `insert into course_lessons (module_id, title, lesson_type, sequence_number, status) values ($1::uuid,'L','TEXT',$2,'PUBLISHED') returning id::text`,
          module,
          i,
        ),
      );
    }
    await exec(
      `insert into student_course_enrolments (student_id, course_id, course_version_id, enrolment_source, status) values ($1::uuid,$2::uuid,$3::uuid,'ADMIN','ACTIVE')`,
      student,
      courseId,
      version,
    );
    await prisma.studentCourseProgress.create({
      data: { studentId: student, courseId, courseVersionId: version, totalRequiredLessons: 2, completedLessons: done },
    });
    for (const lessonId of lessons.slice(0, done)) {
      await prisma.studentLessonProgress.create({
        data: { studentId: student, lessonId, courseVersionId: version, lessonStatus: 'COMPLETED', watchedSeconds: 600 },
      });
    }
    await prisma.studentLearningEvent.create({
      data: { studentId: student, courseId, eventType: 'LESSON_COMPLETED', eventId: `${run}-${code}`, occurredAt: new Date() },
    });
    const assignment = await prisma.assignment.create({
      data: {
        courseId, title: code, instructions: 'x', assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 10,
        startAt: new Date('2026-01-01'), dueAt: new Date('2026-02-01'), status: 'PUBLISHED', createdBy: tutor,
      },
    });
    await prisma.assignmentSubmission.create({
      data: { assignmentId: assignment.id, studentId: student, submissionStatus: 'SUBMITTED', submittedAt: new Date() },
    });
    const exam = await prisma.examination.create({
      data: {
        courseId, subjectId, title: code, durationMinutes: 30, startAt: new Date('2026-01-01'),
        endAt: new Date('2026-01-02'), status: 'PUBLISHED', createdBy: tutor,
      },
    });
    const attempt = await prisma.examinationAttempt.create({
      data: { examinationId: exam.id, studentId: student, serverDeadlineAt: new Date('2026-01-01T01:00:00Z'), submittedAt: new Date() },
    });
    await prisma.examinationResult.create({
      data: {
        attemptId: attempt.id, studentId: student, totalMarks: 100, marksObtained: percentage, percentage,
        passStatus: 'PASS', publishedAt: new Date(),
      },
    });
    return { id: courseId, lessons };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    analytics = new PrismaLearningAnalyticsRepository(prisma);
    workspace = new TutorWorkspaceService(prisma);
    tutor = await user('tutor');
    student = await user('student');
    await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,'Asha','Rao')`, student);
    const profile = await id(`insert into tutor_profiles (user_id) values ($1::uuid) returning id::text`, tutor);
    const subjectId = await id(
      `insert into subjects (code, name, subject_category, updated_at) values ($1,'Workspace test','GENERAL',now()) returning id::text`,
      run,
    );
    mine = await course('mine', subjectId, 1, 80);
    other = await course('other', subjectId, 2, 20);
    await exec(
      `insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id)
       select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`,
      profile,
      subjectId,
      mine.id,
    );
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('lists the tutor’s own courses with their enrolment count, and no other', async () => {
    expect(await workspace.courses(tutor)).toEqual([expect.objectContaining({ courseId: mine.id, enrolledCount: 1 })]);
  });

  it('lists a student once per course of this tutor, with name and progress and no contact details', async () => {
    const rows = await workspace.students(tutor);
    expect(rows).toEqual([
      expect.objectContaining({
        studentId: student, name: 'Asha Rao', courseId: mine.id,
        completedLessons: 1, totalLessons: 2, completionStatus: 'IN_PROGRESS',
      }),
    ]);
    expect(Object.keys(rows[0]).join()).not.toMatch(/email|phone|mobile|birth/i);
  });

  it('gives a user with no tutor profile nothing', async () => {
    expect(await workspace.courses(student)).toEqual([]);
    expect(await workspace.students(student)).toEqual([]);
  });

  it('keeps every kind of student record inside the tutor’s courses', async () => {
    const scoped = await analytics.getStudentSourceData(student, await analytics.listCourseIdsForTutor(tutor));
    expect(scoped).toMatchObject({ enrolledCoursesCount: 1, totalRequiredLessons: 2, completedRequiredLessons: 1, validatedLearningMinutes: 10 });
    expect(scoped.assignments).toHaveLength(1);
    expect(scoped.examinations.map((e) => e.percentage)).toEqual([80]);

    // Without a course list (the student themself, or an administrator) both courses are there.
    const whole = await analytics.getStudentSourceData(student);
    expect(whole).toMatchObject({ enrolledCoursesCount: 2, completedRequiredLessons: 3, validatedLearningMinutes: 30 });
    expect(whole.assignments).toHaveLength(2);
    expect(whole.examinations).toHaveLength(2);
  });

  it('reads many students at once and gets exactly what reading them one by one gives (EDU-PERF-001)', async () => {
    const idle = await user('idle');
    const ofTutor = await analytics.listCourseIdsForTutor(tutor);
    for (const scope of [ofTutor, undefined, []]) {
      const many = await analytics.getStudentSourceDataMany([student, idle], scope);
      for (const who of [student, idle]) expect(many.get(who)).toEqual(await analytics.getStudentSourceData(who, scope));
    }
    expect(await analytics.getStudentSourceDataMany([], undefined)).toEqual(new Map());
  });

  it('lists the learners of every course in one call, matching one-by-one reads (EDU-PERF-001)', async () => {
    const byCourse = await analytics.listStudentIdsByCourse([mine.id, other.id]);
    expect(byCourse.get(mine.id)).toEqual(await analytics.listStudentIdsForCourse(mine.id));
    expect(byCourse.get(other.id)).toEqual(await analytics.listStudentIdsForCourse(other.id));
  });

  it('returns nothing for a tutor who has no courses', async () => {
    const none = await analytics.getStudentSourceData(student, []);
    expect(none).toMatchObject({ enrolledCoursesCount: 0, assignments: [], examinations: [], validatedLearningMinutes: 0 });
  });
});
