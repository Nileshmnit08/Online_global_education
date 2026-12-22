import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MockStorageAdapter } from '../../../integrations/storage/mock-storage.adapter';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { ProfileCompletionService } from '../profile-completion.service';
import { UsersService } from '../users.service';
import { InMemoryUsersRepository } from './in-memory-users.repository';

describe('UsersService (Unit & Security Tests)', () => {
  let identityRepo: InMemoryIdentityRepository;
  let usersRepo: InMemoryUsersRepository;
  let authzRepo: InMemoryAuthorizationRepository;
  let storage: MockStorageAdapter;
  let service: UsersService;
  let userId: string;

  beforeEach(async () => {
    identityRepo = new InMemoryIdentityRepository();
    usersRepo = new InMemoryUsersRepository(identityRepo);
    authzRepo = new InMemoryAuthorizationRepository();
    storage = new MockStorageAdapter();
    service = new UsersService(
      usersRepo,
      identityRepo,
      authzRepo,
      storage,
      new ProfileCompletionService(),
      new ConfigService({ MAX_PROFILE_PHOTO_BYTES: 1024 * 1024 }),
    );

    const user = await identityRepo.createUserWithRoles({
      email: 'profile@example.com',
      normalizedEmail: 'profile@example.com',
      mobileNumber: '+919876543210',
      normalizedMobile: '+919876543210',
      passwordHash: 'hash',
      roleCodes: ['STUDENT', 'TUTOR'],
    });
    user.emailVerifiedAt = new Date();
    userId = user.id;
  });

  it('updates common profile, preferences, and calculates configurable completion', async () => {
    await service.updateOwnProfile(userId, {
      firstName: 'Aarav',
      lastName: 'Sharma',
      countryCode: 'IN',
      city: 'Bengaluru',
      preferredLanguage: 'en',
      timezone: 'Asia/Kolkata',
    });

    await service.updatePreferences(userId, {
      language: 'en',
      timezone: 'Asia/Kolkata',
      notificationSms: true,
    });

    const prefs = await service.getPreferences(userId);
    expect(prefs.notificationSms).toBe(true);

    const rolesBundle = await service.getRoleProfiles(userId);
    expect(rolesBundle.studentProfile).not.toBeNull();
    expect(rolesBundle.tutorProfile).not.toBeNull();

    const completion = await service.getProfileCompletion(userId, 'STUDENT');
    // Missing only profilePhoto (10%) and mobileVerified (15%) -> 75%
    expect(completion.percentage).toBe(75);
    expect(completion.missingFields).toEqual(['profilePhoto', 'verifiedMobile']);
  });

  it('validates file magic bytes on photo upload and supports removal', async () => {
    // Fake JPEG with invalid magic bytes must fail
    await expect(
      service.uploadProfilePhoto(userId, {
        mimeType: 'image/jpeg',
        contentBase64: Buffer.from('not-a-jpeg').toString('base64'),
      }),
    ).rejects.toThrow(BadRequestException);

    // Valid PNG magic bytes succeed
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const uploaded = await service.uploadProfilePhoto(userId, {
      mimeType: 'image/png',
      contentBase64: validPng.toString('base64'),
    });
    expect(uploaded.fileId).toBeDefined();
    expect(uploaded.url).toContain('expiresIn=900');

    await service.removeProfilePhoto(userId);
    const prof = await usersRepo.getProfileByUserId(userId);
    expect(prof?.profilePhotoId).toBeNull();
  });

  it('suspends account, revokes sessions, increments securityVersion, and records audit log', async () => {
    await identityRepo.createSession({
      userId,
      refreshTokenHash: 'h1',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });

    const admin: AuthenticatedUser = {
      userId: 'admin-1',
      sessionId: 's-1',
      roles: ['SUPER_ADMIN'],
      email: 'admin@example.com',
      mobileNumber: null,
    };

    await service.updateAccountStatus(admin, userId, {
      status: 'SUSPENDED',
      reason: 'Security review',
    });

    expect(identityRepo.users[0].accountStatus).toBe('SUSPENDED');
    expect(identityRepo.users[0].securityVersion).toBe(2);
    expect(identityRepo.sessions[0].revokedAt).not.toBeNull();
    expect(authzRepo.auditLogs[0].action).toBe('ACCOUNT_STATUS_UPDATED');
  });

  it('refuses a change to one’s own status, and to a super administrator by anyone else', async () => {
    const actor = (id: string, role: string): AuthenticatedUser => ({ userId: id, sessionId: 's', roles: [role], email: 'a@example.com', mobileNumber: null });
    await expect(service.updateAccountStatus(actor(userId, 'SUPER_ADMIN'), userId, { status: 'SUSPENDED' })).rejects.toThrow(/your own account/);

    identityRepo.users[0].roles = ['SUPER_ADMIN'];
    await expect(service.updateAccountStatus(actor('manager-1', 'PLATFORM_ADMIN'), userId, { status: 'SUSPENDED' })).rejects.toThrow(/super administrator/);
    expect(identityRepo.users[0].accountStatus).not.toBe('SUSPENDED');
    expect(authzRepo.auditLogs).toHaveLength(0);
  });

  it('will not deactivate an account without a reason, and records the trimmed reason when given', async () => {
    const admin: AuthenticatedUser = { userId: 'admin-2', sessionId: 's-2', roles: ['SUPER_ADMIN'], email: 'admin@example.com', mobileNumber: null };
    for (const reason of [undefined, '', '   ']) {
      await expect(service.updateAccountStatus(admin, userId, { status: 'SUSPENDED', reason })).rejects.toThrow('Give a reason to deactivate an account.');
    }
    expect(identityRepo.users[0].accountStatus).not.toBe('SUSPENDED');
    expect(authzRepo.auditLogs).toHaveLength(0);

    await service.updateAccountStatus(admin, userId, { status: 'SUSPENDED', reason: '  Repeated abuse reports  ' });
    expect(authzRepo.auditLogs[0].newValue).toMatchObject({ accountStatus: 'SUSPENDED', reason: 'Repeated abuse reports' });
  });

  it('does not ask for a reason to reactivate an account', async () => {
    const admin: AuthenticatedUser = { userId: 'admin-2', sessionId: 's-2', roles: ['SUPER_ADMIN'], email: 'admin@example.com', mobileNumber: null };
    await service.updateAccountStatus(admin, userId, { status: 'SUSPENDED', reason: 'Policy review' });
    await expect(service.updateAccountStatus(admin, userId, { status: 'ACTIVE' })).resolves.toEqual({ updated: true, status: 'ACTIVE' });
  });
});
