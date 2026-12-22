import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  DashboardBasics,
  IStudentsRepository,
  OnboardingStatus,
  OnboardingStepCode,
  StepStatus,
  StudentAssignedTutorRecord,
  StudentLearningPreferencesRecord,
  StudentOnboardingStepRecord,
  StudentProfileDetails,
  StudentTutorCourseAssociation,
} from './interfaces/students.interfaces';

@Injectable()
export class StudentsRepository implements IStudentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardBasics(userId: string): Promise<DashboardBasics | null> {
    const [row] = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      select u.email, u.email_verified_at, u.mobile_verified_at,
             p.user_id as p_user, p.first_name, p.last_name, p.profile_photo_id, p.country_code, p.city, p.preferred_language as p_language, p.timezone as p_timezone,
             s.user_id as s_user, s.student_code, s.onboarding_status, s.preferred_language as s_language, s.timezone as s_timezone, s.active_enrolment_id
        from users u
        left join user_profiles p on p.user_id = u.id
        left join student_profiles s on s.user_id = u.id
       where u.id = ${userId}::uuid and u.deleted_at is null`);
    if (!row) return null;
    return {
      email: row.email as string,
      emailVerifiedAt: (row.email_verified_at as Date | null) ?? null,
      mobileVerifiedAt: (row.mobile_verified_at as Date | null) ?? null,
      common: row.p_user
        ? {
            firstName: row.first_name as string, lastName: (row.last_name as string | null) ?? null,
            profilePhotoId: (row.profile_photo_id as string | null) ?? null, countryCode: (row.country_code as string | null) ?? null,
            city: (row.city as string | null) ?? null, preferredLanguage: (row.p_language as string | null) ?? null, timezone: (row.p_timezone as string | null) ?? null,
          }
        : null,
      student: row.s_user
        ? {
            studentCode: row.student_code as string, onboardingStatus: row.onboarding_status as OnboardingStatus,
            preferredLanguage: (row.s_language as string | null) ?? null, timezone: (row.s_timezone as string | null) ?? null,
            activeEnrolmentId: (row.active_enrolment_id as string | null) ?? null,
          }
        : null,
    };
  }

  async getOrCreateStudentProfile(userId: string)
: Promise<StudentProfileDetails> {
    // Nearly every call finds the profile: one plain read, not an upsert (which Prisma runs as a transaction of several round trips).
    const existing = await this.prisma.studentProfile.findUnique({ where: { userId } });
    if (existing) return existing as StudentProfileDetails;
    try {
      const profile = await this.prisma.studentProfile.upsert({
        where: { userId },
        create: {
          userId,
          studentCode: `STU-${randomUUID().slice(0, 8).toUpperCase()}`,
        },
        update: {},
      });
      return profile as StudentProfileDetails;
    } catch (e) {
      // EDU-TUTOR-E2E-004: a student's first profile page asks for this twice at once (the profile and its completion),
      // and Prisma's upsert is not atomic, so the second insert lost on uq user_id and the page answered 500. The row
      // the other request created is the one to return.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const winner = await this.prisma.studentProfile.findUnique({ where: { userId } });
        if (winner) return winner as StudentProfileDetails;
      }
      throw e;
    }
  }

  async updateStudentProfile(
    userId: string,
    input: Partial<
      Pick<
        StudentProfileDetails,
        | 'onboardingStatus'
        | 'onboardingCompletedAt'
        | 'preferredLanguage'
        | 'timezone'
        | 'profileCompletionPercentage'
        | 'activeEnrolmentId'
      >
    >,
  ): Promise<StudentProfileDetails> {
    await this.getOrCreateStudentProfile(userId);
    const updated = await this.prisma.studentProfile.update({
      where: { userId },
      data: input as Prisma.StudentProfileUpdateInput,
    });
    return updated as StudentProfileDetails;
  }

  async listOnboardingSteps(studentId: string): Promise<StudentOnboardingStepRecord[]> {
    const rows = await this.prisma.studentOnboardingStep.findMany({
      where: { studentId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      ...r,
      stepCode: r.stepCode as OnboardingStepCode,
      stepStatus: r.stepStatus as StepStatus,
      stepPayload: (r.stepPayload ?? {}) as Record<string, unknown>,
    }));
  }

  async upsertOnboardingStep(input: {
    studentId: string;
    stepCode: OnboardingStepCode;
    stepStatus: StepStatus;
    stepPayload: Record<string, unknown>;
    completedAt: Date | null;
  }): Promise<StudentOnboardingStepRecord> {
    const row = await this.prisma.studentOnboardingStep.upsert({
      where: {
        studentId_stepCode: {
          studentId: input.studentId,
          stepCode: input.stepCode,
        },
      },
      create: {
        studentId: input.studentId,
        stepCode: input.stepCode,
        stepStatus: input.stepStatus,
        stepPayload: input.stepPayload as Prisma.InputJsonValue,
        completedAt: input.completedAt,
      },
      update: {
        stepStatus: input.stepStatus,
        stepPayload: input.stepPayload as Prisma.InputJsonValue,
        completedAt: input.completedAt,
      },
    });
    return {
      ...row,
      stepCode: row.stepCode as OnboardingStepCode,
      stepStatus: row.stepStatus as StepStatus,
      stepPayload: (row.stepPayload ?? {}) as Record<string, unknown>,
    };
  }

  async getOrCreateLearningPreferences(
    studentId: string,
  ): Promise<StudentLearningPreferencesRecord> {
    const row = await this.prisma.studentLearningPreference.upsert({
      where: { studentId },
      create: { studentId },
      update: {},
    });
    return {
      ...row,
      accessibilityPreferences: (row.accessibilityPreferences ?? {}) as Record<string, unknown>,
      notificationPreferences: (row.notificationPreferences ?? {}) as Record<string, unknown>,
    };
  }

  async updateLearningPreferences(
    studentId: string,
    input: Partial<
      Omit<StudentLearningPreferencesRecord, 'id' | 'studentId' | 'updatedAt'>
    >,
  ): Promise<StudentLearningPreferencesRecord> {
    await this.getOrCreateLearningPreferences(studentId);
    const row = await this.prisma.studentLearningPreference.update({
      where: { studentId },
      data: {
        ...(input.preferredLanguage !== undefined
          ? { preferredLanguage: input.preferredLanguage }
          : {}),
        ...(input.preferredLearningFormat !== undefined
          ? { preferredLearningFormat: input.preferredLearningFormat }
          : {}),
        ...(input.preferredStudyTime !== undefined
          ? { preferredStudyTime: input.preferredStudyTime }
          : {}),
        ...(input.accessibilityPreferences !== undefined
          ? { accessibilityPreferences: input.accessibilityPreferences as Prisma.InputJsonValue }
          : {}),
        ...(input.notificationPreferences !== undefined
          ? { notificationPreferences: input.notificationPreferences as Prisma.InputJsonValue }
          : {}),
      },
    });
    return {
      ...row,
      accessibilityPreferences: (row.accessibilityPreferences ?? {}) as Record<string, unknown>,
      notificationPreferences: (row.notificationPreferences ?? {}) as Record<string, unknown>,
    };
  }

  async findAssignedTutors(studentUserId: string): Promise<StudentAssignedTutorRecord[]> {
    const today = new Date().toISOString().slice(0, 10);
    const rows = await this.prisma.$queryRaw<
      {
        tutor_id: string;
        display_name: string | null;
        first_name: string | null;
        last_name: string | null;
        headline: string | null;
        verification_status: string;
        publication_status: string | null;
        public_slug: string | null;
        course_id: string;
        course_title: string;
        subject_name: string | null;
        education_level_name: string | null;
        institution_id: string | null;
        enrolment_status: string;
        associated_at: Date;
      }[]
    >(Prisma.sql`
      with student_scope as (
        select institution_id from student_profiles where user_id = ${studentUserId}::uuid limit 1
      ),
      active_enrolments as (
        select e.course_id, e.status as enrolment_status, e.created_at as associated_at,
               c.title as course_title, c.institution_id,
               s.name as subject_name, el.name as education_level_name
          from student_course_enrolments e
          join courses c on c.id = e.course_id
          left join subjects s on s.id = c.subject_id
          left join education_levels el on el.id = c.education_level_id
          left join student_scope sp on true
         where e.student_id = ${studentUserId}::uuid
           and e.status in ('ACTIVE', 'IN_PROGRESS', 'ENROLLED')
           and (c.institution_id is null or sp.institution_id is null or c.institution_id = sp.institution_id)
      ),
      course_tutors as (
        select tse.tutor_id, ae.course_id
          from tutor_subject_expertise tse
          join active_enrolments ae on ae.course_id = tse.course_id
        union
        select tp.id as tutor_id, ae.course_id
          from group_instructors gi
          join academic_groups g on g.id = gi.group_id
          join active_enrolments ae on ae.course_id = g.course_id
          join tutor_profiles tp on tp.user_id = gi.instructor_id
         where gi.status = 'ACTIVE'
           and gi.assigned_from <= ${today}::date
           and (gi.assigned_to is null or gi.assigned_to >= ${today}::date)
           and g.status <> 'ARCHIVED'
        union
        select tp.id as tutor_id, ae.course_id
          from group_subjects gs
          join academic_groups g on g.id = gs.group_id
          join active_enrolments ae on ae.course_id = g.course_id
          join tutor_profiles tp on tp.user_id = gs.instructor_id
         where gs.status = 'ACTIVE'
           and g.status <> 'ARCHIVED'
      )
      select distinct
             tp.id as tutor_id,
             up.display_name,
             up.first_name,
             up.last_name,
             tp.headline,
             tp.verification_status,
             pps.publication_status,
             pps.seo_slug as public_slug,
             ae.course_id,
             ae.course_title,
             ae.subject_name,
             ae.education_level_name,
             ae.institution_id,
             ae.enrolment_status,
             ae.associated_at
        from course_tutors ct
        join active_enrolments ae on ae.course_id = ct.course_id
        join tutor_profiles tp on tp.id = ct.tutor_id
        join users u on u.id = tp.user_id
        left join user_profiles up on up.user_id = u.id
        left join tutor_public_profile_settings pps on pps.tutor_id = tp.id
       where u.deleted_at is null
         and u.account_status = 'ACTIVE'
       order by ae.associated_at asc, ae.course_title asc
    `);

    const byTutor = new Map<string, StudentAssignedTutorRecord>();
    for (const r of rows) {
      const fullName = r.display_name || [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Assigned Tutor';
      const course: StudentTutorCourseAssociation = {
        courseId: r.course_id,
        courseTitle: r.course_title,
        subjectName: r.subject_name ?? null,
        educationLevelName: r.education_level_name ?? null,
        institutionId: r.institution_id ?? null,
        enrolmentStatus: r.enrolment_status,
        associationStatus: 'ACTIVE',
        associatedAt: r.associated_at.toISOString(),
      };
      const existing = byTutor.get(r.tutor_id);
      if (!existing) {
        byTutor.set(r.tutor_id, {
          tutorId: r.tutor_id,
          displayName: fullName,
          headline: r.headline ?? null,
          isVerified: r.verification_status === 'VERIFIED',
          publicSlug: r.publication_status === 'PUBLISHED' ? (r.public_slug ?? null) : null,
          subjects: r.subject_name ? [r.subject_name] : [],
          courses: [course],
          associationStatus: 'ACTIVE',
          associatedAt: course.associatedAt,
        });
      } else {
        if (!existing.courses.some((c) => c.courseId === course.courseId)) {
          existing.courses.push(course);
        }
        if (r.subject_name && !existing.subjects.includes(r.subject_name)) {
          existing.subjects.push(r.subject_name);
        }
        if (course.associatedAt < existing.associatedAt) {
          existing.associatedAt = course.associatedAt;
        }
      }
    }
    return [...byTutor.values()];
  }
}

export type { OnboardingStatus };
