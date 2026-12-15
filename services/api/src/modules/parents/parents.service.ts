import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { ACADEMIC_REPOSITORY, IAcademicRepository } from '../academic/interfaces/academic.interfaces';
import { CALENDAR_REPOSITORY, ICalendarRepository } from '../academic/calendar/calendar.interfaces';
import { GROUPS_REPOSITORY, IGroupsRepository } from '../academic/groups/groups.interfaces';
import { ENROLMENT_REPOSITORY, IEnrolmentRepository } from '../enrolments/interfaces/enrolment.interfaces';
import { IDENTITY_REPOSITORY, IIdentityRepository } from '../identity/interfaces/identity.interfaces';
import { IUsersRepository, USERS_REPOSITORY } from '../users/interfaces/users.interfaces';
import {
  AcceptGuardianInvitationDto,
  CreateGuardianInvitationDto,
  RecordGuardianConsentDto,
  RevokeRelationshipDto,
  UpdateGuardianPermissionsDto,
  UpdateParentProfileDto,
  VerifyRelationshipDto,
} from './dto/parents.dto';
import {
  DEFAULT_ACADEMIC_GUARDIAN_PERMISSIONS,
  GUARDIAN_PERMISSION_CODES,
  GuardianPermissionCode,
  IParentsRepository,
  PARENTS_REPOSITORY,
  StudentGuardianRelationshipRecord,
} from './interfaces/parents.interfaces';
import {
  ASSIGNMENT_SUMMARY_PROVIDER,
  AssignmentSummaryProvider,
} from './monitoring/monitoring-providers.interfaces';

@Injectable()
export class ParentsService {
  constructor(
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    @Inject(USERS_REPOSITORY) private readonly usersRepo: IUsersRepository,
    @Inject(ENROLMENT_REPOSITORY) private readonly enrolmentRepo: IEnrolmentRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    @Inject(CALENDAR_REPOSITORY) private readonly calendarRepo: ICalendarRepository,
    @Inject(GROUPS_REPOSITORY) private readonly groupsRepo: IGroupsRepository,
    @Optional()
    @Inject(ASSIGNMENT_SUMMARY_PROVIDER)
    private readonly assignmentProvider?: AssignmentSummaryProvider,
  ) {}

  async getParentProfile(userId: string) {
    const user = await this.identityRepo.findUserById(userId);
    if (!user) {
      throw new NotFoundException('User account not found');
    }
    const commonProfile = await this.usersRepo.getProfileByUserId(userId);
    const parentProfile = await this.parentsRepo.upsertParentProfile(userId, {});

    return {
      userId: user.id,
      email: user.email,
      mobileNumber: user.mobileNumber,
      emailVerified: Boolean(user.emailVerifiedAt),
      mobileVerified: Boolean(user.mobileVerifiedAt),
      firstName: commonProfile?.firstName ?? null,
      lastName: commonProfile?.lastName ?? null,
      displayName: commonProfile?.displayName ?? null,
      preferredLanguage:
        parentProfile.preferredLanguage ?? commonProfile?.preferredLanguage ?? 'en',
      timezone: parentProfile.timezone ?? commonProfile?.timezone ?? 'UTC',
      countryCode: commonProfile?.countryCode ?? null,
      guardianStatus: parentProfile.guardianStatus,
      contactPreferences: parentProfile.contactPreferences,
    };
  }

