import { randomUUID } from 'crypto';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import {
  AccountLifecycleStatus,
  AdminUserSummary,
  IUsersRepository,
  RoleProfilesBundle,
  UserPreferencesRecord,
  UserProfileRecord,
} from '../interfaces/users.interfaces';

export class InMemoryUsersRepository implements IUsersRepository {
  public profiles = new Map<string, UserProfileRecord>();
  public preferences = new Map<string, UserPreferencesRecord>();
  public roleProfiles = new Map<string, RoleProfilesBundle>();

  constructor(private readonly identityRepo: InMemoryIdentityRepository) {}

  async getProfileByUserId(userId: string): Promise<UserProfileRecord | null> {
    return this.profiles.get(userId) ?? null;
  }

  async upsertProfile(
    userId: string,
    input: Partial<Omit<UserProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<UserProfileRecord> {
    const existing = this.profiles.get(userId);
    const updated: UserProfileRecord = {
      id: existing?.id ?? randomUUID(),
      userId,
      firstName: input.firstName ?? existing?.firstName ?? 'User',
      middleName: input.middleName !== undefined ? input.middleName : (existing?.middleName ?? null),
      lastName: input.lastName !== undefined ? input.lastName : (existing?.lastName ?? null),
      displayName:
        input.displayName !== undefined ? input.displayName : (existing?.displayName ?? null),
      dateOfBirth:
        input.dateOfBirth !== undefined ? input.dateOfBirth : (existing?.dateOfBirth ?? null),
      gender: input.gender !== undefined ? input.gender : (existing?.gender ?? null),
      profilePhotoId:
        input.profilePhotoId !== undefined
          ? input.profilePhotoId
          : (existing?.profilePhotoId ?? null),
      countryCode:
        input.countryCode !== undefined ? input.countryCode : (existing?.countryCode ?? null),
      state: input.state !== undefined ? input.state : (existing?.state ?? null),
      city: input.city !== undefined ? input.city : (existing?.city ?? null),
      preferredLanguage:
        input.preferredLanguage !== undefined
          ? input.preferredLanguage
          : (existing?.preferredLanguage ?? null),
      timezone: input.timezone !== undefined ? input.timezone : (existing?.timezone ?? null),
      bio: input.bio !== undefined ? input.bio : (existing?.bio ?? null),
      createdAt: existing?.createdAt ?? new Date(),
      updatedAt: new Date(),
    };
    this.profiles.set(userId, updated);
    return updated;
  }

  async getPreferencesByUserId(userId: string): Promise<UserPreferencesRecord | null> {
    return this.preferences.get(userId) ?? null;
  }

  async upsertPreferences(
    userId: string,
    input: Partial<Omit<UserPreferencesRecord, 'id' | 'userId'>>,
  ): Promise<UserPreferencesRecord> {
    const existing = this.preferences.get(userId);
    const updated: UserPreferencesRecord = {
      id: existing?.id ?? randomUUID(),
      userId,
      language: input.language ?? existing?.language ?? 'en',
      timezone: input.timezone ?? existing?.timezone ?? 'UTC',
      dateFormat: input.dateFormat ?? existing?.dateFormat ?? 'YYYY-MM-DD',
      notificationEmail: input.notificationEmail ?? existing?.notificationEmail ?? true,
      notificationPush: input.notificationPush ?? existing?.notificationPush ?? true,
      notificationSms: input.notificationSms ?? existing?.notificationSms ?? false,
    };
    this.preferences.set(userId, updated);
    return updated;
  }

  async getRoleProfiles(userId: string): Promise<RoleProfilesBundle> {
    return (
      this.roleProfiles.get(userId) ?? {
        studentProfile: null,
        parentProfile: null,
        tutorProfile: null,
        teacherProfile: null,
        adminProfile: null,
      }
    );
  }

  async ensureRoleProfile(userId: string, roleCode: string): Promise<void> {
    const bundle = await this.getRoleProfiles(userId);
    if (roleCode === 'STUDENT' && !bundle.studentProfile) {
      bundle.studentProfile = {
        id: randomUUID(),
        studentCode: `STU-${randomUUID().slice(0, 6).toUpperCase()}`,
        institutionId: null,
        academicStatus: 'ACTIVE',
      };
    } else if (roleCode === 'PARENT' && !bundle.parentProfile) {
      bundle.parentProfile = { id: randomUUID(), guardianStatus: 'PENDING' };
    } else if (roleCode === 'TUTOR' && !bundle.tutorProfile) {
      bundle.tutorProfile = {
        id: randomUUID(),
        professionalBio: null,
        experienceYears: 0,
        verificationStatus: 'PENDING',
        profileStatus: 'DRAFT',
      };
    }
    this.roleProfiles.set(userId, bundle);
  }

  async updateAccountStatus(
    userId: string,
    status: AccountLifecycleStatus,
    revokeSessions: boolean,
  ): Promise<void> {
    const user = this.identityRepo.users.find((u) => u.id === userId);
    if (user) {
      user.accountStatus = status;
      if (revokeSessions) {
        user.securityVersion += 1;
        await this.identityRepo.revokeAllUserSessions(userId);
      }
    }
  }

  async searchUsers(filter: {
    query?: string;
    role?: string;
    status?: string;
  }): Promise<AdminUserSummary[]> {
    return this.identityRepo.users
      .filter((u) => {
        if (filter.status && u.accountStatus !== filter.status) return false;
        if (filter.role && !u.roles.includes(filter.role)) return false;
        if (filter.query) {
          const q = filter.query.toLowerCase();
          if (!u.normalizedEmail?.includes(q) && !u.normalizedMobile?.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .map((u) => {
        const p = this.profiles.get(u.id);
        return {
          id: u.id,
          email: u.email,
          mobileNumber: u.mobileNumber,
          accountStatus: u.accountStatus,
          emailVerifiedAt: u.emailVerifiedAt,
          mobileVerifiedAt: u.mobileVerifiedAt,
          roles: u.roles,
          firstName: p?.firstName ?? null,
          lastName: p?.lastName ?? null,
          createdAt: u.createdAt,
        };
      });
  }
}
