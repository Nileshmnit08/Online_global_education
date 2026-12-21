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
  StudentLearningPreferencesRecord,
  StudentOnboardingStepRecord,
  StudentProfileDetails,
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
}

export type { OnboardingStatus };
