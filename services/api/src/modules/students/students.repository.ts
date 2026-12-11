import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import {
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

  async getOrCreateStudentProfile(userId: string): Promise<StudentProfileDetails> {
    const profile = await this.prisma.studentProfile.upsert({
      where: { userId },
      create: {
        userId,
        studentCode: `STU-${randomUUID().slice(0, 8).toUpperCase()}`,
      },
      update: {},
    });
    return profile as StudentProfileDetails;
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
