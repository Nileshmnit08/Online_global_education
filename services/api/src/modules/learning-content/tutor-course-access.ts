import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

/**
 * How many courses each of these tutors teaches, and how many distinct students are enrolled in them, in one query.
 * The courses are the three sources of `tutorCourseIds` with the same conditions (the group and subject-instructor
 * sources count only for a tutor who has a profile); a student counts when enrolled in one of the given statuses.
 * Doing this per tutor took five queries each, one after another.
 */
export async function tutorTeachingStats(
  prisma: PrismaService,
  userIds: string[],
  enrolledStatuses: string[],
): Promise<Map<string, { courses: number; students: number }>> {
  const stats = new Map<string, { courses: number; students: number }>();
  if (!userIds.length) return stats;
  const today = new Date().toISOString().slice(0, 10);
  const rows = await prisma.$queryRaw<{ user_id: string; courses: number; students: number }[]>(Prisma.sql`
    with mine as (select user_id, id as profile_id from tutor_profiles where user_id = any(${userIds}::uuid[])),
    source as (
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
       where gs.status = 'ACTIVE' and g.status <> 'ARCHIVED' and gs.course_id is not null
    )
    select s.user_id, count(distinct s.course_id)::int as courses,
           count(distinct e.student_id) filter (where e.status = any(${enrolledStatuses}::text[]))::int as students
      from source s left join student_course_enrolments e on e.course_id = s.course_id
     group by s.user_id`);
  for (const r of rows) stats.set(r.user_id, { courses: r.courses, students: r.students });
  return stats;
}
/**
 * The one rule for which courses a tutor teaches: expertise naming the course (set by an administrator), an active
 * instructor assignment to a group for it, or a subject-instructor entry naming it. Editing rights, assessments,
 * student visibility and the tutor's course list all come from here. Give `onlyCourseId` to check a single course.
 */
export async function tutorCourseIds(prisma: PrismaService, userId: string, onlyCourseId?: string): Promise<string[]> {
  const profile = await prisma.tutorProfile.findUnique({ where: { userId } });
  if (!profile) return [];
  const course = onlyCourseId ?? { not: null };
  const today = new Date(new Date().toISOString().slice(0, 10));
  const liveGroup = { status: { not: 'ARCHIVED' } };
  const [expertise, groups, subjects] = await Promise.all([
    prisma.tutorSubjectExpertise.findMany({ where: { tutorId: profile.id, courseId: course }, select: { courseId: true } }),
    prisma.groupInstructor.findMany({
      where: {
        instructorId: userId,
        status: 'ACTIVE',
        assignedFrom: { lte: today },
        OR: [{ assignedTo: null }, { assignedTo: { gte: today } }],
        group: { ...liveGroup, courseId: course },
      },
      select: { group: { select: { courseId: true } } },
    }),
    prisma.groupSubject.findMany({
      where: { instructorId: userId, courseId: course, status: 'ACTIVE', group: liveGroup },
      select: { courseId: true },
    }),
  ]);
  const ids = [...expertise.map((e) => e.courseId), ...groups.map((g) => g.group.courseId), ...subjects.map((s) => s.courseId)];
  return [...new Set(ids.filter((id): id is string => !!id))];
}
