export const PARENTS_REPOSITORY = Symbol('PARENTS_REPOSITORY');

export const GUARDIAN_RELATIONSHIP_TYPES = [
  'MOTHER',
  'FATHER',
  'LEGAL_GUARDIAN',
  'OTHER_AUTHORISED_GUARDIAN',
] as const;

export type GuardianRelationshipType =
  (typeof GUARDIAN_RELATIONSHIP_TYPES)[number] | (string & {});

export const GUARDIAN_ACCESS_STATUSES = [
  'INVITED',
  'PENDING_VERIFICATION',
  'PENDING_CONSENT',
  'ACTIVE',
  'SUSPENDED',
  'REVOKED',
  'EXPIRED',
] as const;

export type GuardianAccessStatus = (typeof GUARDIAN_ACCESS_STATUSES)[number];

export const GUARDIAN_PERMISSION_CODES = [
  'VIEW_PROFILE',
  'VIEW_ENROLMENT',
  'VIEW_ATTENDANCE',
  'VIEW_ASSIGNMENTS',
  'VIEW_RESULTS',
  'VIEW_PROGRESS',
  'VIEW_FEES',
  'MANAGE_CONSENT',
  'RECEIVE_NOTIFICATIONS',
] as const;

export type GuardianPermissionCode = (typeof GUARDIAN_PERMISSION_CODES)[number];

/**
 * Default academic permissions granted upon verified + consented activation.
 * Financial (VIEW_FEES) and administrative consent permissions are never inferred.
 */
export const DEFAULT_ACADEMIC_GUARDIAN_PERMISSIONS: GuardianPermissionCode[] = [
  'VIEW_PROFILE',
  'VIEW_ENROLMENT',
  'VIEW_PROGRESS',
  'RECEIVE_NOTIFICATIONS',
];

export interface ParentProfileRecord {
  id: string;
  userId: string;
  guardianStatus: string;
  preferredLanguage: string | null;
  timezone: string | null;
  contactPreferences: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface StudentGuardianRelationshipRecord {
  id: string;
  studentId: string;
  guardianUserId: string;
  relationshipType: string;
  isPrimaryGuardian: boolean;
  accessStatus: GuardianAccessStatus;
  requestedBy: string;
  verifiedAt: Date | null;
  activatedAt: Date | null;
  revokedAt: Date | null;
  revokedBy: string | null;
  revocationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface GuardianInvitationRecord {
  id: string;
  studentId: string;
  guardianUserId: string | null;
  guardianEmail: string | null;
  guardianMobile: string | null;
  relationshipType: string;
  invitationTokenHash: string;
  invitedBy: string;
  invitationDirection: 'PARENT_TO_STUDENT' | 'STUDENT_TO_PARENT';
  invitationStatus: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED' | 'DECLINED';
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
}

export interface GuardianConsentRecord {
  id: string;
  studentId: string;
  guardianUserId: string;
  relationshipId: string | null;
  consentType: string;
  consentVersion: string;
  consentStatus: 'GRANTED' | 'WITHDRAWN' | 'EXPIRED';
  jurisdictionCode: string;
  collectedAt: Date;
  withdrawnAt: Date | null;
  evidenceReference: string | null;
  createdAt: Date;
}

export interface GuardianAccessPermissionRecord {
  id: string;
  relationshipId: string;
  permissionCode: string;
  permissionStatus: 'GRANTED' | 'REVOKED';
  grantedAt: Date;
  revokedAt: Date | null;
  updatedAt: Date;
}

export interface ParentDashboardPreferenceRecord {
  id: string;
  parentUserId: string;
  defaultStudentId: string | null;
  defaultAcademicContextId: string | null;
  preferredDashboardLayout: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ParentDashboardAccessLogRecord {
  id: string;
  parentUserId: string;
  studentId: string;
  resourceType: string;
  accessAction: string;
  accessedAt: Date;
  requestId: string | null;
}

export interface IParentsRepository {
  getParentProfile(userId: string): Promise<ParentProfileRecord | null>;
  upsertParentProfile(
    userId: string,
    data: Partial<{
      guardianStatus: string;
      preferredLanguage: string | null;
      timezone: string | null;
      contactPreferences: Record<string, unknown>;
    }>,
  ): Promise<ParentProfileRecord>;

  createInvitation(data: {
    studentId: string;
    guardianUserId: string | null;
    guardianEmail: string | null;
    guardianMobile: string | null;
    relationshipType: string;
    invitationTokenHash: string;
    invitedBy: string;
    invitationDirection: 'PARENT_TO_STUDENT' | 'STUDENT_TO_PARENT';
    expiresAt: Date;
  }): Promise<GuardianInvitationRecord>;

  findInvitationByTokenHash(tokenHash: string): Promise<GuardianInvitationRecord | null>;
  findInvitationById(id: string): Promise<GuardianInvitationRecord | null>;
  listInvitationsForUser(userId: string): Promise<GuardianInvitationRecord[]>;
  updateInvitationStatus(
    id: string,
    status: GuardianInvitationRecord['invitationStatus'],
    acceptedAt?: Date | null,
    guardianUserId?: string | null,
  ): Promise<GuardianInvitationRecord>;

  findActiveOrPendingRelationship(
    studentId: string,
    guardianUserId: string,
  ): Promise<StudentGuardianRelationshipRecord | null>;
  findRelationshipById(id: string): Promise<StudentGuardianRelationshipRecord | null>;
  listRelationshipsForGuardian(guardianUserId: string): Promise<StudentGuardianRelationshipRecord[]>;
  listRelationshipsForStudent(studentId: string): Promise<StudentGuardianRelationshipRecord[]>;
  createRelationship(data: {
    studentId: string;
    guardianUserId: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: GuardianAccessStatus;
    requestedBy: string;
  }): Promise<StudentGuardianRelationshipRecord>;
  updateRelationship(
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
  ): Promise<StudentGuardianRelationshipRecord>;

  getPermissionsForRelationship(relationshipId: string): Promise<GuardianAccessPermissionRecord[]>;
  upsertPermissions(
    relationshipId: string,
    items: Array<{ permissionCode: string; permissionStatus: 'GRANTED' | 'REVOKED' }>,
  ): Promise<GuardianAccessPermissionRecord[]>;

  listConsents(studentId: string, guardianUserId?: string): Promise<GuardianConsentRecord[]>;
  createConsent(data: {
    studentId: string;
    guardianUserId: string;
    relationshipId: string | null;
    consentType: string;
    consentVersion: string;
    consentStatus: 'GRANTED' | 'WITHDRAWN' | 'EXPIRED';
    jurisdictionCode: string;
    withdrawnAt?: Date | null;
    evidenceReference?: string | null;
  }): Promise<GuardianConsentRecord>;
  withdrawActiveConsents(studentId: string, guardianUserId: string): Promise<void>;

  getDashboardPreferences(parentUserId: string): Promise<ParentDashboardPreferenceRecord | null>;
  upsertDashboardPreferences(
    parentUserId: string,
    data: Partial<{
      defaultStudentId: string | null;
      defaultAcademicContextId: string | null;
      preferredDashboardLayout: Record<string, unknown>;
    }>,
  ): Promise<ParentDashboardPreferenceRecord>;
  recordDashboardAccessLog(data: {
    parentUserId: string;
    studentId: string;
    resourceType: string;
    accessAction?: string;
    requestId?: string | null;
  }): Promise<ParentDashboardAccessLogRecord>;
  listDashboardAccessLogs(
    parentUserId: string,
    studentId?: string,
  ): Promise<ParentDashboardAccessLogRecord[]>;
}