  async updateParentProfile(userId: string, dto: UpdateParentProfileDto) {
    if (
      dto.firstName !== undefined ||
      dto.lastName !== undefined ||
      dto.displayName !== undefined ||
      dto.preferredLanguage !== undefined ||
      dto.timezone !== undefined
    ) {
      await this.usersRepo.upsertProfile(userId, {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
        ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
        ...(dto.preferredLanguage !== undefined
          ? { preferredLanguage: dto.preferredLanguage }
          : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      });
    }

    await this.parentsRepo.upsertParentProfile(userId, {
      ...(dto.preferredLanguage !== undefined ? { preferredLanguage: dto.preferredLanguage } : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      ...(dto.contactPreferences !== undefined
        ? { contactPreferences: dto.contactPreferences }
        : {}),
    });

    return this.getParentProfile(userId);
  }

  async listLinkedChildren(guardianUserId: string) {
    const relationships = await this.parentsRepo.listRelationshipsForGuardian(guardianUserId);
    const items = await Promise.all(
      relationships.map(async (rel) => {
        const studentProfile = await this.usersRepo.getProfileByUserId(rel.studentId);
        const permissions =
          rel.accessStatus === 'ACTIVE'
            ? await this.parentsRepo.getPermissionsForRelationship(rel.id)
            : [];
        const enrolments =
          rel.accessStatus === 'ACTIVE'
            ? await this.enrolmentRepo.listEnrolmentsByStudent(rel.studentId)
            : [];
        return {
          relationshipId: rel.id,
          studentId: rel.studentId,
          relationshipType: rel.relationshipType,
          isPrimaryGuardian: rel.isPrimaryGuardian,
          accessStatus: rel.accessStatus,
          studentName:
            rel.accessStatus === 'ACTIVE'
              ? studentProfile?.displayName ??
                ([studentProfile?.firstName, studentProfile?.lastName].filter(Boolean).join(' ') ||
                  'Student')
              : 'Pending Verification',
          enrolmentCount: enrolments.filter((e) => e.status === 'ACTIVE').length,
          grantedPermissions: permissions
            .filter((p) => p.permissionStatus === 'GRANTED')
            .map((p) => p.permissionCode),
          verifiedAt: rel.verifiedAt,
          activatedAt: rel.activatedAt,
          revokedAt: rel.revokedAt,
        };
      }),
    );

    return { children: items };
  }

  async createInvitation(actorUserId: string, dto: CreateGuardianInvitationDto) {
    if (!dto.targetEmail && !dto.targetMobile) {
      throw new BadRequestException('Either targetEmail or targetMobile must be provided');
    }

    const normalizedEmail = dto.targetEmail?.trim().toLowerCase() ?? null;
    const normalizedMobile = dto.targetMobile?.trim() ?? null;
    const expiresInHours = dto.expiresInHours ?? 72;
    const expiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000);
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);

    if (dto.direction === 'PARENT_TO_STUDENT') {
      const targetUser = normalizedEmail
        ? await this.identityRepo.findUserByNormalizedEmail(normalizedEmail)
        : normalizedMobile
          ? await this.identityRepo.findUserByNormalizedMobile(normalizedMobile)
          : null;

      // Prevent student account enumeration: always return generic confirmation when account is absent or ineligible
      if (!targetUser || targetUser.id === actorUserId) {
        return {
          dispatched: true,
          message: 'If the student account is eligible, an invitation has been dispatched.',
        };
      }

      const existing = await this.parentsRepo.findActiveOrPendingRelationship(
        targetUser.id,
        actorUserId,
      );
      if (existing) {
        throw new ConflictException('An active or pending relationship already exists');
      }

      const invitation = await this.parentsRepo.createInvitation({
        studentId: targetUser.id,
        guardianUserId: actorUserId,
        guardianEmail: normalizedEmail,
        guardianMobile: normalizedMobile,
        relationshipType: dto.relationshipType,
        invitationTokenHash: tokenHash,
        invitedBy: actorUserId,
        invitationDirection: 'PARENT_TO_STUDENT',
        expiresAt,
      });

      await this.parentsRepo.createRelationship({
        studentId: targetUser.id,
        guardianUserId: actorUserId,
        relationshipType: dto.relationshipType,
        isPrimaryGuardian: dto.isPrimaryGuardian ?? false,
        accessStatus: 'INVITED',
        requestedBy: actorUserId,
      });

      return {
        dispatched: true,
        invitationId: invitation.id,
        expiresAt: invitation.expiresAt,
        invitationToken: rawToken,
        message: 'If the student account is eligible, an invitation has been dispatched.',
      };
    }

    // STUDENT_TO_PARENT
    const studentId = dto.studentId ?? actorUserId;
    if (studentId !== actorUserId) {
      throw new ForbiddenException('Students can only invite guardians for their own account');
    }

    const targetGuardian = normalizedEmail
      ? await this.identityRepo.findUserByNormalizedEmail(normalizedEmail)
      : normalizedMobile
        ? await this.identityRepo.findUserByNormalizedMobile(normalizedMobile)
        : null;

    if (targetGuardian) {
      if (targetGuardian.id === studentId) {
        throw new BadRequestException('Cannot invite yourself as a guardian');
      }
      const existing = await this.parentsRepo.findActiveOrPendingRelationship(
        studentId,
        targetGuardian.id,
      );
      if (existing) {
        throw new ConflictException('An active or pending relationship already exists');
      }
    }

    const invitation = await this.parentsRepo.createInvitation({
      studentId,
      guardianUserId: targetGuardian?.id ?? null,
      guardianEmail: normalizedEmail,
      guardianMobile: normalizedMobile,
      relationshipType: dto.relationshipType,
      invitationTokenHash: tokenHash,
      invitedBy: actorUserId,
      invitationDirection: 'STUDENT_TO_PARENT',
      expiresAt,
    });

    if (targetGuardian) {
      await this.parentsRepo.createRelationship({
        studentId,
        guardianUserId: targetGuardian.id,
        relationshipType: dto.relationshipType,
        isPrimaryGuardian: dto.isPrimaryGuardian ?? false,
        accessStatus: 'INVITED',
        requestedBy: actorUserId,
      });
    }

    return {
      dispatched: true,
      invitationId: invitation.id,
      expiresAt: invitation.expiresAt,
      invitationToken: rawToken,
      message: 'Guardian invitation created.',
    };
  }

