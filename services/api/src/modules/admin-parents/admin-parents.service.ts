import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../authorization/interfaces/authorization.interfaces';
import { DEFAULT_ACADEMIC_GUARDIAN_PERMISSIONS } from '../parents/interfaces/parents.interfaces';
import {
  AdminParentListQueryDto,
  AdminParentRequestListQueryDto,
  AdminRelationshipListQueryDto,
  LinkStudentToParentDto,
  RevokeGuardianRelationshipDto,
  UpdateGuardianPermissionsDto,
  VerifyGuardianRelationshipDto,
} from './admin-parents.dto';

@Injectable()
export class AdminParentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTHORIZATION_REPOSITORY) private readonly authzRepo: IAuthorizationRepository,
  ) {}

  private parentRoleWhere(): Prisma.UserWhereInput {
    return {
      deletedAt: null,
      userRoles: {
        some: {
          status: 'ACTIVE',
          role: { code: 'PARENT' },
        },
      },
    };
  }

  private async requireParent(parentId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, ...this.parentRoleWhere() },
      select: {
        id: true,
        email: true,
        mobileNumber: true,
        accountStatus: true,
        emailVerifiedAt: true,
        mobileVerifiedAt: true,
        createdAt: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        parentProfile: {
          select: {
            id: true,
            guardianStatus: true,
            preferredLanguage: true,
            timezone: true,
          },
        },
      },
    });
    if (!parent) {
      throw new NotFoundException('Parent account not found');
    }
    return parent;
  }

  async getSummary() {
    const [totalParents, relGroups] = await Promise.all([
      this.prisma.user.count({ where: this.parentRoleWhere() }),
      this.prisma.studentGuardianRelationship.groupBy({
        by: ['accessStatus'],
        _count: { _all: true },
      }),
    ]);

    const countStatus = (s: string) => relGroups.find((g) => g.accessStatus === s)?._count._all ?? 0;

    return {
      totalParents,
      verifiedRelationships: countStatus('ACTIVE'),
      pendingVerification: countStatus('PENDING_VERIFICATION'),
      rejectedRelationships: countStatus('REJECTED'),
    };
  }

  async listParents(query: AdminParentListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const and: Prisma.UserWhereInput[] = [this.parentRoleWhere()];
    if (query.status) {
      and.push({ accountStatus: query.status });
    }
    if (query.fromDate) {
      and.push({ createdAt: { gte: new Date(`${query.fromDate.slice(0, 10)}T00:00:00.000Z`) } });
    }
    if (query.toDate) {
      and.push({ createdAt: { lte: new Date(`${query.toDate.slice(0, 10)}T23:59:59.999Z`) } });
    }
    if (query.search?.trim()) {
      for (const word of query.search.trim().split(/\s+/).filter(Boolean)) {
        const contains = { contains: word, mode: 'insensitive' as const };
        and.push({
          OR: [
            { email: contains },
            { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } },
          ],
        });
      }
    }
    if (query.relationshipStatus) {
      const rels = await this.prisma.studentGuardianRelationship.findMany({
        where: { accessStatus: query.relationshipStatus },
        select: { guardianUserId: true },
        distinct: ['guardianUserId'],
      });
      and.push({ id: { in: rels.map((r) => r.guardianUserId) } });
    }

    const where: Prisma.UserWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          email: true,
          accountStatus: true,
          createdAt: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
          parentProfile: { select: { guardianStatus: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const parentIds = rows.map((r) => r.id);
    const relCounts = parentIds.length
      ? await this.prisma.studentGuardianRelationship.groupBy({
          by: ['guardianUserId', 'accessStatus'],
          where: { guardianUserId: { in: parentIds } },
          _count: { _all: true },
        })
      : [];

    return {
      items: rows.map((u) => {
        const forParent = relCounts.filter((c) => c.guardianUserId === u.id);
        const linkedCount = forParent
          .filter((c) => c.accessStatus === 'ACTIVE')
          .reduce((s, c) => s + c._count._all, 0);
        const pendingCount = forParent
          .filter((c) => c.accessStatus === 'PENDING_VERIFICATION')
          .reduce((s, c) => s + c._count._all, 0);

        return {
          id: u.id,
          email: u.email,
          name:
            u.profile?.displayName ||
            [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ') ||
            null,
          accountStatus: u.accountStatus,
          guardianStatus: u.parentProfile?.guardianStatus ?? 'PENDING',
          linkedStudentsCount: linkedCount,
          pendingVerificationCount: pendingCount,
          registeredAt: u.createdAt,
        };
      }),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listRelationships(query: AdminRelationshipListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.StudentGuardianRelationshipWhereInput = {};
    if (query.accessStatus) {
      where.accessStatus = query.accessStatus;
    }
    if (query.search?.trim()) {
      const contains = { contains: query.search.trim(), mode: 'insensitive' as const };
      where.OR = [
        { guardian: { email: contains } },
        { guardian: { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } } },
        { student: { email: contains } },
        { student: { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.studentGuardianRelationship.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          guardianUserId: true,
          studentId: true,
          relationshipType: true,
          isPrimaryGuardian: true,
          accessStatus: true,
          verifiedAt: true,
          revokedAt: true,
          revocationReason: true,
          createdAt: true,
          guardian: {
            select: {
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
            },
          },
          student: {
            select: {
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
              studentProfile: { select: { studentCode: true } },
            },
          },
        },
      }),
      this.prisma.studentGuardianRelationship.count({ where }),
    ]);

    const formatName = (p: { displayName: string | null; firstName: string | null; lastName: string | null } | null) =>
      p?.displayName || [p?.firstName, p?.lastName].filter(Boolean).join(' ') || null;

    return {
      items: rows.map((r) => ({
        id: r.id,
        parentId: r.guardianUserId,
        parentName: formatName(r.guardian.profile),
        parentEmail: r.guardian.email,
        studentId: r.studentId,
        studentName: formatName(r.student.profile),
        studentCode: r.student.studentProfile?.studentCode ?? null,
        relationshipType: r.relationshipType,
        isPrimaryGuardian: r.isPrimaryGuardian,
        accessStatus: r.accessStatus,
        verifiedAt: r.verifiedAt,
        revokedAt: r.revokedAt,
        revocationReason: r.revocationReason,
        createdAt: r.createdAt,
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listParentRequests(query: AdminParentRequestListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const where: Prisma.GuardianInvitationWhereInput = query.status ? { invitationStatus: query.status } : {};

    const [rows, total] = await Promise.all([
      this.prisma.guardianInvitation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          studentId: true,
          guardianUserId: true,
          guardianEmail: true,
          relationshipType: true,
          invitationDirection: true,
          invitationStatus: true,
          expiresAt: true,
          acceptedAt: true,
          createdAt: true,
          student: {
            select: {
              profile: { select: { firstName: true, lastName: true, displayName: true } },
              studentProfile: { select: { studentCode: true } },
            },
          },
          guardian: {
            select: {
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
            },
          },
        },
      }),
      this.prisma.guardianInvitation.count({ where }),
    ]);

    const formatName = (p: { displayName: string | null; firstName: string | null; lastName: string | null } | null) =>
      p?.displayName || [p?.firstName, p?.lastName].filter(Boolean).join(' ') || null;

    return {
      items: rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentName: formatName(r.student.profile),
        studentCode: r.student.studentProfile?.studentCode ?? null,
        parentId: r.guardianUserId,
        parentName: r.guardian ? formatName(r.guardian.profile) : null,
        guardianEmail: r.guardianEmail ?? r.guardian?.email ?? null,
        relationshipType: r.relationshipType,
        invitationDirection: r.invitationDirection,
        invitationStatus: r.invitationStatus,
        expiresAt: r.expiresAt,
        acceptedAt: r.acceptedAt,
        createdAt: r.createdAt,
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getParentDetail(parentId: string) {
    const parent = await this.requireParent(parentId);
    const [relationships, consents, enquiriesCount, auditLogs] = await Promise.all([
      this.prisma.studentGuardianRelationship.findMany({
        where: { guardianUserId: parentId },
        orderBy: { createdAt: 'desc' },
        include: {
          permissions: {
            select: {
              id: true,
              permissionCode: true,
              permissionStatus: true,
              grantedAt: true,
              revokedAt: true,
            },
          },
        },
      }),
      this.prisma.guardianConsent.findMany({
        where: { guardianUserId: parentId },
        orderBy: { collectedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          studentId: true,
          consentType: true,
          consentStatus: true,
          collectedAt: true,
          withdrawnAt: true,
        },
      }),
      this.prisma.tutorEnquiry.count({ where: { initiatedByUserId: parentId } }).catch(() => 0),
      this.prisma.authorizationAuditLog.findMany({
        where: { OR: [{ targetUserId: parentId }, { actorUserId: parentId }] },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          action: true,
          resourceType: true,
          createdAt: true,
          actorUser: { select: { email: true } },
        },
      }),
    ]);

    const studentIds = Array.from(new Set(relationships.map((r) => r.studentId)));
    const students = studentIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: studentIds } },
          select: {
            id: true,
            email: true,
            accountStatus: true,
            profile: { select: { firstName: true, lastName: true, displayName: true } },
            studentProfile: { select: { studentCode: true, academicStatus: true } },
          },
        })
      : [];
    const studentMap = new Map(students.map((s) => [s.id, s]));

    return {
      parent: {
        id: parent.id,
        email: parent.email,
        mobileNumber: parent.mobileNumber,
        name:
          parent.profile?.displayName ||
          [parent.profile?.firstName, parent.profile?.lastName].filter(Boolean).join(' ') ||
          null,
        accountStatus: parent.accountStatus,
        emailVerifiedAt: parent.emailVerifiedAt,
        mobileVerifiedAt: parent.mobileVerifiedAt,
        guardianStatus: parent.parentProfile?.guardianStatus ?? 'PENDING',
        preferredLanguage: parent.parentProfile?.preferredLanguage ?? null,
        timezone: parent.parentProfile?.timezone ?? null,
        createdAt: parent.createdAt,
      },
      relationships: relationships.map((r) => {
        const st = studentMap.get(r.studentId);
        return {
          id: r.id,
          studentId: r.studentId,
          studentName:
            st?.profile?.displayName ||
            [st?.profile?.firstName, st?.profile?.lastName].filter(Boolean).join(' ') ||
            null,
          studentEmail: st?.email ?? null,
          studentCode: st?.studentProfile?.studentCode ?? null,
          studentStatus: st?.accountStatus ?? 'UNKNOWN',
          relationshipType: r.relationshipType,
          isPrimaryGuardian: r.isPrimaryGuardian,
          accessStatus: r.accessStatus,
          verifiedAt: r.verifiedAt,
          revokedAt: r.revokedAt,
          revocationReason: r.revocationReason,
          createdAt: r.createdAt,
          permissions: r.permissions,
        };
      }),
      consents,
      communication: {
        tutorEnquiriesCount: enquiriesCount,
      },
      activity: auditLogs.map((l) => ({
        id: l.id,
        action: l.action,
        resourceType: l.resourceType,
        actorEmail: l.actorUser?.email ?? 'System',
        createdAt: l.createdAt,
      })),
    };
  }

  async linkStudent(actorUserId: string, parentId: string, dto: LinkStudentToParentDto) {
    if (dto.studentId === parentId) {
      throw new BadRequestException('A user cannot be linked as their own guardian');
    }
    await this.requireParent(parentId);

    const student = await this.prisma.user.findFirst({
      where: {
        id: dto.studentId,
        deletedAt: null,
        userRoles: { some: { status: 'ACTIVE', role: { code: 'STUDENT' } } },
      },
      select: { id: true },
    });
    if (!student) {
      throw new BadRequestException('Target user does not hold an active STUDENT role');
    }

    const existing = await this.prisma.studentGuardianRelationship.findFirst({
      where: {
        studentId: dto.studentId,
        guardianUserId: parentId,
        accessStatus: { in: ['ACTIVE', 'PENDING_VERIFICATION'] },
        revokedAt: null,
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('This student is already linked to the parent');
    }

    const created = await this.prisma.studentGuardianRelationship.create({
      data: {
        studentId: dto.studentId,
        guardianUserId: parentId,
        relationshipType: dto.relationshipType ?? 'LEGAL_GUARDIAN',
        isPrimaryGuardian: dto.isPrimaryGuardian ?? false,
        accessStatus: 'PENDING_VERIFICATION',
        requestedBy: actorUserId,
      },
      select: {
        id: true,
        studentId: true,
        guardianUserId: true,
        relationshipType: true,
        isPrimaryGuardian: true,
        accessStatus: true,
        createdAt: true,
      },
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: parentId,
      action: 'PARENT_STUDENT_LINKED',
      resourceType: 'GUARDIAN_RELATIONSHIP',
      resourceId: created.id,
      oldValue: null,
      newValue: {
        studentId: dto.studentId,
        relationshipType: created.relationshipType,
        accessStatus: 'PENDING_VERIFICATION',
      },
    });

    return created;
  }

  async verifyRelationship(
    actorUserId: string,
    parentId: string,
    relationshipId: string,
    dto: VerifyGuardianRelationshipDto,
  ) {
    await this.requireParent(parentId);
    if ((dto.decision === 'REJECT' || dto.decision === 'REQUEST_INFO') && !dto.reason?.trim()) {
      throw new BadRequestException('A reason is required when rejecting or requesting additional information');
    }

    const rel = await this.prisma.studentGuardianRelationship.findUnique({
      where: { id: relationshipId },
    });
    if (!rel || rel.guardianUserId !== parentId) {
      throw new NotFoundException('Parent-student relationship not found');
    }

    const now = new Date();
    const nextStatus =
      dto.decision === 'APPROVE'
        ? 'ACTIVE'
        : dto.decision === 'REJECT'
          ? 'REJECTED'
          : 'PENDING_VERIFICATION';

    await this.prisma.$transaction(async (tx) => {
      await tx.studentGuardianRelationship.update({
        where: { id: rel.id },
        data: {
          accessStatus: nextStatus,
          ...(dto.decision === 'APPROVE' ? { verifiedAt: now, activatedAt: now, revocationReason: null } : {}),
          ...(dto.decision === 'REJECT' ? { revocationReason: dto.reason!.trim() } : {}),
        },
      });

      if (dto.decision === 'APPROVE') {
        for (const code of DEFAULT_ACADEMIC_GUARDIAN_PERMISSIONS) {
          await tx.guardianAccessPermission.upsert({
            where: { relationshipId_permissionCode: { relationshipId: rel.id, permissionCode: code } },
            create: { relationshipId: rel.id, permissionCode: code, permissionStatus: 'GRANTED', grantedAt: now },
            update: { permissionStatus: 'GRANTED', revokedAt: null },
          });
        }
      } else if (dto.decision === 'REJECT') {
        await tx.guardianAccessPermission.updateMany({
          where: { relationshipId: rel.id, permissionStatus: 'GRANTED' },
          data: { permissionStatus: 'REVOKED', revokedAt: now },
        });
      }
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: parentId,
      action: 'GUARDIAN_RELATIONSHIP_VERIFIED',
      resourceType: 'GUARDIAN_RELATIONSHIP',
      resourceId: rel.id,
      oldValue: { accessStatus: rel.accessStatus },
      newValue: { decision: dto.decision, accessStatus: nextStatus, reason: dto.reason?.trim() ?? null },
    });

    return { id: rel.id, accessStatus: nextStatus, decision: dto.decision };
  }

  async revokeRelationship(
    actorUserId: string,
    parentId: string,
    relationshipId: string,
    dto: RevokeGuardianRelationshipDto,
  ) {
    await this.requireParent(parentId);
    const rel = await this.prisma.studentGuardianRelationship.findUnique({
      where: { id: relationshipId },
    });
    if (!rel || rel.guardianUserId !== parentId) {
      throw new NotFoundException('Parent-student relationship not found');
    }
    if (rel.accessStatus === 'REVOKED') {
      throw new ConflictException('Relationship is already revoked');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.studentGuardianRelationship.update({
        where: { id: rel.id },
        data: {
          accessStatus: 'REVOKED',
          revokedAt: now,
          revokedBy: actorUserId,
          revocationReason: dto.reason.trim(),
        },
      });
      await tx.guardianAccessPermission.updateMany({
        where: { relationshipId: rel.id, permissionStatus: 'GRANTED' },
        data: { permissionStatus: 'REVOKED', revokedAt: now },
      });
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: parentId,
      action: 'PARENT_STUDENT_REVOKED',
      resourceType: 'GUARDIAN_RELATIONSHIP',
      resourceId: rel.id,
      oldValue: { accessStatus: rel.accessStatus },
      newValue: { accessStatus: 'REVOKED', reason: dto.reason.trim(), permissionsRevoked: true },
    });

    return { id: rel.id, accessStatus: 'REVOKED', revokedAt: now };
  }

  async updatePermissions(
    actorUserId: string,
    parentId: string,
    relationshipId: string,
    dto: UpdateGuardianPermissionsDto,
  ) {
    await this.requireParent(parentId);
    const rel = await this.prisma.studentGuardianRelationship.findUnique({
      where: { id: relationshipId },
    });
    if (!rel || rel.guardianUserId !== parentId) {
      throw new NotFoundException('Parent-student relationship not found');
    }
    if (rel.accessStatus !== 'ACTIVE') {
      throw new BadRequestException(
        'Academic access permissions can only be modified for verified ACTIVE relationships',
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.permissions) {
        await tx.guardianAccessPermission.upsert({
          where: {
            relationshipId_permissionCode: {
              relationshipId: rel.id,
              permissionCode: item.permissionCode,
            },
          },
          create: {
            relationshipId: rel.id,
            permissionCode: item.permissionCode,
            permissionStatus: item.permissionStatus,
            grantedAt: now,
            revokedAt: item.permissionStatus === 'REVOKED' ? now : null,
          },
          update: {
            permissionStatus: item.permissionStatus,
            revokedAt: item.permissionStatus === 'REVOKED' ? now : null,
          },
        });
      }
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: parentId,
      action: 'GUARDIAN_PERMISSIONS_UPDATED',
      resourceType: 'GUARDIAN_RELATIONSHIP',
      resourceId: rel.id,
      oldValue: null,
      newValue: { studentId: rel.studentId, permissions: dto.permissions },
    });

    return { relationshipId: rel.id, updated: dto.permissions.length };
  }
}
