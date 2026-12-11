import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  GuardianAccessPermissionRecord,
  GuardianAccessStatus,
  GuardianConsentRecord,
  GuardianInvitationRecord,
  IParentsRepository,
  ParentDashboardAccessLogRecord,
  ParentDashboardPreferenceRecord,
  ParentProfileRecord,
  StudentGuardianRelationshipRecord,
} from './interfaces/parents.interfaces';

@Injectable()
export class ParentsRepository implements IParentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getParentProfile(userId: string): Promise<ParentProfileRecord | null> {
    const row = await this.prisma.parentProfile.findUnique({ where: { userId } });
    return row ? this.mapParentProfile(row) : null;
  }

  async upsertParentProfile(
    userId: string,
    data: Partial<{
      guardianStatus: string;
      preferredLanguage: string | null;
      timezone: string | null;
      contactPreferences: Record<string, unknown>;
    }>,
  ): Promise<ParentProfileRecord> {
    const row = await this.prisma.parentProfile.upsert({
      where: { userId },
      create: {
        userId,
        guardianStatus: data.guardianStatus ?? 'ACTIVE',
        preferredLanguage: data.preferredLanguage ?? null,
        timezone: data.timezone ?? null,
        contactPreferences: (data.contactPreferences ?? {}) as Prisma.InputJsonValue,
      },
      update: {
        ...(data.guardianStatus !== undefined ? { guardianStatus: data.guardianStatus } : {}),
        ...(data.preferredLanguage !== undefined
          ? { preferredLanguage: data.preferredLanguage }
          : {}),
        ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
        ...(data.contactPreferences !== undefined
          ? { contactPreferences: data.contactPreferences as Prisma.InputJsonValue }
          : {}),
      },
    });
    return this.mapParentProfile(row);
  }

  async createInvitation(data: {
    studentId: string;
    guardianUserId: string | null;
    guardianEmail: string | null;
    guardianMobile: string | null;
    relationshipType: string;
    invitationTokenHash: string;
    invitedBy: string;
    invitationDirection: 'PARENT_TO_STUDENT' | 'STUDENT_TO_PARENT';
    expiresAt: Date;
  }): Promise<GuardianInvitationRecord> {
    const row = await this.prisma.guardianInvitation.create({
      data: {
        studentId: data.studentId,
        guardianUserId: data.guardianUserId,
        guardianEmail: data.guardianEmail,
        guardianMobile: data.guardianMobile,
        relationshipType: data.relationshipType,
        invitationTokenHash: data.invitationTokenHash,
        invitedBy: data.invitedBy,
        invitationDirection: data.invitationDirection,
        invitationStatus: 'PENDING',
        expiresAt: data.expiresAt,
      },
    });
    return this.mapInvitation(row);
  }

  async findInvitationByTokenHash(tokenHash: string): Promise<GuardianInvitationRecord | null> {
    const row = await this.prisma.guardianInvitation.findUnique({
      where: { invitationTokenHash: tokenHash },
    });
    return row ? this.mapInvitation(row) : null;
  }

  async findInvitationById(id: string): Promise<GuardianInvitationRecord | null> {
    const row = await this.prisma.guardianInvitation.findUnique({ where: { id } });
    return row ? this.mapInvitation(row) : null;
  }

  async listInvitationsForUser(userId: string): Promise<GuardianInvitationRecord[]> {
    const rows = await this.prisma.guardianInvitation.findMany({
      where: {
        OR: [{ studentId: userId }, { guardianUserId: userId }, { invitedBy: userId }],
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapInvitation(r));
  }

  async updateInvitationStatus(
    id: string,
    status: GuardianInvitationRecord['invitationStatus'],
    acceptedAt?: Date | null,
    guardianUserId?: string | null,
  ): Promise<GuardianInvitationRecord> {
    const row = await this.prisma.guardianInvitation.update({
      where: { id },
      data: {
        invitationStatus: status,
        ...(acceptedAt !== undefined ? { acceptedAt } : {}),
        ...(guardianUserId !== undefined ? { guardianUserId } : {}),
      },
    });
    return this.mapInvitation(row);
  }

  async findActiveOrPendingRelationship(
    studentId: string,
    guardianUserId: string,
  ): Promise<StudentGuardianRelationshipRecord | null> {
    const row = await this.prisma.studentGuardianRelationship.findFirst({
      where: {
        studentId,
        guardianUserId,
        accessStatus: {
          in: ['INVITED', 'PENDING_VERIFICATION', 'PENDING_CONSENT', 'ACTIVE', 'SUSPENDED'],
        },
      },
    });
    return row ? this.mapRelationship(row) : null;
  }

  async findRelationshipById(id: string): Promise<StudentGuardianRelationshipRecord | null> {
    const row = await this.prisma.studentGuardianRelationship.findUnique({ where: { id } });
    return row ? this.mapRelationship(row) : null;
  }

  async listRelationshipsForGuardian(
    guardianUserId: string,
  ): Promise<StudentGuardianRelationshipRecord[]> {
    const rows = await this.prisma.studentGuardianRelationship.findMany({
      where: { guardianUserId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapRelationship(r));
  }

  async listRelationshipsForStudent(
    studentId: string,
  ): Promise<StudentGuardianRelationshipRecord[]> {
    const rows = await this.prisma.studentGuardianRelationship.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapRelationship(r));
  }

  async createRelationship(data: {
    studentId: string;
    guardianUserId: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: GuardianAccessStatus;
    requestedBy: string;
  }): Promise<StudentGuardianRelationshipRecord> {
    const row = await this.prisma.studentGuardianRelationship.create({
      data: {
        studentId: data.studentId,
        guardianUserId: data.guardianUserId,
        relationshipType: data.relationshipType,
        isPrimaryGuardian: data.isPrimaryGuardian,
        accessStatus: data.accessStatus,
        requestedBy: data.requestedBy,
      },
    });
    return this.mapRelationship(row);
  }

  async updateRelationship(
    id: string,
    data: Partial<{
      relationshipType: string;
      isPrimaryGuardian: boolean;
      accessStatus: GuardianAccessStatus;
      verifiedAt: Date | null;
      activatedAt: Date | null;
      revokedAt: Date | null;
      revokedBy: string | null;
      revocationReason: string | null;
    }>,
  ): Promise<StudentGuardianRelationshipRecord> {
    const row = await this.prisma.studentGuardianRelationship.update({
      where: { id },
      data,
    });
    return this.mapRelationship(row);
  }

  async getPermissionsForRelationship(
    relationshipId: string,
  ): Promise<GuardianAccessPermissionRecord[]> {
    const rows = await this.prisma.guardianAccessPermission.findMany({
      where: { relationshipId },
      orderBy: { permissionCode: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      relationshipId: r.relationshipId,
      permissionCode: r.permissionCode,
      permissionStatus: r.permissionStatus as 'GRANTED' | 'REVOKED',
      grantedAt: r.grantedAt,
      revokedAt: r.revokedAt,
      updatedAt: r.updatedAt,
    }));
  }

  async upsertPermissions(
    relationshipId: string,
    items: Array<{ permissionCode: string; permissionStatus: 'GRANTED' | 'REVOKED' }>,
  ): Promise<GuardianAccessPermissionRecord[]> {
    const now = new Date();
    for (const item of items) {
      await this.prisma.guardianAccessPermission.upsert({
        where: {
          relationshipId_permissionCode: {
            relationshipId,
            permissionCode: item.permissionCode,
          },
        },
        create: {
          relationshipId,
          permissionCode: item.permissionCode,
          permissionStatus: item.permissionStatus,
          grantedAt: now,
          revokedAt: item.permissionStatus === 'REVOKED' ? now : null,
        },
        update: {
          permissionStatus: item.permissionStatus,
          ...(item.permissionStatus === 'GRANTED'
            ? { grantedAt: now, revokedAt: null }
            : { revokedAt: now }),
        },
      });
    }
    return this.getPermissionsForRelationship(relationshipId);
  }

  async listConsents(studentId: string, guardianUserId?: string): Promise<GuardianConsentRecord[]> {
    const rows = await this.prisma.guardianConsent.findMany({
      where: {
        studentId,
        ...(guardianUserId ? { guardianUserId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      guardianUserId: r.guardianUserId,
      relationshipId: r.relationshipId,
      consentType: r.consentType,
      consentVersion: r.consentVersion,
      consentStatus: r.consentStatus as 'GRANTED' | 'WITHDRAWN' | 'EXPIRED',
      jurisdictionCode: r.jurisdictionCode,
      collectedAt: r.collectedAt,
      withdrawnAt: r.withdrawnAt,
      evidenceReference: r.evidenceReference,
      createdAt: r.createdAt,
    }));
  }

  async createConsent(data: {
    studentId: string;
    guardianUserId: string;
    relationshipId: string | null;
    consentType: string;
    consentVersion: string;
    consentStatus: 'GRANTED' | 'WITHDRAWN' | 'EXPIRED';
    jurisdictionCode: string;
    withdrawnAt?: Date | null;
    evidenceReference?: string | null;
  }): Promise<GuardianConsentRecord> {
    const row = await this.prisma.guardianConsent.create({
      data: {
        studentId: data.studentId,
        guardianUserId: data.guardianUserId,
        relationshipId: data.relationshipId,
        consentType: data.consentType,
        consentVersion: data.consentVersion,
        consentStatus: data.consentStatus,
        jurisdictionCode: data.jurisdictionCode,
        withdrawnAt: data.withdrawnAt ?? null,
        evidenceReference: data.evidenceReference ?? null,
      },
    });
    return {
      id: row.id,
      studentId: row.studentId,
      guardianUserId: row.guardianUserId,
      relationshipId: row.relationshipId,
      consentType: row.consentType,
      consentVersion: row.consentVersion,
      consentStatus: row.consentStatus as 'GRANTED' | 'WITHDRAWN' | 'EXPIRED',
      jurisdictionCode: row.jurisdictionCode,
      collectedAt: row.collectedAt,
      withdrawnAt: row.withdrawnAt,
      evidenceReference: row.evidenceReference,
      createdAt: row.createdAt,
    };
  }

  async withdrawActiveConsents(studentId: string, guardianUserId: string): Promise<void> {
    await this.prisma.guardianConsent.updateMany({
      where: {
        studentId,
        guardianUserId,
        consentStatus: 'GRANTED',
      },
      data: {
        consentStatus: 'WITHDRAWN',
        withdrawnAt: new Date(),
      },
    });
  }

  async getDashboardPreferences(
    parentUserId: string,
  ): Promise<ParentDashboardPreferenceRecord | null> {
    const row = await this.prisma.parentDashboardPreference.findUnique({
      where: { parentUserId },
    });
    if (!row) return null;
    return {
      id: row.id,
      parentUserId: row.parentUserId,
      defaultStudentId: row.defaultStudentId,
      defaultAcademicContextId: row.defaultAcademicContextId,
      preferredDashboardLayout:
        row.preferredDashboardLayout && typeof row.preferredDashboardLayout === 'object'
          ? (row.preferredDashboardLayout as Record<string, unknown>)
          : {},
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async upsertDashboardPreferences(
    parentUserId: string,
    data: Partial<{
      defaultStudentId: string | null;
      defaultAcademicContextId: string | null;
      preferredDashboardLayout: Record<string, unknown>;
    }>,
  ): Promise<ParentDashboardPreferenceRecord> {
    const row = await this.prisma.parentDashboardPreference.upsert({
      where: { parentUserId },
      create: {
        parentUserId,
        defaultStudentId: data.defaultStudentId ?? null,
        defaultAcademicContextId: data.defaultAcademicContextId ?? null,
        preferredDashboardLayout: (data.preferredDashboardLayout ?? {}) as Prisma.InputJsonValue,
      },
      update: {
        ...(data.defaultStudentId !== undefined ? { defaultStudentId: data.defaultStudentId } : {}),
        ...(data.defaultAcademicContextId !== undefined
          ? { defaultAcademicContextId: data.defaultAcademicContextId }
          : {}),
        ...(data.preferredDashboardLayout !== undefined
          ? { preferredDashboardLayout: data.preferredDashboardLayout as Prisma.InputJsonValue }
          : {}),
      },
    });
    return {
      id: row.id,
      parentUserId: row.parentUserId,
      defaultStudentId: row.defaultStudentId,
      defaultAcademicContextId: row.defaultAcademicContextId,
      preferredDashboardLayout:
        row.preferredDashboardLayout && typeof row.preferredDashboardLayout === 'object'
          ? (row.preferredDashboardLayout as Record<string, unknown>)
          : {},
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async recordDashboardAccessLog(data: {
    parentUserId: string;
    studentId: string;
    resourceType: string;
    accessAction?: string;
    requestId?: string | null;
  }): Promise<ParentDashboardAccessLogRecord> {
    const row = await this.prisma.parentDashboardAccessLog.create({
      data: {
        parentUserId: data.parentUserId,
        studentId: data.studentId,
        resourceType: data.resourceType,
        accessAction: data.accessAction ?? 'VIEW',
        requestId: data.requestId ?? null,
      },
    });
    return {
      id: row.id,
      parentUserId: row.parentUserId,
      studentId: row.studentId,
      resourceType: row.resourceType,
      accessAction: row.accessAction,
      accessedAt: row.accessedAt,
      requestId: row.requestId,
    };
  }

  async listDashboardAccessLogs(
    parentUserId: string,
    studentId?: string,
  ): Promise<ParentDashboardAccessLogRecord[]> {
    const rows = await this.prisma.parentDashboardAccessLog.findMany({
      where: {
        parentUserId,
        ...(studentId ? { studentId } : {}),
      },
      orderBy: { accessedAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      parentUserId: r.parentUserId,
      studentId: r.studentId,
      resourceType: r.resourceType,
      accessAction: r.accessAction,
      accessedAt: r.accessedAt,
      requestId: r.requestId,
    }));
  }

  private mapParentProfile(row: {
    id: string;
    userId: string;
    guardianStatus: string;
    preferredLanguage: string | null;
    timezone: string | null;
    contactPreferences: unknown;
    createdAt: Date;
    updatedAt: Date;
  }): ParentProfileRecord {
    return {
      id: row.id,
      userId: row.userId,
      guardianStatus: row.guardianStatus,
      preferredLanguage: row.preferredLanguage,
      timezone: row.timezone,
      contactPreferences:
        row.contactPreferences && typeof row.contactPreferences === 'object'
          ? (row.contactPreferences as Record<string, unknown>)
          : {},
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapInvitation(row: {
    id: string;
    studentId: string;
    guardianUserId: string | null;
    guardianEmail: string | null;
    guardianMobile: string | null;
    relationshipType: string;
    invitationTokenHash: string;
    invitedBy: string;
    invitationDirection: string;
    invitationStatus: string;
    expiresAt: Date;
    acceptedAt: Date | null;
    createdAt: Date;
  }): GuardianInvitationRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      guardianUserId: row.guardianUserId,
      guardianEmail: row.guardianEmail,
      guardianMobile: row.guardianMobile,
      relationshipType: row.relationshipType,
      invitationTokenHash: row.invitationTokenHash,
      invitedBy: row.invitedBy,
      invitationDirection: row.invitationDirection as 'PARENT_TO_STUDENT' | 'STUDENT_TO_PARENT',
      invitationStatus: row.invitationStatus as GuardianInvitationRecord['invitationStatus'],
      expiresAt: row.expiresAt,
      acceptedAt: row.acceptedAt,
      createdAt: row.createdAt,
    };
  }

  private mapRelationship(row: {
    id: string;
    studentId: string;
    guardianUserId: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: string;
    requestedBy: string;
    verifiedAt: Date | null;
    activatedAt: Date | null;
    revokedAt: Date | null;
    revokedBy: string | null;
    revocationReason: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): StudentGuardianRelationshipRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      guardianUserId: row.guardianUserId,
      relationshipType: row.relationshipType,
      isPrimaryGuardian: row.isPrimaryGuardian,
      accessStatus: row.accessStatus as GuardianAccessStatus,
      requestedBy: row.requestedBy,
      verifiedAt: row.verifiedAt,
      activatedAt: row.activatedAt,
      revokedAt: row.revokedAt,
      revokedBy: row.revokedBy,
      revocationReason: row.revocationReason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
