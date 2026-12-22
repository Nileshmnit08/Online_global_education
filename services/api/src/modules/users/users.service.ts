import {
  BadRequestException,
  Inject,
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  STORAGE_PROVIDER,
  StorageProviderInterface,
} from '../../integrations/storage/storage-provider.interface';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../authorization/interfaces/authorization.interfaces';
import { assertMayManage } from '../authorization/account-access';
import {
  AuthenticatedUser,
  IDENTITY_REPOSITORY,
  IIdentityRepository,
} from '../identity/interfaces/identity.interfaces';
import {
  SearchUsersQueryDto,
  UpdateAccountStatusDto,
  UpdatePreferencesDto,
  UpdateProfileDto,
  UploadProfilePhotoDto,
} from './dto/users.dto';
import {
  AdminUserSummary,
  IUsersRepository,
  RoleProfilesBundle,
  USERS_REPOSITORY,
  UserPreferencesRecord,
  UserProfileRecord,
} from './interfaces/users.interfaces';
import {
  ProfileCompletionOutput,
  ProfileCompletionService,
} from './profile-completion.service';

@Injectable()
export class UsersService {
  private readonly maxPhotoSizeBytes: number;

  constructor(
    @Inject(USERS_REPOSITORY) private readonly usersRepo: IUsersRepository,
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly authzRepo: IAuthorizationRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProviderInterface,
    private readonly completionService: ProfileCompletionService,
    configService: ConfigService,
  ) {
    this.maxPhotoSizeBytes = Number(
      configService.get<number>('MAX_PROFILE_PHOTO_BYTES', 5 * 1024 * 1024),
    );
  }

  async getOwnProfile(userId: string) {
    const user = await this.identityRepo.findUserById(userId);
    if (!user) throw new NotFoundException('User not found');
    const profile = await this.usersRepo.getProfileByUserId(userId);

    return {
      userId: user.id,
      email: user.email,
      mobileNumber: user.mobileNumber,
      emailVerified: Boolean(user.emailVerifiedAt),
      mobileVerified: Boolean(user.mobileVerifiedAt),
      accountStatus: user.accountStatus,
      roles: user.roles,
      createdAt: user.createdAt,
      profile,
    };
  }

  async updateOwnProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<UserProfileRecord> {
    return this.usersRepo.upsertProfile(userId, {
      ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
      ...(dto.middleName !== undefined ? { middleName: dto.middleName } : {}),
      ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
      ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
      ...(dto.dateOfBirth !== undefined
        ? { dateOfBirth: new Date(dto.dateOfBirth) }
        : {}),
      ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
      ...(dto.countryCode !== undefined ? { countryCode: dto.countryCode } : {}),
      ...(dto.state !== undefined ? { state: dto.state } : {}),
      ...(dto.city !== undefined ? { city: dto.city } : {}),
      ...(dto.preferredLanguage !== undefined
        ? { preferredLanguage: dto.preferredLanguage }
        : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
    });
  }

  async getPreferences(userId: string): Promise<UserPreferencesRecord> {
    const existing = await this.usersRepo.getPreferencesByUserId(userId);
    if (existing) return existing;
    return this.usersRepo.upsertPreferences(userId, {});
  }

  async updatePreferences(
    userId: string,
    dto: UpdatePreferencesDto,
  ): Promise<UserPreferencesRecord> {
    return this.usersRepo.upsertPreferences(userId, dto);
  }

  async uploadProfilePhoto(userId: string, dto: UploadProfilePhotoDto) {
    const buffer = Buffer.from(dto.contentBase64, 'base64');
    const stored = await this.storage.uploadValidatedFile({
      userId,
      folder: 'profile-photos',
      buffer,
      mimeType: dto.mimeType,
      isPrivate: false,
      maxSizeBytes: this.maxPhotoSizeBytes,
    });

    await this.usersRepo.upsertProfile(userId, { profilePhotoId: stored.fileId });
    const signedUrl = await this.storage.getSignedUrl(stored.storageKey, 900);
    return {
      fileId: stored.fileId,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      url: signedUrl,
    };
  }

  async removeProfilePhoto(userId: string): Promise<{ removed: true }> {
    await this.usersRepo.upsertProfile(userId, { profilePhotoId: null });
    return { removed: true };
  }

  async getRoleProfiles(userId: string): Promise<RoleProfilesBundle> {
    const user = await this.identityRepo.findUserById(userId);
    if (!user) throw new NotFoundException('User not found');

    for (const roleCode of user.roles) {
      await this.usersRepo.ensureRoleProfile(userId, roleCode);
    }

    return this.usersRepo.getRoleProfiles(userId);
  }

  async getProfileCompletion(
    userId: string,
    activeRole?: string,
  ): Promise<ProfileCompletionOutput> {
    const user = await this.identityRepo.findUserById(userId);
    if (!user) throw new NotFoundException('User not found');
    const profile = await this.usersRepo.getProfileByUserId(userId);
    const roleProfiles = await this.usersRepo.getRoleProfiles(userId);

    const hasRoleSpecificDetails = Boolean(
      roleProfiles.studentProfile ||
        roleProfiles.parentProfile ||
        roleProfiles.tutorProfile ||
        roleProfiles.teacherProfile ||
        roleProfiles.adminProfile,
    );

    return this.completionService.calculate(
      {
        roles: user.roles,
        firstName: profile?.firstName,
        lastName: profile?.lastName,
        profilePhotoId: profile?.profilePhotoId,
        emailVerified: Boolean(user.emailVerifiedAt),
        mobileVerified: Boolean(user.mobileVerifiedAt),
        countryCode: profile?.countryCode,
        city: profile?.city,
        preferredLanguage: profile?.preferredLanguage,
        timezone: profile?.timezone,
        hasRoleSpecificDetails,
      },
      activeRole,
    );
  }

  async getAuthorizedUserProfile(targetUserId: string) {
    return this.getOwnProfile(targetUserId);
  }

  async updateAccountStatus(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: UpdateAccountStatusDto,
  ): Promise<{ updated: true; status: string }> {
    const target = await this.identityRepo.findUserById(targetUserId);
    if (!target) throw new NotFoundException('User not found');
    if (targetUserId === actor.userId) {
      throw new ForbiddenException('You cannot change the status of your own account.');
    }
    assertMayManage(actor, target.roles);
    if (dto.status === 'ACTIVE' && !target.passwordHash) {
      throw new BadRequestException('This person has not set a password yet. Resend the invitation instead.');
    }

    const revokeSessions = ['SUSPENDED', 'LOCKED', 'CLOSED'].includes(dto.status);
    // Taking someone's access away is on record against them, so it says why.
    const reason = dto.reason?.trim() || null;
    if (revokeSessions && !reason) {
      throw new BadRequestException('Give a reason to deactivate an account.');
    }
    await this.usersRepo.updateAccountStatus(targetUserId, dto.status, revokeSessions);

    await this.authzRepo.recordAuditLog({
      actorUserId: actor.userId,
      targetUserId,
      action: 'ACCOUNT_STATUS_UPDATED',
      resourceType: 'USER',
      resourceId: targetUserId,
      oldValue: { accountStatus: target.accountStatus },
      newValue: { accountStatus: dto.status, reason },
    });

    return { updated: true, status: dto.status };
  }

  async searchUsers(query: SearchUsersQueryDto): Promise<AdminUserSummary[]> {
    return this.usersRepo.searchUsers(query);
  }
}
