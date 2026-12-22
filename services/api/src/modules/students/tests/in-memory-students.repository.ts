import { randomUUID } from 'crypto';
import {
  IStudentsRepository,
  OnboardingStepCode,
  StepStatus,
  StudentAssignedTutorRecord,
  StudentLearningPreferencesRecord,
  StudentOnboardingStepRecord,
  StudentProfileDetails,
} from '../interfaces/students.interfaces';

export class InMemoryStudentsRepository implements IStudentsRepository {
  public profiles = new Map<string, StudentProfileDetails>();
  public steps = new Map<string, StudentOnboardingStepRecord[]>();
  public prefs = new Map<string, StudentLearningPreferencesRecord>();
  public assignedTutors = new Map<string, StudentAssignedTutorRecord[]>();

  async findAssignedTutors(studentUserId: string): Promise<StudentAssignedTutorRecord[]> {
    return this.assignedTutors.get(studentUserId) ?? [];
  }

  async getOrCreateStudentProfile(userId: string): Promise<StudentProfileDetails> {
    let p = this.profiles.get(userId);
    if (!p) {
      p = {
        id: randomUUID(),
        userId,
        studentCode: `STU-${randomUUID().slice(0, 8).toUpperCase()}`,
        institutionId: null,
        academicStatus: 'ACTIVE',
        onboardingStatus: 'NOT_STARTED',
        onboardingCompletedAt: null,
        preferredLanguage: null,
        timezone: null,
        profileCompletionPercentage: 0,
        activeEnrolmentId: null,
      };
      this.profiles.set(userId, p);
    }
    return p;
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
    const p = await this.getOrCreateStudentProfile(userId);
    Object.assign(p, input);
    return p;
  }

  async listOnboardingSteps(studentId: string): Promise<StudentOnboardingStepRecord[]> {
    return this.steps.get(studentId) ?? [];
  }

  async upsertOnboardingStep(input: {
    studentId: string;
    stepCode: OnboardingStepCode;
    stepStatus: StepStatus;
    stepPayload: Record<string, unknown>;
    completedAt: Date | null;
  }): Promise<StudentOnboardingStepRecord> {
    const list = this.steps.get(input.studentId) ?? [];
    let existing = list.find((s) => s.stepCode === input.stepCode);
    if (!existing) {
      existing = {
        id: randomUUID(),
        studentId: input.studentId,
        stepCode: input.stepCode,
        stepStatus: input.stepStatus,
        stepPayload: input.stepPayload,
        completedAt: input.completedAt,
        updatedAt: new Date(),
      };
      list.push(existing);
      this.steps.set(input.studentId, list);
    } else {
      existing.stepStatus = input.stepStatus;
      existing.stepPayload = input.stepPayload;
      existing.completedAt = input.completedAt;
      existing.updatedAt = new Date();
    }
    return existing;
  }

  async getOrCreateLearningPreferences(
    studentId: string,
  ): Promise<StudentLearningPreferencesRecord> {
    let pref = this.prefs.get(studentId);
    if (!pref) {
      pref = {
        id: randomUUID(),
        studentId,
        preferredLanguage: 'en',
        preferredLearningFormat: 'HYBRID',
        preferredStudyTime: 'EVENING',
        accessibilityPreferences: {},
        notificationPreferences: {},
        updatedAt: new Date(),
      };
      this.prefs.set(studentId, pref);
    }
    return pref;
  }

  async updateLearningPreferences(
    studentId: string,
    input: Partial<
      Omit<StudentLearningPreferencesRecord, 'id' | 'studentId' | 'updatedAt'>
    >,
  ): Promise<StudentLearningPreferencesRecord> {
    const pref = await this.getOrCreateLearningPreferences(studentId);
    Object.assign(pref, input, { updatedAt: new Date() });
    return pref;
  }
}