  async listInvitations(userId: string) {
    const invitations = await this.parentsRepo.listInvitationsForUser(userId);
    return {
      invitations: invitations.map((inv) => ({
        id: inv.id,
        studentId: inv.studentId,
        guardianUserId: inv.guardianUserId,
        relationshipType: inv.relationshipType,
        invitationDirection: inv.invitationDirection,
        invitationStatus: inv.invitationStatus,
        expiresAt: inv.expiresAt,
        acceptedAt: inv.acceptedAt,
        createdAt: inv.createdAt,
      })),
    };
  }

  async acceptInvitation(actorUserId: string, dto: AcceptGuardianInvitationDto) {
    const tokenHash = this.hashToken(dto.invitationToken.trim());
    const invitation = await this.parentsRepo.findInvitationByTokenHash(tokenHash);
    if (!invitation) {
      throw new NotFoundException('Invitation token is invalid');
    }

    if (invitation.invitationStatus !== 'PENDING') {
      throw new BadRequestException('Invitation has already been consumed or cancelled');
    }

    if (invitation.expiresAt.getTime() < Date.now()) {
      await this.parentsRepo.updateInvitationStatus(invitation.id, 'EXPIRED');
      throw new BadRequestException('Invitation has expired');
    }

    let guardianUserId = invitation.guardianUserId;
    if (invitation.invitationDirection === 'PARENT_TO_STUDENT') {
      if (invitation.studentId !== actorUserId) {
        throw new ForbiddenException('Only the target student can accept this invitation');
      }
      if (!guardianUserId) {
        throw new BadRequestException('Guardian user is missing on invitation');
      }
    } else {
      // STUDENT_TO_PARENT: accepting user becomes/confirms guardianUserId
      if (actorUserId === invitation.studentId) {
        throw new ForbiddenException('Student cannot self-accept a guardian invitation');
      }
      if (guardianUserId && guardianUserId !== actorUserId) {
        throw new ForbiddenException('This invitation belongs to a different guardian account');
      }
      guardianUserId = actorUserId;
    }

    await this.parentsRepo.updateInvitationStatus(
      invitation.id,
      'ACCEPTED',
      new Date(),
      guardianUserId,
    );

    let relationship = await this.parentsRepo.findActiveOrPendingRelationship(
      invitation.studentId,
      guardianUserId,
    );
    if (!relationship) {
      relationship = await this.parentsRepo.createRelationship({
        studentId: invitation.studentId,
        guardianUserId,
        relationshipType: invitation.relationshipType,
        isPrimaryGuardian: false,
        accessStatus: 'PENDING_VERIFICATION',
        requestedBy: invitation.invitedBy,
      });
    } else {
      relationship = await this.parentsRepo.updateRelationship(relationship.id, {
        accessStatus: 'PENDING_VERIFICATION',
      });
    }

    return {
      invitationId: invitation.id,
      relationshipId: relationship.id,
      accessStatus: relationship.accessStatus,
      nextStep: 'VERIFY_AND_CONSENT',
    };
  }

