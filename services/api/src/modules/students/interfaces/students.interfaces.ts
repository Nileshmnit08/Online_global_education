export type OnboardingStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export type StepStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

export const ONBOARDING_STEP_CODES = [
  'BASIC_PROFILE',
  'EDUCATION_PATHWAY',
  'ACADEMIC_CONTEXT',
  'ENROLMENT',
  'LEARNING_PREFERENCES',
  'REVIEW_COMPLETE',
] as const;

export type OnboardingStepCode = (typeof ONBOARDING_STEP_CODES)[number];

export interface StudentProfileDetails {
  id: string;
  userId: string;
  studentCode: string;
  institutionId: string | null;
  academicStatus: string;
  onboardingStatus: OnboardingStatus;
  onboardingCompletedAt: Date | null;
  preferredLanguage: string | null;
  timezone: string | null;
  profileCompletionPercentage: number;
  activeEnrolmentId: string | null;
}

export interface StudentOnboardingStepRecord {
  id: string;
  studentId: string;
  stepCode: OnboardingStepCode;
  stepStatus: StepStatus;
  stepPayload: Record<string, unknown>;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface StudentLearningPreferencesRecord {
  id: string;
  studentId: string;
  preferredLanguage: string;
  preferredLearningFormat: string;
  preferredStudyTime: string;
  accessibilityPreferences: Record<string, unknown>;
  notificationPreferences: Record<string, unknown>;
  updatedAt: Date;
}

export interface AcademicContextItem {
  enrolmentId: string;
  enrolmentNumber: string;
  enrolmentType: string;
  pathwayId: string;
  pathwayName: string;
  pathwayType: string;
  educationLevelId: string;
  educationLevelName: string;
  curriculumId: string | null;
  academicYearId: string | null;
  institutionId: string | null;
  status: string;
}

export const STUDENTS_REPOSITORY = Symbol('STUDENTS_REPOSITORY');

export interface IStudentsRepository {
  getOrCreateStudentProfile(userId: string): Promise<StudentProfileDetails>;
  updateStudentProfile(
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
  ): Promise<StudentProfileDetails>;

  listOnboardingSteps(studentId: string): Promise<StudentOnboardingStepRecord[]>;
  upsertOnboardingStep(input: {
    studentId: string;
    stepCode: OnboardingStepCode;
    stepStatus: StepStatus;
    stepPayload: Record<string, unknown>;
    completedAt: Date | null;
  }): Promise<StudentOnboardingStepRecord>;

  getOrCreateLearningPreferences(
    studentId: string,
  ): Promise<StudentLearningPreferencesRecord>;
  updateLearningPreferences(
    studentId: string,
    input: Partial<
      Omit<StudentLearningPreferencesRecord, 'id' | 'studentId' | 'updatedAt'>
    >,
  ): Promise<StudentLearningPreferencesRecord>;
}
