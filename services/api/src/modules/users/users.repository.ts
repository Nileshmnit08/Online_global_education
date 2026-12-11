import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  AccountLifecycleStatus,
  AdminUserSummary,
  IUsersRepository,
  RoleProfilesBundle,
  UserPreferencesRecord,
  UserProfileRecord,
} from './interfaces/users.interfaces';

@Injectable()
export class UsersRepository implements IUsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getProfileByUserId(userId: string): Promise<UserProfileRecord | null> {
    return this.prisma.userProfile.findUnique({ where: { userId } });
  }

  async upsertProfile(
    userId: string,
    input: Partial<Omit<UserProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<UserProfileRecord> {
    return this.prisma.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        firstName: input.firstName ?? 'User',
        ...input,
      },
      update: input,
    });
  }

  async getPreferencesByUserId(userId: string): Promise<UserPreferencesRecord | null> {
    return this.prisma.userPreference.findUnique({ where: { userId } });
  }

  async upsertPreferences(
    userId: string,
    input: Partial<Omit<UserPreferencesRecord, 'id' | 'userId'>>,
  ): Promise<UserPreferencesRecord> {
    return this.prisma.userPreference.upsert({
      where: { userId },
      create: { userId, ...input },
      update: input,
    });
  }

  async getRoleProfiles(userId: string): Promise<RoleProfilesBundle> {
    const [studentProfile, parentProfile, tutorProfile, teacherProfile, adminProfile] =
      await Promise.all([
        this.prisma.studentProfile.findUnique({ where: { userId } }),
        this.prisma.parentProfile.findUnique({ where: { userId } }),
        this.prisma.tutorProfile.findUnique({ where: { userId } }),
        this.prisma.teacherProfile.findUnique({ where: { userId } }),
        this.prisma.adminProfile.findUnique({ where: { userId } }),
      ]);

    return {
      studentProfile,
      parentProfile,
      tutorProfile,
      teacherProfile,
      adminProfile,
    };
  }

  async ensureRoleProfile(userId: string, roleCode: string): Promise<void> {
    if (roleCode === 'STUDENT') {
      await this.prisma.studentProfile.upsert({
        where: { userId },
        create: { userId, studentCode: `STU-${randomUUID().slice(0, 8).toUpperCase()}` },
        update: {},
      });
    } else if (roleCode === 'PARENT') {
      await this.prisma.parentProfile.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });
    } else if (roleCode === 'TUTOR') {
      await this.prisma.tutorProfile.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });
    } else if (roleCode === 'TEACHER') {
      await this.prisma.teacherProfile.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });
    } else if (
      ['SUPER_ADMIN', 'PLATFORM_ADMIN', 'INSTITUTION_ADMIN', 'FINANCE_ADMIN'].includes(
        roleCode,
      )
    ) {
      await this.prisma.adminProfile.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });
    }
  }

  async updateAccountStatus(
    userId: string,
    status: AccountLifecycleStatus,
    revokeSessions: boolean,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          accountStatus: status,
          ...(revokeSessions ? { securityVersion: { increment: 1 } } : {}),
        },
      });
      if (revokeSessions) {
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });
  }

  async searchUsers(filter: {
    query?: string;
    role?: string;
    status?: string;
    limit?: number;
  }): Promise<AdminUserSummary[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(filter.status ? { accountStatus: filter.status } : {}),
        ...(filter.query
          ? {
              OR: [
                { normalizedEmail: { contains: filter.query.toLowerCase() } },
                { normalizedMobile: { contains: filter.query } },
              ],
            }
          : {}),
        ...(filter.role
          ? { userRoles: { some: { status: 'ACTIVE', role: { code: filter.role } } } }
          : {}),
      },
      include: {
        profile: true,
        userRoles: { where: { status: 'ACTIVE' }, include: { role: true } },
      },
      take: filter.limit ?? 50,
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((u) => ({
      id: u.id,
      email: u.email,
      mobileNumber: u.mobileNumber,
      accountStatus: u.accountStatus,
      emailVerifiedAt: u.emailVerifiedAt,
      mobileVerifiedAt: u.mobileVerifiedAt,
      roles: u.userRoles.map((ur) => ur.role.code),
      firstName: u.profile?.firstName ?? null,
      lastName: u.profile?.lastName ?? null,
      createdAt: u.createdAt,
    }));
  }
}