  async verifyRelationship(
    actorUserId: string,
    actorRoles: string[],
    relationshipId: string,
    dto: VerifyRelationshipDto,
  ) {
    const rel = await this.parentsRepo.findRelationshipById(relationshipId);
    if (!rel) {
      throw new NotFoundException('Relationship not found');
    }
    if (rel.accessStatus === 'REVOKED' || rel.accessStatus === 'EXPIRED') {
      throw new BadRequestException('Cannot verify a revoked or expired relationship');
    }

    const isAdmin = actorRoles.some((r) => ['SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(r));
    const isStudent = rel.studentId === actorUserId;
    const isGuardian = rel.guardianUserId === actorUserId;

    if (!isAdmin && !isStudent && !isGuardian) {
      throw new ForbiddenException('Not authorised to verify this relationship');
    }

    // Prevent unverified requester from self-activating their own PARENT_TO_STUDENT request without student/admin confirmation
    if (rel.requestedBy === actorUserId && isGuardian && !isAdmin) {
      if (rel.accessStatus === 'INVITED') {
        throw new ForbiddenException('Awaiting student or administrator verification');
      }
    }

    const now = new Date();
    const shouldConsent = dto.grantConsent !== false;
    const nextStatus = shouldConsent ? 'ACTIVE' : 'PENDING_CONSENT';

    const updated = await this.parentsRepo.updateRelationship(rel.id, {
      accessStatus: nextStatus,
      verifiedAt: rel.verifiedAt ?? now,
      ...(nextStatus === 'ACTIVE' ? { activatedAt: rel.activatedAt ?? now } : {}),
    });

    if (shouldConsent) {
      await this.parentsRepo.createConsent({
        studentId: rel.studentId,
        guardianUserId: rel.guardianUserId,
        relationshipId: rel.id,
        consentType: 'PARENTAL_LINKING',
        consentVersion: dto.consentVersion ?? 'v1.0',
        consentStatus: 'GRANTED',
        jurisdictionCode: dto.jurisdictionCode ?? 'GLOBAL',
        evidenceReference: dto.evidenceReference ?? dto.verificationMethod ?? 'API_VERIFIED',
      });

      const existingPerms = await this.parentsRepo.getPermissionsForRelationship(rel.id);
      if (existingPerms.length === 0) {
        await this.parentsRepo.upsertPermissions(
          rel.id,
          DEFAULT_ACADEMIC_GUARDIAN_PERMISSIONS.map((code) => ({
            permissionCode: code,
            permissionStatus: 'GRANTED',
          })),
        );
      }
    }

    return {
      relationshipId: updated.id,
      accessStatus: updated.accessStatus,
      verifiedAt: updated.verifiedAt,
      activatedAt: updated.activatedAt,
    };
  }

  async getChildDashboard(guardianUserId: string, studentId: string) {
    const rel = await this.requireActiveRelationship(studentId, guardianUserId);
    const perms = await this.parentsRepo.getPermissionsForRelationship(rel.id);
    const granted = new Set(
      perms.filter((p) => p.permissionStatus === 'GRANTED').map((p) => p.permissionCode),
    );

    const profileSummary = granted.has('VIEW_PROFILE')
      ? await this.buildStudentProfileSummary(studentId)
      : { restricted: true, requiredPermission: 'VIEW_PROFILE' };

    const enrolmentsData = granted.has('VIEW_ENROLMENT')
      ? await this.buildEnrolmentSummary(studentId)
      : { restricted: true, requiredPermission: 'VIEW_ENROLMENT' };

    const calendarResult = granted.has('VIEW_ENROLMENT')
      ? await this.calendarRepo.listEvents({ page: 1, limit: 20 })
      : { items: [], total: 0 };
    const calendarEvents = calendarResult.items.filter((e) => e.status === 'PUBLISHED');

    return {
      relationship: {
        id: rel.id,
        relationshipType: rel.relationshipType,
        isPrimaryGuardian: rel.isPrimaryGuardian,
        accessStatus: rel.accessStatus,
      },
      grantedPermissions: Array.from(granted),
      studentProfile: profileSummary,
      academics: enrolmentsData,
      upcomingCalendarEvents: calendarEvents.slice(0, 10),
      attendance: granted.has('VIEW_ATTENDANCE')
        ? { status: 'NOT_INTEGRATED', percentage: null, records: [] }
        : { status: 'RESTRICTED', requiredPermission: 'VIEW_ATTENDANCE' },
      assignments: granted.has('VIEW_ASSIGNMENTS')
        ? await this.buildAssignmentFigures(studentId)
        : { status: 'RESTRICTED', requiredPermission: 'VIEW_ASSIGNMENTS' },
      results: granted.has('VIEW_RESULTS')
        ? { status: 'NOT_INTEGRATED', items: [] }
        : { status: 'RESTRICTED', requiredPermission: 'VIEW_RESULTS' },
      learningProgress: granted.has('VIEW_PROGRESS')
        ? { status: 'NOT_INTEGRATED', percentage: null }
        : { status: 'RESTRICTED', requiredPermission: 'VIEW_PROGRESS' },
      financialInfo: granted.has('VIEW_FEES')
        ? { status: 'NOT_INTEGRATED', invoices: [] }
        : { status: 'RESTRICTED', requiredPermission: 'VIEW_FEES' },
    };
  }

  async getChildPermissions(actorUserId: string, studentId: string) {
    const rel = await this.requireActiveRelationship(studentId, actorUserId);
    const perms = await this.parentsRepo.getPermissionsForRelationship(rel.id);
    const map = new Map(perms.map((p) => [p.permissionCode, p.permissionStatus]));

    return {
      relationshipId: rel.id,
      studentId,
      guardianUserId: rel.guardianUserId,
      permissions: GUARDIAN_PERMISSION_CODES.map((code) => ({
        permissionCode: code,
        permissionStatus: map.get(code) ?? 'REVOKED',
      })),
    };
  }

  async updateChildPermissions(
    actorUserId: string,
    actorRoles: string[],
    studentId: string,
    dto: UpdateGuardianPermissionsDto,
  ) {
    const isAdmin = actorRoles.some((r) => ['SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(r));
    const targetGuardianId = dto.guardianUserId ?? actorUserId;

    // A guardian cannot grant themselves additional permissions
    if (actorUserId === targetGuardianId && actorUserId !== studentId && !isAdmin) {
      throw new ForbiddenException('Guardians cannot modify or escalate their own permissions');
    }

    if (actorUserId !== studentId && !isAdmin) {
      // Only a primary guardian with MANAGE_CONSENT can update *another* guardian's permissions
      const actorRel = await this.requireActiveRelationship(studentId, actorUserId);
      const actorPerms = await this.parentsRepo.getPermissionsForRelationship(actorRel.id);
      const canManage =
        actorRel.isPrimaryGuardian &&
        actorPerms.some(
          (p) => p.permissionCode === 'MANAGE_CONSENT' && p.permissionStatus === 'GRANTED',
        );
      if (!canManage) {
        throw new ForbiddenException('Not authorised to update guardian permissions');
      }
    }

    const targetRel = await this.requireActiveRelationship(studentId, targetGuardianId);
    const updated = await this.parentsRepo.upsertPermissions(targetRel.id, dto.permissions);

    return {
      relationshipId: targetRel.id,
      studentId,
      guardianUserId: targetGuardianId,
      permissions: updated,
    };
  }

  async getChildConsents(actorUserId: string, studentId: string) {
    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, actorUserId);
    if (!rel && actorUserId !== studentId) {
      throw new ForbiddenException('Not authorised to view consent records for this student');
    }
    const consents = await this.parentsRepo.listConsents(
      studentId,
      actorUserId === studentId ? undefined : actorUserId,
    );
    return { studentId, consents };
  }

  async recordChildConsent(
    actorUserId: string,
    studentId: string,
    dto: RecordGuardianConsentDto,
  ) {
    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, actorUserId);
    if (!rel) {
      throw new ForbiddenException('No active or pending guardian relationship found');
    }
    if (rel.accessStatus === 'REVOKED' || rel.accessStatus === 'EXPIRED') {
      throw new ForbiddenException('Relationship is revoked or expired');
    }

    const consent = await this.parentsRepo.createConsent({
      studentId,
      guardianUserId: actorUserId,
      relationshipId: rel.id,
      consentType: dto.consentType,
      consentVersion: dto.consentVersion,
      consentStatus: dto.consentStatus,
      jurisdictionCode: dto.jurisdictionCode ?? 'GLOBAL',
      withdrawnAt: dto.consentStatus === 'WITHDRAWN' ? new Date() : null,
      evidenceReference: dto.evidenceReference ?? null,
    });

    if (dto.consentStatus === 'WITHDRAWN') {
      await this.parentsRepo.withdrawActiveConsents(studentId, actorUserId);
      await this.parentsRepo.updateRelationship(rel.id, {
        accessStatus: 'PENDING_CONSENT',
      });
      await this.parentsRepo.upsertPermissions(
        rel.id,
        GUARDIAN_PERMISSION_CODES.map((code) => ({
          permissionCode: code,
          permissionStatus: 'REVOKED' as const,
        })),
      );
    } else if (rel.verifiedAt && rel.accessStatus === 'PENDING_CONSENT') {
      await this.parentsRepo.updateRelationship(rel.id, {
        accessStatus: 'ACTIVE',
        activatedAt: rel.activatedAt ?? new Date(),
      });
    }

    return { consent };
  }

  async revokeChildRelationship(
    actorUserId: string,
    actorRoles: string[],
    studentId: string,
    dto: RevokeRelationshipDto,
  ) {
    const isAdmin = actorRoles.some((r) => ['SUPER_ADMIN', 'PLATFORM_ADMIN'].includes(r));
    const targetGuardianId =
      actorUserId === studentId || isAdmin ? (dto.guardianUserId ?? actorUserId) : actorUserId;

    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, targetGuardianId);
    if (!rel) {
      throw new NotFoundException('Active or pending guardian relationship not found');
    }

    if (actorUserId !== studentId && actorUserId !== rel.guardianUserId && !isAdmin) {
      throw new ForbiddenException('Not authorised to revoke this relationship');
    }

    const updated = await this.parentsRepo.updateRelationship(rel.id, {
      accessStatus: 'REVOKED',
      revokedAt: new Date(),
      revokedBy: actorUserId,
      revocationReason: dto.reason ?? 'Revoked by authorised user',
    });

    await this.parentsRepo.upsertPermissions(
      rel.id,
      GUARDIAN_PERMISSION_CODES.map((code) => ({
        permissionCode: code,
        permissionStatus: 'REVOKED' as const,
      })),
    );

    return {
      relationshipId: updated.id,
      accessStatus: updated.accessStatus,
      revokedAt: updated.revokedAt,
    };
  }

  private async requireActiveRelationship(
    studentId: string,
    guardianUserId: string,
  ): Promise<StudentGuardianRelationshipRecord> {
    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, guardianUserId);
    if (!rel || rel.accessStatus !== 'ACTIVE') {
      throw new ForbiddenException('Active verified guardian relationship required');
    }
    return rel;
  }

