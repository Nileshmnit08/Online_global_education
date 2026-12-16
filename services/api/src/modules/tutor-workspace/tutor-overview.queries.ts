import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ROSTER_DEFAULT_PAGE_SIZE, ROSTER_MAX_PAGE_SIZE, type TutorRosterQueryDto } from './dto/tutor-roster.dto';

/**
 * The tutor dashboard summary and one page of the tutor's roster, each totalled in a single PostgreSQL statement
 * (EDU-PERF-006). They replace the browser downloading every submission, every enrolment record and every overview
 * to count a few things and show a handful of rows.
 *
 * Scope, the same rule the detailed endpoints apply:
 *  - courses: the ones `tutorCourseIds` returns for the signed-in tutor (passed in as a single array bind);
 *  - assignments: written by this tutor, on those courses, neither DRAFT nor CANCELLED
 *    (`AssignmentsService.listTutorSubmissions` + the dashboard's own filter);
 *  - students: enrolled (ACTIVE, IN_PROGRESS or COMPLETED) on those courses (`getStudentOverviewAggregates`).
 * Nothing here takes a tutor, course or student id from the caller except a course filter that is intersected with
 * the tutor's own courses.
 *
 * Raw SQL is used because Prisma cannot express the ordered UNION, the per-student grouped counts or the
 * windowed totals; every value is a bind parameter, never concatenated.
 */

/** Submission states a tutor can still evaluate (assignments.service HANDED_IN, web `EVALUABLE`). */
export const EVALUABLE = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];
/** Enrolment states that make someone one of the tutor's students (the analytics overview uses the same three). */
export const LEARNER_STATUSES = ['ACTIVE', 'IN_PROGRESS', 'COMPLETED'];
/** Attention thresholds (web `lib/students.ts` OVERDUE_MIN / LATE_MIN). */
export const OVERDUE_MIN = 2;
export const LATE_MIN = 2;

export const PENDING_PREVIEW = 5;
export const ACTIVITY_LIMIT = 8;
export const ENROLMENT_PREVIEW = 5;

const iso = (column: Prisma.Sql) => Prisma.sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

export interface DashboardSummary {
  students: { total: number };
  assignments: { total: number };
  submissions: { total: number; pendingEvaluation: number; byStatus: Record<string, number> };
  pendingEvaluations: { submissionId: string; assignmentId: string; assignmentTitle: string; studentId: string; submittedAt: string | null; isLate: boolean; submissionStatus: string }[];
  recentActivity: { key: string; kind: 'SUBMITTED' | 'EVALUATED'; at: string; title: string; studentId: string }[];
  recentEnrolments: { studentId: string; name: string | null; courseId: string; courseTitle: string; enrolledAt: string }[];
}

export const emptyDashboardSummary = (): DashboardSummary => ({
  students: { total: 0 }, assignments: { total: 0 }, submissions: { total: 0, pendingEvaluation: 0, byStatus: {} },
  pendingEvaluations: [], recentActivity: [], recentEnrolments: [],
});

