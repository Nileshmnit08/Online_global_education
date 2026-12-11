import { randomUUID } from 'crypto';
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
} from '../interfaces/parents.interfaces';

export class InMemoryParentsRepository implements IParentsRepository {
  private readonly profiles = new Map<string, ParentProfileRecord>();
  private readonly invitations = new Map<string, GuardianInvitationRecord>();
  private readonly relationships = new Map<string, StudentGuardianRelationshipRecord>();
  private readonly permissions = new Map<string, GuardianAccessPermissionRecord[]>();
  private readonly consents: GuardianConsentRecord[] = [];
  private readonly dashboardPreferences = new Map<string, ParentDashboardPreferenceRecord>();
  private readonly accessLogs: ParentDashboardAccessLogRecord[] = [];

  async getParentProfile(userId: string): Promise<ParentProfileRecord | null> {
    return this.profiles.get(userId) ?? null;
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
    const existing = this.profiles.get(userId);
    const now = new Date();
    const record: ParentProfileRecord = {
      id: existing?.id ?? randomUUID(),
      userId,
      guardianStatus: data.guardianStatus ?? existing?.guardianStatus ?? 'ACTIVE',
      preferredLanguage:
        data.preferredLanguage !== undefined
          ? data.preferredLanguage
          : (existing?.preferredLanguage ?? null),
      timezone: data.timezone !== undefined ? data.timezone : (existing?.timezone ?? null),
      contactPreferences:
        data.contactPreferences !== undefined
          ? data.contactPreferences
          : (existing?.contactPreferences ?? {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.profiles.set(userId, record);
    return record;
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
    const record: GuardianInvitationRecord = {
      id: randomUUID(),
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
      acceptedAt: null,
      createdAt: new Date(),
    };
    this.invitations.set(record.id, record);
    return record;
  }

  async findInvitationByTokenHash(tokenHash: string): Promise<GuardianInvitationRecord | null> {
    return (
      Array.from(this.invitations.values()).find((i) => i.invitationTokenHash === tokenHash) ?? null
    );
  }

  async findInvitationById(id: string): Promise<GuardianInvitationRecord | null> {
    return this.invitations.get(id) ?? null;
  }

  async listInvitationsForUser(userId: string): Promise<GuardianInvitationRecord[]> {
    return Array.from(this.invitations.values()).filter(
      (i) => i.studentId === userId || i.guardianUserId === userId || i.invitedBy === userId,
    );
  }

  async updateInvitationStatus(
    id: string,
    status: GuardianInvitationRecord['invitationStatus'],
    acceptedAt?: Date | null,
    guardianUserId?: string | null,
  ): Promise<GuardianInvitationRecord> {
    const existing = this.invitations.get(id)!;
    const updated: GuardianInvitationRecord = {
      ...existing,
      invitationStatus: status,
      acceptedAt: acceptedAt !== undefined ? acceptedAt : existing.acceptedAt,
      guardianUserId: guardianUserId !== undefined ? guardianUserId : existing.guardianUserId,
    };
    this.invitations.set(id, updated);
    return updated;
  }

  async findActiveOrPendingRelationship(
    studentId: string,
    guardianUserId: string,
  ): Promise<StudentGuardianRelationshipRecord | null> {
    return (
      Array.from(this.relationships.values()).find(
        (r) =>
          r.studentId === studentId &&
          r.guardianUserId === guardianUserId &&
          ['INVITED', 'PENDING_VERIFICATION', 'PENDING_CONSENT', 'ACTIVE', 'SUSPENDED'].includes(
            r.accessStatus,
          ),
      ) ?? null
    );
  }

  async findRelationshipById(id: string): Promise<StudentGuardianRelationshipRecord | null> {
    return this.relationships.get(id) ?? null;
  }

  async listRelationshipsForGuardian(
    guardianUserId: string,
  ): Promise<StudentGuardianRelationshipRecord[]> {
    return Array.from(this.relationships.values()).filter(
      (r) => r.guardianUserId === guardianUserId,
    );
  }

  async listRelationshipsForStudent(
    studentId: string,
  ): Promise<StudentGuardianRelationshipRecord[]> {
    return Array.from(this.relationships.values()).filter((r) => r.studentId === studentId);
  }

  async createRelationship(data: {
    studentId: string;
    guardianUserId: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: GuardianAccessStatus;
    requestedBy: string;
  }): Promise<StudentGuardianRelationshipRecord> {
    const now = new Date();
    const record: StudentGuardianRelationshipRecord = {
      id: randomUUID(),
      studentId: data.studentId,
      guardianUserId: data.guardianUserId,
      relationshipType: data.relationshipType,
      isPrimaryGuardian: data.isPrimaryGuardian,
      accessStatus: data.accessStatus,
      requestedBy: data.requestedBy,
      verifiedAt: null,
      activatedAt: null,
      revokedAt: null,
      revokedBy: null,
      revocationReason: null,
      createdAt: now,
      updatedAt: now,
    };
    this.relationships.set(record.id, record);
    return record;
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
    const existing = this.relationships.get(id)!;
    const updated: StudentGuardianRelationshipRecord = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.relationships.set(id, updated);
    return updated;
  }

  async getPermissionsForRelationship(
    relationshipId: string,
  ): Promise<GuardianAccessPermissionRecord[]> {
    return this.permissions.get(relationshipId) ?? [];
  }

  async upsertPermissions(
    relationshipId: string,
    items: Array<{ permissionCode: string; permissionStatus: 'GRANTED' | 'REVOKED' }>,
  ): Promise<GuardianAccessPermissionRecord[]> {
    const existing = [...(this.permissions.get(relationshipId) ?? [])];
    const now = new Date();
    for (const item of items) {
      const idx = existing.findIndex((p) => p.permissionCode === item.permissionCode);
      const next: GuardianAccessPermissionRecord = {
        id: idx >= 0 ? existing[idx].id : randomUUID(),
        relationshipId,
        permissionCode: item.permissionCode,
        permissionStatus: item.permissionStatus,
        grantedAt: idx >= 0 ? existing[idx].grantedAt : now,
        revokedAt: item.permissionStatus === 'REVOKED' ? now : null,
        updatedAt: now,
      };
      if (idx >= 0) {
        existing[idx] = next;
      } else {
        existing.push(next);
      }
    }
    this.permissions.set(relationshipId, existing);
    return existing;
  }

  async listConsents(studentId: string, guardianUserId?: string): Promise<GuardianConsentRecord[]> {
    return this.consents.filter(
      (c) => c.studentId === studentId && (!guardianUserId || c.guardianUserId === guardianUserId),
    );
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
    const now = new Date();
    const record: GuardianConsentRecord = {
      id: randomUUID(),
      studentId: data.studentId,
      guardianUserId: data.guardianUserId,
      relationshipId: data.relationshipId,
      consentType: data.consentType,
      consentVersion: data.consentVersion,
      consentStatus: data.consentStatus,
      jurisdictionCode: data.jurisdictionCode,
      collectedAt: now,
      withdrawnAt: data.withdrawnAt ?? null,
      evidenceReference: data.evidenceReference ?? null,
      createdAt: now,
    };
    this.consents.push(record);
    return record;
  }

  async withdrawActiveConsents(studentId: string, guardianUserId: string): Promise<void> {
    const now = new Date();
    for (const consent of this.consents) {
      if (
        consent.studentId === studentId &&
        consent.guardianUserId === guardianUserId &&
        consent.consentStatus === 'GRANTED'
      ) {
        consent.consentStatus = 'WITHDRAWN';
        consent.withdrawnAt = now;
      }
    }
  }

  async getDashboardPreferences(
    parentUserId: string,
  ): Promise<ParentDashboardPreferenceRecord | null> {
    return this.dashboardPreferences.get(parentUserId) ?? null;
  }

  async upsertDashboardPreferences(
    parentUserId: string,
    data: Partial<{
      defaultStudentId: string | null;
      defaultAcademicContextId: string | null;
      preferredDashboardLayout: Record<string, unknown>;
    }>,
  ): Promise<ParentDashboardPreferenceRecord> {
    const existing = this.dashboardPreferences.get(parentUserId);
    const now = new Date();
    const record: ParentDashboardPreferenceRecord = {
      id: existing?.id ?? randomUUID(),
      parentUserId,
      defaultStudentId:
        data.defaultStudentId !== undefined
          ? data.defaultStudentId
          : (existing?.defaultStudentId ?? null),
      defaultAcademicContextId:
        data.defaultAcademicContextId !== undefined
          ? data.defaultAcademicContextId
          : (existing?.defaultAcademicContextId ?? null),
      preferredDashboardLayout:
        data.preferredDashboardLayout !== undefined
          ? data.preferredDashboardLayout
          : (existing?.preferredDashboardLayout ?? {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.dashboardPreferences.set(parentUserId, record);
    return record;
  }

  async recordDashboardAccessLog(data: {
    parentUserId: string;
    studentId: string;
    resourceType: string;
    accessAction?: string;
    requestId?: string | null;
  }): Promise<ParentDashboardAccessLogRecord> {
    const record: ParentDashboardAccessLogRecord = {
      id: randomUUID(),
      parentUserId: data.parentUserId,
      studentId: data.studentId,
      resourceType: data.resourceType,
      accessAction: data.accessAction ?? 'VIEW',
      accessedAt: new Date(),
      requestId: data.requestId ?? null,
    };
    this.accessLogs.push(record);
    return record;
  }

  async listDashboardAccessLogs(
    parentUserId: string,
    studentId?: string,
  ): Promise<ParentDashboardAccessLogRecord[]> {
    return this.accessLogs.filter(
      (l) => l.parentUserId === parentUserId && (!studentId || l.studentId === studentId),
    );
  }
}
