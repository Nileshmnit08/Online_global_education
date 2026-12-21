import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import {
  AnalyticsCalculationRunRecord,
  AnalyticsRecommendationItem,
  LearningAnalyticsRepository,
  StudentAnalyticsSourceData,
  StudentOverviewAggregate,
} from './interfaces/learning-analytics.interfaces';

/** What the figures of one student are built from. */
interface SourceRows {
  courseProgress: { courseId: string; totalRequiredLessons: number; completedLessons: number }[];
  lessonProgress: { lessonId: string; watchedSeconds: number }[];
  submissions: Prisma.AssignmentSubmissionGetPayload<{ include: { assignment: true; evaluations: true } }>[];
  examResults: Prisma.ExaminationResultGetPayload<{ include: { attempt: { include: { examination: true } } } }>[];
  learningEvents: { occurredAt: Date }[];
  setWork: { id: string; status: string; dueAt: Date; courseId: string }[];
}

/**
 * Which subject each course teaches, which course each lesson belongs to, and what each subject is called.
 * A course with no subject set is absent from `courseSubject`.
 */
export interface SubjectLookup {
  courseSubject: Map<string, string>;
  lessonCourse: Map<string, string>;
  subjectName: Map<string, string>;
}

/**
 * The per-subject rows of one student, from the same rows the overview counts: lessons from course progress,
 * minutes from lesson progress, all through the subject of the course they belong to. A subject is listed once the
 * student has progress, set work or a published result in it. Nothing is estimated: a course with no subject is not
 * spread over subjects, it is counted in `coursesWithoutSubject`.
 */
export function subjectBreakdownOf(
  rows: Pick<SourceRows, 'courseProgress' | 'lessonProgress'>,
  assessed: { subjectIds: Array<string | null> },
  lookup: SubjectLookup,
): { subjectBreakdown: StudentAnalyticsSourceData['subjectBreakdown']; coursesWithoutSubject: number } {
  const by = new Map<string, { completedLessons: number; totalRequiredLessons: number; watchedSeconds: number }>();
  const entry = (subjectId: string) =>
    by.get(subjectId) ?? by.set(subjectId, { completedLessons: 0, totalRequiredLessons: 0, watchedSeconds: 0 }).get(subjectId)!;
  const without = new Set<string>();
  for (const c of rows.courseProgress) {
    const subjectId = lookup.courseSubject.get(c.courseId);
    if (!subjectId) { without.add(c.courseId); continue; }
    const e = entry(subjectId);
    e.completedLessons += c.completedLessons;
    e.totalRequiredLessons += c.totalRequiredLessons;
  }
  for (const l of rows.lessonProgress) {
    const courseId = lookup.lessonCourse.get(l.lessonId);
    const subjectId = courseId && lookup.courseSubject.get(courseId);
    if (subjectId) entry(subjectId).watchedSeconds += l.watchedSeconds;
  }
  for (const subjectId of assessed.subjectIds) if (subjectId) entry(subjectId);
  const subjectBreakdown = [...by.entries()]
    .filter(([subjectId]) => lookup.subjectName.has(subjectId))
    .map(([subjectId, e]) => ({
      subjectId,
      subjectName: lookup.subjectName.get(subjectId)!,
      completedLessons: e.completedLessons,
      totalRequiredLessons: e.totalRequiredLessons,
      learningMinutes: Math.round(e.watchedSeconds / 60),
    }))
    .sort((a, b) => a.subjectName.localeCompare(b.subjectName) || a.subjectId.localeCompare(b.subjectId));
  return { subjectBreakdown, coursesWithoutSubject: without.size };
}