export async function dashboardSummary(prisma: PrismaService, tutorUserId: string, courseIds: string[]): Promise<DashboardSummary> {
  if (courseIds.length === 0) return emptyDashboardSummary();
  const rows = await prisma.$queryRaw<{ summary: DashboardSummary }[]>(Prisma.sql`
    with scope as (select unnest(${courseIds}::uuid[]) as course_id),
    mine as (
      select a.id, a.title from assignments a
       where a.created_by = ${tutorUserId}::uuid and a.status not in ('DRAFT', 'CANCELLED')
         and a.course_id in (select course_id from scope)
    ),
    by_status as (
      select sb.submission_status as status, count(*)::int as n
        from assignment_submissions sb join mine m on m.id = sb.assignment_id
       group by sb.submission_status
    ),
    pending as (
      select sb.id, sb.assignment_id, m.title, sb.student_id, sb.submitted_at, sb.is_late, sb.submission_status
        from assignment_submissions sb join mine m on m.id = sb.assignment_id
       where sb.submission_status = any(${EVALUABLE}::text[])
       order by sb.submitted_at asc nulls first, sb.id
       limit ${PENDING_PREVIEW}
    ),
    handed as (
      select 'SUBMITTED' as kind, sb.id::text || '-s' as key, sb.submitted_at as at, m.title, sb.student_id
        from assignment_submissions sb join mine m on m.id = sb.assignment_id
       where sb.submitted_at is not null and sb.submission_status <> 'IN_PROGRESS'
       order by sb.submitted_at desc, sb.id
       limit ${ACTIVITY_LIMIT}
    ),
    marked as (
      select 'EVALUATED' as kind, ev.id::text || '-e' as key, coalesce(ev.evaluated_at, ev.published_at, ev.created_at) as at, m.title, sb.student_id
        from assignment_evaluations ev
        join assignment_submissions sb on sb.id = ev.submission_id
        join mine m on m.id = sb.assignment_id
       order by coalesce(ev.evaluated_at, ev.published_at, ev.created_at) desc, ev.id
       limit ${ACTIVITY_LIMIT}
    ),
    activity as (
      select * from (select * from handed union all select * from marked) x order by at desc, key limit ${ACTIVITY_LIMIT}
    ),
    enrolled as (
      select e.student_id, e.course_id, max(e.created_at) as enrolled_at
        from student_course_enrolments e
       where e.course_id in (select course_id from scope) and e.status = any(${LEARNER_STATUSES}::text[])
       group by e.student_id, e.course_id
    ),
    recent as (
      select r.student_id, r.course_id, r.enrolled_at, c.title,
             nullif(btrim(concat_ws(' ', nullif(p.first_name, ''), nullif(p.last_name, ''))), '') as name
        from (select * from enrolled order by enrolled_at desc, student_id, course_id limit ${ENROLMENT_PREVIEW}) r
        join courses c on c.id = r.course_id
        left join user_profiles p on p.user_id = r.student_id
    )
    select jsonb_build_object(
      'students', jsonb_build_object('total', (select count(distinct student_id) from enrolled)),
      'assignments', jsonb_build_object('total', (select count(*) from mine)),
      'submissions', jsonb_build_object(
        'total', coalesce((select sum(n) from by_status), 0),
        'pendingEvaluation', coalesce((select sum(n) from by_status where status = any(${EVALUABLE}::text[])), 0),
        'byStatus', coalesce((select jsonb_object_agg(status, n) from by_status), '{}'::jsonb)),
      'pendingEvaluations', coalesce((select jsonb_agg(jsonb_build_object(
          'submissionId', id, 'assignmentId', assignment_id, 'assignmentTitle', title, 'studentId', student_id,
          'submittedAt', ${iso(Prisma.sql`submitted_at`)}, 'isLate', is_late, 'submissionStatus', submission_status)
          order by submitted_at asc nulls first, id) from pending), '[]'::jsonb),
      'recentActivity', coalesce((select jsonb_agg(jsonb_build_object(
          'key', key, 'kind', kind, 'at', ${iso(Prisma.sql`at`)}, 'title', title, 'studentId', student_id)
          order by at desc, key) from activity), '[]'::jsonb),
      'recentEnrolments', coalesce((select jsonb_agg(jsonb_build_object(
          'studentId', student_id, 'name', name, 'courseId', course_id, 'courseTitle', title, 'enrolledAt', ${iso(Prisma.sql`enrolled_at`)})
          order by enrolled_at desc, student_id, course_id) from recent), '[]'::jsonb)
    ) as summary`);
  return rows[0].summary;
}