  private async buildAssignmentFigures(studentId: string) {
    const summary = await this.assignmentProvider?.getAssignmentSummary(studentId, {});
    if (!summary || summary.integrationStatus !== 'AVAILABLE') {
      return { status: 'NOT_INTEGRATED', items: [] };
    }
    const { totalAssigned, pendingCount, overdueCount, items } = summary;
    return { status: 'AVAILABLE', totalAssigned, pendingCount, overdueCount, items };
  }

  private async buildStudentProfileSummary(studentId: string) {
    const common = await this.usersRepo.getProfileByUserId(studentId);
    const roleProfiles = await this.usersRepo.getRoleProfiles(studentId);
    return {
      studentId,
      displayName:
        common?.displayName ??
        ([common?.firstName, common?.lastName].filter(Boolean).join(' ') || 'Student'),
      countryCode: common?.countryCode ?? null,
      preferredLanguage: common?.preferredLanguage ?? null,
      academicStatus: roleProfiles.studentProfile?.academicStatus ?? 'ACTIVE',
    };
  }

  private async buildEnrolmentSummary(studentId: string) {
    const enrolments = await this.enrolmentRepo.listEnrolmentsByStudent(studentId);
    const activeEnrolments = enrolments.filter((e) => e.status === 'ACTIVE');
    const courseEnrolments = await this.enrolmentRepo.listCourseEnrolmentsByStudent(studentId);
    const groups = await this.groupsRepo.listGroupsForStudent(studentId);
    const pathways = await this.academicRepo.listPathways({ page: 1, limit: 100 });
    const pathwayMap = new Map(pathways.items.map((p) => [p.id, p]));

    return {
      enrolments: activeEnrolments.map((e) => ({
        id: e.id,
        pathwayName: pathwayMap.get(e.pathwayId)?.pathwayName ?? 'Academic Pathway',
        pathwayType: pathwayMap.get(e.pathwayId)?.pathwayType ?? 'SCHOOL',
        status: e.status,
      })),
      activeCourses: courseEnrolments
        .filter((c) => c.status === 'ACTIVE')
        .map((c) => ({
          id: c.id,
          courseId: c.courseId,
          status: c.status,
        })),
      groups: groups.map((g) => ({
        groupId: g.id,
        groupName: g.groupName,
        groupType: g.groupType,
      })),
    };
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