@Injectable()
export class PrismaLearningAnalyticsRepository implements LearningAnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  listCourseIdsForTutor(tutorUserId: string): Promise<string[]> {
    return tutorCourseIds(this.prisma, tutorUserId);
  }

  async getStudentSourceData(studentId: string, courseIds?: string[]): Promise<StudentAnalyticsSourceData> {
    const inCourses = courseIds && { in: courseIds };
    const lessonIds = courseIds
      ? (await this.prisma.courseLesson.findMany({ where: { module: { courseId: inCourses } }, select: { id: true } })).map((l) => l.id)
      : undefined;
    const [courseProgress, lessonProgress, submissions, examResults, learningEvents, setWork] =
      await Promise.all([
        this.prisma.studentCourseProgress.findMany({ where: { studentId, courseId: inCourses } }),
        this.prisma.studentLessonProgress.findMany({ where: { studentId, lessonId: lessonIds && { in: lessonIds } } }),
        this.prisma.assignmentSubmission.findMany({
          where: { studentId, assignment: courseIds && { courseId: inCourses } },
          include: {
            assignment: true,
            evaluations: { where: { evaluationStatus: 'PUBLISHED' } },
          },
          orderBy: { attemptNumber: 'desc' },
        }),
        this.prisma.examinationResult.findMany({
          where: { studentId, publishedAt: { not: null }, attempt: courseIds && { examination: { courseId: inCourses } } },
          include: {
            attempt: { include: { examination: true } },
          },
        }),
        this.prisma.studentLearningEvent.findMany({
          where: { studentId, courseId: inCourses },
          orderBy: { occurredAt: 'desc' },
          take: 500,
        }),
        this.listAssignmentsSetForStudent(studentId, courseIds),
      ]);

    const rows = { courseProgress, lessonProgress, submissions, examResults, learningEvents, setWork };
    return this.build(rows, await this.subjectLookup([rows]));
  }

  /**
   * The same figures as `getStudentSourceData`, for many students, in a fixed number of queries. A tutor's
   * student list used to run about eleven queries per student at once, which on a remote database took
   * longer than the connection pool would wait. Each student's rows are exactly what the per-student
   * queries would have returned, so both go through `build`.
   */
  async getStudentSourceDataMany(studentIds: string[], courseIds?: string[]): Promise<Map<string, StudentAnalyticsSourceData>> {
    const result = new Map<string, StudentAnalyticsSourceData>();
    if (studentIds.length === 0) return result;
    const inCourses = courseIds && { in: courseIds };
    const inStudents = { in: studentIds };
    const lessonIds = courseIds
      ? (await this.prisma.courseLesson.findMany({ where: { module: { courseId: inCourses } }, select: { id: true } })).map((l) => l.id)
      : undefined;
    const [courseProgress, lessonProgress, submissions, examResults, events, enrolments, memberships, classAssignments] = await Promise.all([
      this.prisma.studentCourseProgress.findMany({ where: { studentId: inStudents, courseId: inCourses } }),
      this.prisma.studentLessonProgress.findMany({
        where: { studentId: inStudents, lessonId: lessonIds && { in: lessonIds } },
        select: { studentId: true, lessonId: true, watchedSeconds: true },
      }),
      this.prisma.assignmentSubmission.findMany({
        where: { studentId: inStudents, assignment: courseIds && { courseId: inCourses } },
        include: { assignment: true, evaluations: { where: { evaluationStatus: 'PUBLISHED' } } },
        orderBy: { attemptNumber: 'desc' },
      }),
      this.prisma.examinationResult.findMany({
        where: { studentId: inStudents, publishedAt: { not: null }, attempt: courseIds && { examination: { courseId: inCourses } } },
        include: { attempt: { include: { examination: true } } },
      }),
      // The newest 500 events of each student, as the per-student query takes.
      this.prisma.$queryRaw<{ student_id: string; occurred_at: Date }[]>(Prisma.sql`
        select student_id::text as student_id, occurred_at from (
          select student_id, occurred_at, row_number() over (partition by student_id order by occurred_at desc) as rn
          from student_learning_events
          where student_id = any(${studentIds}::uuid[]) ${courseIds ? Prisma.sql`and course_id = any(${courseIds}::uuid[])` : Prisma.empty}
        ) ranked where rn <= 500 order by student_id, occurred_at desc`),
      this.prisma.studentCourseEnrolment.findMany({
        where: { studentId: inStudents, status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] } },
        select: { studentId: true, courseId: true },
      }),
      this.prisma.academicGroupMembership.findMany({ where: { studentId: inStudents, status: 'ACTIVE' }, select: { studentId: true, groupId: true } }),
      this.prisma.studentClassAssignment.findMany({
        where: { studentEnrolment: { studentId: inStudents }, status: 'ACTIVE' },
        select: { classId: true, studentEnrolment: { select: { studentId: true } } },
      }),
    ]);

    // Work set for each student, by the same targeting `listAssignmentsSetForStudent` applies.
    const enrolledBy = new Map<string, Set<string>>();
    for (const e of enrolments) {
      if (courseIds && !courseIds.includes(e.courseId)) continue;
      (enrolledBy.get(e.studentId) ?? enrolledBy.set(e.studentId, new Set()).get(e.studentId)!).add(e.courseId);
    }
    const groupsBy = new Map<string, Set<string>>();
    const addGroup = (studentId: string, id: string) => (groupsBy.get(studentId) ?? groupsBy.set(studentId, new Set()).get(studentId)!).add(id);
    for (const m of memberships) addGroup(m.studentId, m.groupId);
    for (const c of classAssignments) addGroup(c.studentEnrolment.studentId, c.classId);
    const allEnrolled = [...new Set([...enrolledBy.values()].flatMap((s) => [...s]))];
    const candidates = allEnrolled.length === 0 ? [] : await this.prisma.assignment.findMany({
      where: { status: 'PUBLISHED', courseId: { in: allEnrolled }, targets: { some: {} } },
      select: { id: true, status: true, dueAt: true, courseId: true, targets: { select: { targetType: true, targetId: true } } },
    });

    const group = <T extends { studentId: string }>(rows: T[]) => {
      const by = new Map<string, T[]>();
      for (const r of rows) (by.get(r.studentId) ?? by.set(r.studentId, []).get(r.studentId)!).push(r);
      return by;
    };
    const progressBy = group(courseProgress), lessonsBy = group(lessonProgress), subsBy = group(submissions), examsBy = group(examResults);
    const eventsBy = new Map<string, { occurredAt: Date }[]>();
    for (const r of events) (eventsBy.get(r.student_id) ?? eventsBy.set(r.student_id, []).get(r.student_id)!).push({ occurredAt: r.occurred_at });

    const perStudent = new Map<string, SourceRows>();
    for (const studentId of studentIds) {
      const enrolled = enrolledBy.get(studentId) ?? new Set<string>();
      const groups = groupsBy.get(studentId) ?? new Set<string>();
      const setWork = candidates
        .filter((a) => enrolled.has(a.courseId) && a.targets.some((t) =>
          (t.targetType === 'STUDENT' && t.targetId === studentId)
          || (t.targetType === 'COURSE_ENROLMENT' && enrolled.has(t.targetId))
          || ((t.targetType === 'ACADEMIC_GROUP' || t.targetType === 'CLASS') && groups.has(t.targetId))))
        .map((a) => ({ id: a.id, status: a.status, dueAt: a.dueAt, courseId: a.courseId }));
      perStudent.set(studentId, {
        courseProgress: progressBy.get(studentId) ?? [],
        lessonProgress: lessonsBy.get(studentId) ?? [],
        submissions: subsBy.get(studentId) ?? [],
        examResults: examsBy.get(studentId) ?? [],
        learningEvents: eventsBy.get(studentId) ?? [],
        setWork,
      });
    }
    // One subject lookup for every student, so the query count stays fixed however many students there are.
    const lookup = await this.subjectLookup([...perStudent.values()]);
    for (const [studentId, rows] of perStudent) result.set(studentId, this.build(rows, lookup));
    return result;
  }

  /** The subject of every course, and the course of every lesson, that these rows mention. Three statements at most. */
  private async subjectLookup(all: SourceRows[]): Promise<SubjectLookup> {
    const lessonIds = new Set<string>(), courseIds = new Set<string>(), examSubjects = new Set<string>();
    for (const r of all) {
      for (const c of r.courseProgress) courseIds.add(c.courseId);
      for (const l of r.lessonProgress) lessonIds.add(l.lessonId);
      for (const s of r.submissions) courseIds.add(s.assignment.courseId);
      for (const w of r.setWork) courseIds.add(w.courseId);
      for (const e of r.examResults) {
        if (e.attempt.examination.courseId) courseIds.add(e.attempt.examination.courseId);
        if (e.attempt.examination.subjectId) examSubjects.add(e.attempt.examination.subjectId);
      }
    }
    const lookup: SubjectLookup = { courseSubject: new Map(), lessonCourse: new Map(), subjectName: new Map() };
    if (lessonIds.size > 0) {
      const lessons = await this.prisma.$queryRaw<{ lesson_id: string; course_id: string }[]>(Prisma.sql`
        select l.id::text as lesson_id, m.course_id::text as course_id
        from course_lessons l join course_modules m on m.id = l.module_id
        where l.id = any(${[...lessonIds]}::uuid[])`);
      for (const l of lessons) { lookup.lessonCourse.set(l.lesson_id, l.course_id); courseIds.add(l.course_id); }
    }
    const [courses, subjects] = await Promise.all([
      courseIds.size === 0 ? [] : this.prisma.$queryRaw<{ course_id: string; subject_id: string; name: string }[]>(Prisma.sql`
        select c.id::text as course_id, s.id::text as subject_id, s.name
        from courses c join subjects s on s.id = c.subject_id
        where c.id = any(${[...courseIds]}::uuid[])`),
      examSubjects.size === 0 ? [] : this.prisma.$queryRaw<{ subject_id: string; name: string }[]>(Prisma.sql`
        select id::text as subject_id, name from subjects where id = any(${[...examSubjects]}::uuid[])`),
    ]);
    for (const c of courses) { lookup.courseSubject.set(c.course_id, c.subject_id); lookup.subjectName.set(c.subject_id, c.name); }
    for (const s of subjects) lookup.subjectName.set(s.subject_id, s.name);
    return lookup;
  }

  /**
   * One row per student enrolled (ACTIVE, IN_PROGRESS, COMPLETED) on any of `courseIds`, totalled in one statement.
   * It counts exactly what `getStudentSourceDataMany(students, courseIds)` + `build` count, without bringing a row of
   * progress, event, submission or result into the application:
   *  - course progress, lesson watch time, exam results and assignments: only records of `courseIds`;
   *  - active days: distinct UTC dates of the student's newest 500 events on those courses;
   *  - per assignment (not CANCELLED): handed in when any attempt was; marked by the newest attempt that has a
   *    published evaluation; plus assignments set for the student (published, targeted at them or at their course,
   *    group or class), never opened and already past due, which count as not handed in.
   * Rows are ordered by student id (deterministic; the per-student path returned database scan order).
   * The course list is a single array parameter, so the statement has the same number of binds for any number of
   * courses, students or records (the row-by-row queries failed above 32,767 binds).
   */
  async getStudentOverviewAggregates(courseIds: string[]): Promise<StudentOverviewAggregate[]> {
    if (courseIds.length === 0) return [];
    return (await this.overviewRows(courseIds)).rows;
  }

  /**
   * One page of `getStudentOverviewAggregates` (EDU-PERF-007): the same statement with its `students` set cut to the page
   * (ordered by student id, `limit`/`offset`), so every total below is worked out for the page's students only. The count of
   * all students comes back in the same statement, even for a page past the end.
   */
  async getStudentOverviewAggregatesPage(courseIds: string[], page: { limit: number; offset: number }): Promise<{ total: number; rows: StudentOverviewAggregate[] }> {
    if (courseIds.length === 0) return { total: 0, rows: [] };
    return this.overviewRows(courseIds, page);
  }

  private async overviewRows(courseIds: string[], page?: { limit: number; offset: number }): Promise<{ total: number; rows: StudentOverviewAggregate[] }> {
    const now = new Date();
    // Every CTE below joins `students`, so cutting that one set to a page cuts all of them to it.
    const enrolledStudents = Prisma.sql`select distinct e.student_id
          from student_course_enrolments e
         where e.course_id in (select course_id from scope) and e.status in ('ACTIVE', 'IN_PROGRESS', 'COMPLETED')`;
    const studentsCte = page
      ? Prisma.sql`students_all as (${enrolledStudents}),
      students as (select student_id from students_all order by student_id limit ${page.limit} offset ${page.offset})`
      : Prisma.sql`students as (${enrolledStudents})`;
    const totalColumn = page ? Prisma.sql`t.total as total` : Prisma.sql`0 as total`;
    const fromStudents = page
      ? Prisma.sql`from (select count(*)::int as total from students_all) t left join students s on true`
      : Prisma.sql`from students s`;
    const rows = await this.prisma.$queryRaw<{
      student_id: string | null; total: number; courses: number; required: string; completed: string; watched_seconds: string; active_days: number;
      eligible: number; submitted: number; scored: number; score_sum: string; exams: number; exam_sum: string;
    }[]>(Prisma.sql`
      with scope as (select unnest(${courseIds}::uuid[]) as course_id),
      ${studentsCte},
      progress as (
        select p.student_id, count(*)::int as courses,
               coalesce(sum(p.total_required_lessons), 0)::text as required, coalesce(sum(p.completed_lessons), 0)::text as completed
          from student_course_progress p join students s on s.student_id = p.student_id
         where p.course_id in (select course_id from scope)
         group by p.student_id
      ),
      watched as (
        select lp.student_id, coalesce(sum(lp.watched_seconds), 0)::text as seconds
          from student_lesson_progress lp
          join students s on s.student_id = lp.student_id
          join course_lessons l on l.id = lp.lesson_id
          join course_modules m on m.id = l.module_id and m.course_id in (select course_id from scope)
         group by lp.student_id
      ),
      active as (
        select s.student_id, count(distinct (ev.occurred_at at time zone 'UTC')::date)::int as days
          from students s
          cross join lateral (
            select e.occurred_at from student_learning_events e
             where e.student_id = s.student_id and e.course_id in (select course_id from scope)
             order by e.occurred_at desc limit 500
          ) ev
         group by s.student_id
      ),
      handed as (
        select sb.student_id, sb.assignment_id,
               bool_or(sb.submitted_at is not null) as handed_in,
               (array_agg(ev.percentage order by sb.attempt_number desc) filter (where ev.percentage is not null))[1] as percentage
          from assignment_submissions sb
          join students s on s.student_id = sb.student_id
          join assignments a on a.id = sb.assignment_id and a.course_id in (select course_id from scope) and a.status <> 'CANCELLED'
          left join lateral (
            select x.percentage from assignment_evaluations x
             where x.submission_id = sb.id and x.evaluation_status = 'PUBLISHED'
             order by x.evaluated_at desc, x.id desc limit 1
          ) ev on true
         group by sb.student_id, sb.assignment_id
      ),
      enrolled as (
        select distinct e.student_id, e.course_id
          from student_course_enrolments e join students s on s.student_id = e.student_id
         where e.course_id in (select course_id from scope) and e.status in ('ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED')
      ),
      grp as (
        select m.student_id, m.group_id as group_id
          from academic_group_memberships m join students s on s.student_id = m.student_id
         where m.status = 'ACTIVE'
        union
        select se.student_id, ca.class_id
          from student_class_assignments ca
          join student_enrolments se on se.id = ca.student_enrolment_id
          join students s on s.student_id = se.student_id
         where ca.status = 'ACTIVE'
      ),
      unopened as (
        select en.student_id, a.id as assignment_id
          from enrolled en
          join assignments a on a.course_id = en.course_id and a.status = 'PUBLISHED' and a.due_at <= ${now}::timestamptz
         where exists (
                 select 1 from assignment_targets t
                  where t.assignment_id = a.id
                    and ((t.target_type = 'STUDENT' and t.target_id = en.student_id)
                      or (t.target_type = 'COURSE_ENROLMENT' and exists (select 1 from enrolled e2 where e2.student_id = en.student_id and e2.course_id = t.target_id))
                      or (t.target_type in ('ACADEMIC_GROUP', 'CLASS') and exists (select 1 from grp g where g.student_id = en.student_id and g.group_id = t.target_id))))
           and not exists (select 1 from assignment_submissions sb where sb.assignment_id = a.id and sb.student_id = en.student_id)
      ),
      assignment_totals as (
        select student_id, count(*)::int as eligible, count(*) filter (where handed_in)::int as submitted,
               count(percentage)::int as scored, coalesce(sum(percentage::float8 order by assignment_id), 0)::float8 as score_sum
          from (
            select student_id, assignment_id, handed_in, percentage from handed
            union all
            select student_id, assignment_id, false, null::numeric from unopened
          ) all_assignments
         group by student_id
      ),
      exam_totals as (
        select r.student_id, count(*)::int as exams, coalesce(sum(r.percentage::float8 order by r.created_at, r.id), 0)::float8 as exam_sum
          from examination_results r
          join students s on s.student_id = r.student_id
          join examination_attempts att on att.id = r.attempt_id
          join examinations x on x.id = att.examination_id and x.course_id in (select course_id from scope)
         where r.published_at is not null
         group by r.student_id
      )
      select s.student_id::text as student_id, ${totalColumn},
             coalesce(p.courses, 0) as courses, coalesce(p.required, '0') as required, coalesce(p.completed, '0') as completed,
             coalesce(w.seconds, '0') as watched_seconds, coalesce(ac.days, 0) as active_days,
             coalesce(tot.eligible, 0) as eligible, coalesce(tot.submitted, 0) as submitted,
             coalesce(tot.scored, 0) as scored, coalesce(tot.score_sum, '0') as score_sum,
             coalesce(et.exams, 0) as exams, coalesce(et.exam_sum, '0') as exam_sum
        ${fromStudents}
        left join progress p on p.student_id = s.student_id
        left join watched w on w.student_id = s.student_id
        left join active ac on ac.student_id = s.student_id
        left join assignment_totals tot on tot.student_id = s.student_id
        left join exam_totals et on et.student_id = s.student_id
       order by s.student_id`);
    // A page past the end still returns the count, as one row with no student.
    return {
      total: page ? Number(rows[0]?.total ?? 0) : rows.length,
      rows: rows.filter((r) => r.student_id !== null).map((r) => ({
        studentId: r.student_id as string,
        enrolledCoursesCount: r.courses,
        totalRequiredLessons: Number(r.required),
        completedRequiredLessons: Number(r.completed),
        validatedLearningMinutes: Math.round(Number(r.watched_seconds) / 60),
        activeLearningDays: r.active_days,
        eligibleAssignments: r.eligible,
        submittedAssignments: r.submitted,
        scoredAssignments: r.scored,
        assignmentPercentageSum: Number(r.score_sum),
        examCount: r.exams,
        examPercentageSum: Number(r.exam_sum),
      })),
    };
  }

  private build(rows: SourceRows, lookup: SubjectLookup): StudentAnalyticsSourceData {
    const { courseProgress, lessonProgress, submissions, examResults, learningEvents, setWork } = rows;
    const totalRequiredLessons = courseProgress.reduce((s, c) => s + c.totalRequiredLessons, 0);
    const completedRequiredLessons = courseProgress.reduce((s, c) => s + c.completedLessons, 0);
    const totalWatchedSeconds = lessonProgress.reduce((s, l) => s + l.watchedSeconds, 0);
    const activeDaysSet = new Set(
      learningEvents.map((e) => e.occurredAt.toISOString().slice(0, 10)),
    );

    // One entry per assignment, not per attempt. An assignment counts once it was handed in or its due
    // date has passed: work set for the student and never opened counts as not submitted.
    const now = new Date();
    const byAssignment = new Map<string, typeof submissions>();
    for (const s of submissions) {
      byAssignment.set(s.assignmentId, [...(byAssignment.get(s.assignmentId) ?? []), s]);
    }
    const assignments = [
      ...Array.from(byAssignment.values()).map((attempts) => {
        // Attempts are newest first.
        const handedIn = attempts.find((s) => s.submittedAt !== null);
        const graded = attempts.find((s) => s.evaluations.length > 0);
        const a = attempts[0].assignment;
        return {
          assignmentId: a.id,
          // Assignments carry no subject of their own: they are in the subject of their course.
          subjectId: lookup.courseSubject.get(a.courseId) ?? null,
          status: a.status,
          dueAt: a.dueAt,
          isSubmitted: handedIn !== undefined,
          isLate: handedIn?.isLate ?? false,
          publishedPercentage: graded ? Number(graded.evaluations[0].percentage) : null,
        };
      }),
      ...setWork
        .filter((a) => !byAssignment.has(a.id) && a.dueAt <= now)
        .map((a) => ({
          assignmentId: a.id,
          subjectId: lookup.courseSubject.get(a.courseId) ?? null,
          status: a.status,
          dueAt: a.dueAt,
          isSubmitted: false,
          isLate: false,
          publishedPercentage: null,
        })),
    ];

    const examinations = examResults.map((r) => ({
      examinationId: r.attempt.examinationId,
      attemptId: r.attemptId,
      // An exam set for a subject keeps it; otherwise it is in the subject of its course.
      subjectId: r.attempt.examination.subjectId
        ?? (r.attempt.examination.courseId ? lookup.courseSubject.get(r.attempt.examination.courseId) ?? null : null),
      assessmentType: 'FORMAL_EXAM' as const,
      percentage: Number(r.percentage),
      passStatus: r.passStatus as 'PASS' | 'FAIL',
      submittedAt: r.attempt.submittedAt,
    }));

    return {
      enrolledCoursesCount: courseProgress.length,
      totalRequiredLessons,
      completedRequiredLessons,
      validatedLearningMinutes: Math.round(totalWatchedSeconds / 60),
      activeLearningDays: activeDaysSet.size,
      lastActivityAt: learningEvents[0]?.occurredAt ?? null,
      assignments,
      examinations,
      ...subjectBreakdownOf(rows, { subjectIds: [...assignments, ...examinations].map((x) => x.subjectId) }, lookup),
      topicAssessments: [],
    };
  }

  /** Published assignments set for the student on courses they are enrolled in, by the same targeting the student's list uses. */
  private async listAssignmentsSetForStudent(studentId: string, courseIds?: string[]) {
    const [enrolments, memberships, classAssignments] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({
        where: { studentId, status: { in: ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'] } },
        select: { courseId: true },
      }),
      this.prisma.academicGroupMembership.findMany({ where: { studentId, status: 'ACTIVE' }, select: { groupId: true } }),
      this.prisma.studentClassAssignment.findMany({
        where: { studentEnrolment: { studentId }, status: 'ACTIVE' },
        select: { classId: true },
      }),
    ]);
    const enrolled = enrolments.map((e) => e.courseId).filter((id) => !courseIds || courseIds.includes(id));
    if (enrolled.length === 0) return [];
    const groupIds = [...memberships.map((m) => m.groupId), ...classAssignments.map((c) => c.classId)];
    return this.prisma.assignment.findMany({
      where: {
        status: 'PUBLISHED',
        courseId: { in: enrolled },
        targets: {
          some: {
            OR: [
              { targetType: 'STUDENT', targetId: studentId },
              { targetType: 'COURSE_ENROLMENT', targetId: { in: enrolled } },
              ...(groupIds.length > 0 ? [{ targetType: { in: ['ACADEMIC_GROUP', 'CLASS'] }, targetId: { in: groupIds } }] : []),
            ],
          },
        },
      },
      select: { id: true, status: true, dueAt: true, courseId: true },
    });
  }

  async listStudentIdsForTutor(tutorUserId: string): Promise<string[]> {
    const courseIds = await this.listCourseIdsForTutor(tutorUserId);
    if (courseIds.length === 0) return [];
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId: { in: courseIds }, status: { in: ['ACTIVE', 'IN_PROGRESS', 'COMPLETED'] } },
      select: { studentId: true },
    });
    return Array.from(new Set(enrolments.map((e) => e.studentId)));
  }

  async listStudentIdsForCourse(courseId: string): Promise<string[]> {
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId, status: { in: ['ACTIVE', 'IN_PROGRESS', 'COMPLETED'] } },
      select: { studentId: true },
    });
    return Array.from(new Set(enrolments.map((e) => e.studentId)));
  }

  async listStudentIdsByCourse(courseIds: string[]): Promise<Map<string, string[]>> {
    const byCourse = new Map<string, Set<string>>(courseIds.map((id) => [id, new Set<string>()]));
    if (courseIds.length === 0) return new Map();
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { courseId: { in: courseIds }, status: { in: ['ACTIVE', 'IN_PROGRESS', 'COMPLETED'] } },
      select: { courseId: true, studentId: true },
    });
    for (const e of enrolments) byCourse.get(e.courseId)?.add(e.studentId);
    return new Map([...byCourse].map(([id, ids]) => [id, [...ids]]));
  }

  async listStudentIdsForInstitution(institutionId: string): Promise<string[]> {
    const profiles = await this.prisma.studentProfile.findMany({
      where: { institutionId },
      select: { userId: true },
    });
    return profiles.map((p) => p.userId);
  }

  async getUserInstitutionIds(userId: string): Promise<string[]> {
    const profile = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { institutionId: true },
    });
    return profile?.institutionId ? [profile.institutionId] : [];
  }

  async upsertStudentSnapshot(input: {
    studentId: string;
    snapshotDate: Date;
    courseCompletionPercentage: number | null;
    assignmentSubmissionRate: number | null;
    assignmentAverage: number | null;
    examinationAverage: number | null;
    activeLearningDays: number;
    totalLearningMinutes: number;
  }): Promise<void> {
    await this.prisma.analyticsStudentSnapshot.upsert({
      where: {
        studentId_snapshotDate: {
          studentId: input.studentId,
          snapshotDate: input.snapshotDate,
        },
      },
      create: {
        studentId: input.studentId,
        snapshotDate: input.snapshotDate,
        courseCompletionPercentage: input.courseCompletionPercentage,
        assignmentSubmissionRate: input.assignmentSubmissionRate,
        assignmentAverage: input.assignmentAverage,
        examinationAverage: input.examinationAverage,
        activeLearningDays: input.activeLearningDays,
        totalLearningMinutes: input.totalLearningMinutes,
      },
      update: {
        courseCompletionPercentage: input.courseCompletionPercentage,
        assignmentSubmissionRate: input.assignmentSubmissionRate,
        assignmentAverage: input.assignmentAverage,
        examinationAverage: input.examinationAverage,
        activeLearningDays: input.activeLearningDays,
        totalLearningMinutes: input.totalLearningMinutes,
        calculatedAt: new Date(),
      },
    });
  }

  async replaceStudentRecommendations(
    studentId: string,
    items: Array<{
      recommendationType: string;
      sourceModule: string;
      sourceRecordId?: string | null;
      title: string;
      description: string;
      reason: string;
      priority: 'HIGH' | 'MEDIUM' | 'LOW';
      expiresAt?: Date | null;
    }>,
  ): Promise<AnalyticsRecommendationItem[]> {
    await this.prisma.analyticsRecommendation.deleteMany({
      where: { studentId, recommendationStatus: 'ACTIVE' },
    });
    if (items.length === 0) return [];
    const created = await Promise.all(
      items.map((item) =>
        this.prisma.analyticsRecommendation.create({
          data: {
            studentId,
            recommendationType: item.recommendationType,
            sourceModule: item.sourceModule,
            sourceRecordId: item.sourceRecordId ?? null,
            title: item.title,
            description: item.description,
            reason: item.reason,
            priority: item.priority,
            recommendationStatus: 'ACTIVE',
            expiresAt: item.expiresAt ?? null,
          },
        }),
      ),
    );
    return created.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      recommendationType: r.recommendationType,
      sourceModule: r.sourceModule,
      sourceRecordId: r.sourceRecordId,
      title: r.title,
      description: r.description,
      reason: r.reason,
      priority: r.priority as 'HIGH' | 'MEDIUM' | 'LOW',
      recommendationStatus: r.recommendationStatus as 'ACTIVE' | 'DISMISSED' | 'COMPLETED',
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    }));
  }

  async listStudentRecommendations(studentId: string): Promise<AnalyticsRecommendationItem[]> {
    const rows = await this.prisma.analyticsRecommendation.findMany({
      where: { studentId, recommendationStatus: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      recommendationType: r.recommendationType,
      sourceModule: r.sourceModule,
      sourceRecordId: r.sourceRecordId,
      title: r.title,
      description: r.description,
      reason: r.reason,
      priority: r.priority as 'HIGH' | 'MEDIUM' | 'LOW',
      recommendationStatus: r.recommendationStatus as 'ACTIVE' | 'DISMISSED' | 'COMPLETED',
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    }));
  }

  async createCalculationRun(input: {
    calculationType: string;
    scopeType: string;
    scopeId?: string | null;
  }): Promise<AnalyticsCalculationRunRecord> {
    const row = await this.prisma.analyticsCalculationRun.create({
      data: {
        calculationType: input.calculationType,
        scopeType: input.scopeType,
        scopeId: input.scopeId ?? null,
        calculationStatus: 'RUNNING',
      },
    });
    return {
      ...row,
      calculationStatus: row.calculationStatus as 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
    };
  }

  async completeCalculationRun(
    runId: string,
    status: 'COMPLETED' | 'FAILED',
    errorDetails?: string | null,
  ): Promise<AnalyticsCalculationRunRecord> {
    const row = await this.prisma.analyticsCalculationRun.update({
      where: { id: runId },
      data: {
        calculationStatus: status,
        completedAt: new Date(),
        errorDetails: errorDetails ?? null,
      },
    });
    return {
      ...row,
      calculationStatus: row.calculationStatus as 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
    };
  }

  async getCalculationRunById(runId: string): Promise<AnalyticsCalculationRunRecord | null> {
    const row = await this.prisma.analyticsCalculationRun.findUnique({ where: { id: runId } });
    return row
      ? {
          ...row,
          calculationStatus: row.calculationStatus as 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED',
        }
      : null;
  }

  async appendAuditLog(input: {
    actorUserId: string;
    action: string;
    metricCode?: string | null;
    scopeType?: string | null;
    scopeId?: string | null;
  }): Promise<void> {
    await this.prisma.analyticsAuditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        metricCode: input.metricCode ?? null,
        scopeType: input.scopeType ?? null,
        scopeId: input.scopeId ?? null,
      },
    });
  }
}