export interface RosterItem {
  studentId: string;
  name: string | null;
  completion: number | null;
  lessonsCompleted: number;
  band: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE' | 'UNKNOWN';
  attention: ('OVERDUE' | 'LATE' | 'REVISION')[];
  courses: { courseId: string; courseTitle: string; enrolledAt: string; completedLessons: number; totalLessons: number; completionStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' }[];
}
export interface RosterPage {
  items: RosterItem[];
  page: number;
  pageSize: number;
  /** Students matching the search and filters (what the pager counts). */
  total: number;
  /** Whole roster, whatever the filters: the figures above the table. */
  totals: { students: number; needingAttention: number; pendingEvaluations: number };
  /** The tutor's courses, for the course filter. */
  courses: { courseId: string; title: string }[];
}

export const emptyRoster = (page: number, pageSize: number): RosterPage => ({
  items: [], page, pageSize, total: 0, totals: { students: 0, needingAttention: 0, pendingEvaluations: 0 }, courses: [],
});

export async function rosterPage(prisma: PrismaService, tutorUserId: string, courseIds: string[], query: TutorRosterQueryDto): Promise<RosterPage> {
  const page = query.page ?? 1;
  const pageSize = Math.min(query.pageSize ?? ROSTER_DEFAULT_PAGE_SIZE, ROSTER_MAX_PAGE_SIZE);
  if (courseIds.length === 0) return emptyRoster(page, pageSize);
  const offset = (page - 1) * pageSize;
  const q = (query.q ?? '').trim().toLowerCase();
  const now = new Date();

  const search = q
    ? Prisma.sql`and (position(${q} in lower(b.label)) > 0
        or left(b.student_id::text, ${q.length}::int) = ${q}
        or exists (select 1 from enrolled x join courses cx on cx.id = x.course_id
                    where x.student_id = b.student_id and position(${q} in lower(cx.title)) > 0))`
    : Prisma.empty;
  const inCourse = query.courseId
    ? Prisma.sql`and exists (select 1 from enrolled x where x.student_id = b.student_id and x.course_id = ${query.courseId}::uuid)`
    : Prisma.empty;
  const band = query.band ? Prisma.sql`and b.band = ${query.band}` : Prisma.empty;
  const attention = query.attention === 'FLAGGED' ? Prisma.sql`and b.flags > 0` : query.attention === 'CLEAR' ? Prisma.sql`and b.flags = 0` : Prisma.empty;
  // The order the browser used: name, then progress or indicator count, with the student id breaking ties.
  const orderBy = query.sort === 'progress'
    ? Prisma.sql`b.completion desc nulls last, b.student_id`
    : query.sort === 'attention'
      ? Prisma.sql`b.flags desc, b.student_id`
      : Prisma.sql`lower(b.label) collate "C", b.label collate "C", b.student_id`;

  const rows = await prisma.$queryRaw<{ roster: Omit<RosterPage, 'page' | 'pageSize'> }[]>(Prisma.sql`
    with scope as (select unnest(${courseIds}::uuid[]) as course_id),
    enrolled as (
      select e.student_id, e.course_id, max(e.created_at) as enrolled_at
        from student_course_enrolments e
       where e.course_id in (select course_id from scope) and e.status = any(${LEARNER_STATUSES}::text[])
       group by e.student_id, e.course_id
    ),
    students as (select distinct student_id from enrolled),
    progress as (
      select p.student_id, coalesce(sum(p.total_required_lessons), 0) as required, coalesce(sum(p.completed_lessons), 0) as completed
        from student_course_progress p join students s on s.student_id = p.student_id
       where p.course_id in (select course_id from scope)
       group by p.student_id
    ),
    mine as (
      select a.id, a.due_at from assignments a
       where a.created_by = ${tutorUserId}::uuid and a.status not in ('DRAFT', 'CANCELLED')
         and a.course_id in (select course_id from scope)
    ),
    marks as (
      select sb.student_id,
             count(*) filter (where sb.submission_status = 'IN_PROGRESS' and m.due_at < ${now}::timestamptz) as overdue,
             count(*) filter (where sb.submission_status <> 'IN_PROGRESS' and sb.submitted_at is not null and sb.is_late) as late,
             count(*) filter (where sb.submission_status = 'RETURNED_FOR_REVISION') as revision
        from assignment_submissions sb join mine m on m.id = sb.assignment_id
       group by sb.student_id
    ),
    base as (
      select s.student_id, nullif(btrim(concat_ws(' ', nullif(up.first_name, ''), nullif(up.last_name, ''))), '') as name,
             coalesce(pr.completed, 0) as completed, coalesce(pr.required, 0) as required,
             case when coalesce(pr.required, 0) > 0 then round((pr.completed::float8 / pr.required * 100)::numeric, 2) end as completion,
             (coalesce(mk.overdue, 0) >= ${OVERDUE_MIN})::int as f_overdue,
             (coalesce(mk.late, 0) >= ${LATE_MIN})::int as f_late,
             (coalesce(mk.revision, 0) >= 1)::int as f_revision
        from students s
        left join user_profiles up on up.user_id = s.student_id
        left join progress pr on pr.student_id = s.student_id
        left join marks mk on mk.student_id = s.student_id
    ),
    roster_base as (
      select b0.*, coalesce(b0.name, 'Student ' || left(b0.student_id::text, 8)) as label,
             b0.f_overdue + b0.f_late + b0.f_revision as flags,
             case when b0.completion is null then 'UNKNOWN' when b0.completion <= 0 then 'NOT_STARTED'
                  when b0.completion >= 100 then 'COMPLETE' else 'IN_PROGRESS' end as band
        from base b0
    ),
    filtered as (select b.* from roster_base b where true ${search} ${inCourse} ${band} ${attention}),
    page as (
      select b.*, row_number() over (order by ${orderBy}) as ord_ from filtered b order by ord_ limit ${pageSize} offset ${offset}
    ),
    recs as (
      select pg.student_id, en.course_id, en.enrolled_at, c.title,
             count(r.lesson_id)::int as total,
             (count(lp.lesson_id) filter (where lp.lesson_status = 'COMPLETED'))::int as completed,
             coalesce(bool_or(lp.lesson_status <> 'NOT_STARTED'), false) as started
        from page pg
        join enrolled en on en.student_id = pg.student_id
        join courses c on c.id = en.course_id
        left join (
          select cur.course_id, l.id as lesson_id
            from (select distinct on (v.course_id) v.course_id, v.id as version_id
                    from course_versions v
                   where v.course_id in (select course_id from scope) and v.status = 'PUBLISHED'
                   order by v.course_id, v.version_number desc) cur
            join course_modules m on m.course_version_id = cur.version_id
            join course_lessons l on l.module_id = m.id and l.is_mandatory
        ) r on r.course_id = en.course_id
        left join student_lesson_progress lp on lp.student_id = pg.student_id and lp.lesson_id = r.lesson_id
       group by pg.student_id, en.course_id, en.enrolled_at, c.title
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'totals', jsonb_build_object(
        'students', (select count(*) from roster_base),
        'needingAttention', (select count(*) from roster_base where flags > 0),
        'pendingEvaluations', (select count(*) from assignment_submissions sb join mine m on m.id = sb.assignment_id
                                where sb.submission_status = any(${EVALUABLE}::text[]))),
      'courses', coalesce((select jsonb_agg(jsonb_build_object('courseId', c.id, 'title', c.title) order by c.title, c.id)
                             from courses c where c.id in (select course_id from scope)), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'studentId', p.student_id, 'name', p.name, 'completion', p.completion::float8, 'lessonsCompleted', p.completed,
          'band', p.band,
          'attention', (select coalesce(jsonb_agg(f.id order by f.ord), '[]'::jsonb)
                          from (values (1, 'OVERDUE', p.f_overdue), (2, 'LATE', p.f_late), (3, 'REVISION', p.f_revision)) as f(ord, id, on_)
                         where f.on_ = 1),
          'courses', coalesce((select jsonb_agg(jsonb_build_object(
              'courseId', r.course_id, 'courseTitle', r.title, 'enrolledAt', ${iso(Prisma.sql`r.enrolled_at`)},
              'completedLessons', r.completed, 'totalLessons', r.total,
              'completionStatus', case when r.total > 0 and r.completed = r.total then 'COMPLETED' when r.started then 'IN_PROGRESS' else 'NOT_STARTED' end)
              order by r.title, r.course_id) from recs r where r.student_id = p.student_id), '[]'::jsonb)
        ) order by p.ord_) from page p), '[]'::jsonb)
    ) as roster`);
  return { page, pageSize, ...rows[0].roster };
}
