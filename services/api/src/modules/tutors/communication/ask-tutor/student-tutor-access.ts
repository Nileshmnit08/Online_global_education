import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma.service';
import { tutorCourseIds } from '../../../learning-content/tutor-course-access';

/** Enrolment states in which a student is currently studying a course. Withdrawn, cancelled, expired or finished do not count. */
export const STUDYING = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'];

export interface AuthorizedPair {
  tutorProfileId: string;
  tutorUserId: string;
  tutorName: string;
  headline: string | null;
  courseId: string;
  courseTitle: string;
  subjectId: string | null;
  subjectName: string | null;
}

/**
 * Who a student may put a question to. The rule is the one `StudentsRepository.findAssignedTutors` applies for "My tutors"
 * (expertise on the course, an active group instructor, or an active group subject instructor), including its institution
 * check, restricted to courses the student is studying right now and to approved tutors on active accounts. It is asked
 * again on every question and every reply, so a withdrawn enrolment or a removed tutor stops new messages at once.
 */
@Injectable()
export class StudentTutorAccess {
  constructor(private readonly prisma: PrismaService) {}

  async authorizedPairs(studentUserId: string, only?: { tutorProfileId?: string; courseId?: string }): Promise<AuthorizedPair[]> {
    const today = new Date().toISOString().slice(0, 10);
    const rows = await this.prisma.$queryRaw<{
      tutor_id: string; tutor_user_id: string; display_name: string | null; first_name: string | null; last_name: string | null; headline: string | null;
      course_id: string; course_title: string; subject_id: string | null; subject_name: string | null;
    }[]>(Prisma.sql`
      with student_scope as (
        select institution_id from student_profiles where user_id = ${studentUserId}::uuid limit 1
      ),
      studying as (
        select e.course_id, c.title as course_title, c.subject_id, s.name as subject_name
          from student_course_enrolments e
          join courses c on c.id = e.course_id
          left join subjects s on s.id = c.subject_id
          left join student_scope sp on true
         where e.student_id = ${studentUserId}::uuid
           and e.status = any(${STUDYING}::text[])
           and (c.institution_id is null or sp.institution_id is null or c.institution_id = sp.institution_id)
           and (${only?.courseId ?? null}::uuid is null or e.course_id = ${only?.courseId ?? null}::uuid)
      ),
      course_tutors as (
        select tse.tutor_id, st.course_id
          from tutor_subject_expertise tse join studying st on st.course_id = tse.course_id
        union
        select tp.id, st.course_id
          from group_instructors gi
          join academic_groups g on g.id = gi.group_id
          join studying st on st.course_id = g.course_id
          join tutor_profiles tp on tp.user_id = gi.instructor_id
         where gi.status = 'ACTIVE' and gi.assigned_from <= ${today}::date and (gi.assigned_to is null or gi.assigned_to >= ${today}::date)
           and g.status <> 'ARCHIVED'
        union
        select tp.id, st.course_id
          from group_subjects gs
          join academic_groups g on g.id = gs.group_id
          join studying st on st.course_id = g.course_id
          join tutor_profiles tp on tp.user_id = gs.instructor_id
         where gs.status = 'ACTIVE' and g.status <> 'ARCHIVED'
      )
      select distinct tp.id as tutor_id, tp.user_id as tutor_user_id, up.display_name, up.first_name, up.last_name, tp.headline,
             st.course_id, st.course_title, st.subject_id, st.subject_name
        from course_tutors ct
        join studying st on st.course_id = ct.course_id
        join tutor_profiles tp on tp.id = ct.tutor_id
        join users u on u.id = tp.user_id
        left join user_profiles up on up.user_id = u.id
       where tp.verification_status = 'APPROVED' and u.deleted_at is null and u.account_status = 'ACTIVE'
         and (${only?.tutorProfileId ?? null}::uuid is null or tp.id = ${only?.tutorProfileId ?? null}::uuid)
       order by st.subject_name nulls last, st.course_title`);
    return rows.map((r) => ({
      tutorProfileId: r.tutor_id, tutorUserId: r.tutor_user_id,
      tutorName: r.display_name || [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Your tutor',
      headline: r.headline, courseId: r.course_id, courseTitle: r.course_title, subjectId: r.subject_id, subjectName: r.subject_name,
    }));
  }

  /** The pair that allows this question, or a refusal that does not say whether the tutor exists. */
  async assertMayAsk(studentUserId: string, tutorProfileId: string, courseId: string): Promise<AuthorizedPair> {
    const [pair] = await this.authorizedPairs(studentUserId, { tutorProfileId, courseId });
    if (!pair) throw new ForbiddenException('You can only ask a tutor who currently teaches you this subject.');
    return pair;
  }

  /** The tutor's side: the course is one they teach and the student is studying it now. */
  async tutorServesStudent(tutorUserId: string, studentUserId: string, courseId: string | null): Promise<boolean> {
    const courses = await tutorCourseIds(this.prisma, tutorUserId, courseId ?? undefined);
    if (courses.length === 0) return false;
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      select count(*)::int as n from student_course_enrolments
       where student_id = ${studentUserId}::uuid and course_id = any(${courses}::uuid[]) and status = any(${STUDYING}::text[])`);
    return (rows[0]?.n ?? 0) > 0;
  }
}
