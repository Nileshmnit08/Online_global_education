import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

/**
 * The (user_id, course_id) pairs of the courses each tutor teaches, as a SQL fragment for a `with` clause. The caller
 * defines a CTE named `mine` with columns (user_id, profile_id), one row per tutor who has a profile. The sources and
 * conditions are those of `tutorCourseIds` (the group and subject-instructor sources count only for a tutor who has a
 * profile), so a list or detail query can join to them inside one statement.
 */
export function teachingSourceSql(): Prisma.Sql {
  const today = new Date().toISOString().slice(0, 10);
  return Prisma.sql`
      select m.user_id, e.course_id
        from tutor_subject_expertise e join mine m on m.profile_id = e.tutor_id
       where e.course_id is not null
      union
      select m.user_id, g.course_id
        from group_instructors gi join mine m on m.user_id = gi.instructor_id join academic_groups g on g.id = gi.group_id
       where gi.status = 'ACTIVE' and gi.assigned_from <= ${today}::date and (gi.assigned_to is null or gi.assigned_to >= ${today}::date)
         and g.status <> 'ARCHIVED' and g.course_id is not null
      union
      select m.user_id, gs.course_id
        from group_subjects gs join mine m on m.user_id = gs.instructor_id join academic_groups g on g.id = gs.group_id
       where gs.status = 'ACTIVE' and g.status <> 'ARCHIVED' and gs.course_id is not null`;
}

/**
 * Per tutor in `mine`: how many courses they teach and how many distinct students are enrolled in them in one of the
 * given statuses. A SQL fragment for a `with` clause that already defines `mine` (see `teachingSourceSql`).
 */
export function teachingStatsSql(enrolledStatuses: string[]): Prisma.Sql {
  return Prisma.sql`
    select s.user_id, count(distinct s.course_id)::int as courses,
           count(distinct e.student_id) filter (where e.status = any(${enrolledStatuses}::text[]))::int as students
      from (${teachingSourceSql()}) s left join student_course_enrolments e on e.course_id = s.course_id
     group by s.user_id`;
}

/**
 * How many courses each of these tutors teaches, and how many distinct students are enrolled in them, in one query.
 * A student counts when enrolled in one of the given statuses. Doing this per tutor took five queries each, one after another.
 */
export async function tutorTeachingStats(
  prisma: PrismaService,
  userIds: string[],
  enrolledStatuses: string[],
): Promise<Map<string, { courses: number; students: number }>> {
  const stats = new Map<string, { courses: number; students: number }>();
  if (!userIds.length) return stats;
  const rows = await prisma.$queryRaw<{ user_id: string; courses: number; students: number }[]>(Prisma.sql`
    with mine as (select user_id, id as profile_id from tutor_profiles where user_id = any(${userIds}::uuid[]))
    ${teachingStatsSql(enrolledStatuses)}`);
  for (const r of rows) stats.set(r.user_id, { courses: r.courses, students: r.students });
  return stats;
}
/**
 * The one rule for which courses a tutor teaches: expertise naming the course (set by an administrator), an active
 * instructor assignment to a group for it, or a subject-instructor entry naming it. Editing rights, assessments,
 * student visibility and the tutor's course list all come from here. Give `onlyCourseId` to check a single course.
 */
export async function tutorCourseIds(prisma: PrismaService, userId: string, onlyCourseId?: string): Promise<string[]> {
  const today = new Date().toISOString().slice(0, 10);
  const only = onlyCourseId ?? null;
  // One statement for the three sources (it was four, one after another: each one is a round trip to the database).
  // Every source needs the tutor to have a profile, as before.
  const rows = await prisma.$queryRaw<{ course_id: string }[]>(Prisma.sql`
    with mine as (select id as profile_id from tutor_profiles where user_id = ${userId}::uuid)
    select e.course_id
      from tutor_subject_expertise e join mine m on m.profile_id = e.tutor_id
     where e.course_id is not null and (${only}::uuid is null or e.course_id = ${only}::uuid)
    union
    select g.course_id
      from mine m, group_instructors gi join academic_groups g on g.id = gi.group_id
     where gi.instructor_id = ${userId}::uuid and gi.status = 'ACTIVE'
       and gi.assigned_from <= ${today}::date and (gi.assigned_to is null or gi.assigned_to >= ${today}::date)
       and g.status <> 'ARCHIVED' and g.course_id is not null
       and (${only}::uuid is null or g.course_id = ${only}::uuid)
    union
    select gs.course_id
      from mine m, group_subjects gs join academic_groups g on g.id = gs.group_id
     where gs.instructor_id = ${userId}::uuid and gs.status = 'ACTIVE'
       and g.status <> 'ARCHIVED' and gs.course_id is not null
       and (${only}::uuid is null or gs.course_id = ${only}::uuid)`);
  return rows.map((r) => r.course_id);
}
