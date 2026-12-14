export const ACCOUNT_LIFECYCLE_STATUSES = [
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'LOCKED',
  'CLOSURE_REQUESTED',
  'CLOSED',
] as const;

export type AccountLifecycleStatus = (typeof ACCOUNT_LIFECYCLE_STATUSES)[number];

export interface UserProfileRecord {
  id: string;
  userId: string;
  firstName: string;
  middleName: string | null;
  lastName: string | null;
  displayName: string | null;
  dateOfBirth: Date | null;
  gender: string | null;
  profilePhotoId: string | null;
  countryCode: string | null;
  state: string | null;
  city: string | null;
  preferredLanguage: string | null;
  timezone: string | null;
  bio: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserPreferencesRecord {
  id: string;
  userId: string;
  language: string;
  timezone: string;
  dateFormat: string;
  notificationEmail: boolean;
  notificationPush: boolean;
  notificationSms: boolean;
}

export interface RoleProfilesBundle {
  studentProfile: {
    id: string;
    studentCode: string;
    institutionId: string | null;
    academicStatus: string;
  } | null;
  parentProfile: {
    id: string;
    guardianStatus: string;
  } | null;
  tutorProfile: {
    id: string;
    professionalBio: string | null;
    experienceYears: number;
    verificationStatus: string;
    profileStatus: string;
  } | null;
  teacherProfile: {
    id: string;
    institutionId: string | null;
    designation: string | null;
    employmentStatus: string;
  } | null;
  adminProfile: {
    id: string;
    department: string | null;
    designation: string | null;
    organisationId: string | null;
    administrativeScope: string;
  } | null;
}

export interface AdminUserSummary {
  id: string;
  email: string | null;
  mobileNumber: string | null;
  accountStatus: string;
  emailVerifiedAt: Date | null;
  mobileVerifiedAt: Date | null;
  roles: string[];
  firstName: string | null;
  lastName: string | null;
  createdAt: Date;
  lastLoginAt?: Date | null;
}

export const USERS_REPOSITORY = Symbol('USERS_REPOSITORY');

export interface IUsersRepository {
  getProfileByUserId(userId: string): Promise<UserProfileRecord | null>;
  upsertProfile(
    userId: string,
    input: Partial<Omit<UserProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<UserProfileRecord>;
  getPreferencesByUserId(userId: string): Promise<UserPreferencesRecord | null>;
  upsertPreferences(
    userId: string,
    input: Partial<Omit<UserPreferencesRecord, 'id' | 'userId'>>,
  ): Promise<UserPreferencesRecord>;
  getRoleProfiles(userId: string): Promise<RoleProfilesBundle>;
  ensureRoleProfile(userId: string, roleCode: string): Promise<void>;
  updateAccountStatus(
    userId: string,
    status: AccountLifecycleStatus,
    revokeSessions: boolean,
  ): Promise<void>;
  searchUsers(filter: {
    query?: string;
    role?: string;
    status?: string;
    group?: string;
    limit?: number;
    offset?: number;
  }): Promise<AdminUserSummary[]>;
}
