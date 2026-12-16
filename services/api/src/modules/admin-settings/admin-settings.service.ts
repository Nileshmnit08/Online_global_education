import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ADMIN_ROLE_CODES } from '../authorization/admin-roles';
import { AdminAuditLogQueryDto, AdminDirectoryQueryDto } from './admin-settings.dto';

const ADMIN_ROLES = [...ADMIN_ROLE_CODES, 'ACADEMIC_MANAGER', 'INSTITUTION_ADMIN', 'CONTENT_MANAGER'];

function formatName(
  user?: {
    email?: string | null;
    profile?: { firstName?: string | null; lastName?: string | null; displayName?: string | null } | null;
  } | null,
  fallback?: string,
): string {
  if (!user) return fallback ?? 'Unknown';
  const display = user.profile?.displayName?.trim();
  if (display) return display;
  const full = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim();
  if (full) return full;
  return user.email ?? fallback ?? 'Unknown';
}

@Injectable()
export class AdminSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getOverview() {
    const now = new Date();
    const [
      activeAdmins,
      activeRoles,
      permissionCount,
      activeSessions,
      auditLogCount,
      academicYearCount,
      levelCount,
      subjectCount,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          deletedAt: null,
          accountStatus: 'ACTIVE',
          userRoles: { some: { status: 'ACTIVE', role: { code: { in: ADMIN_ROLES } } } },
        },
      }),
      this.prisma.role.count({ where: { isActive: true } }),
      this.prisma.permission.count(),
      this.prisma.userSession.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
      this.prisma.authorizationAuditLog.count(),
      this.prisma.academicYear.count(),
      this.prisma.educationLevel.count(),
      this.prisma.subject.count(),
    ]);

    return {
      counts: {
        activeAdmins,
        activeRoles,
        permissionCount,
        activeSessions,
        auditLogCount,
        academicYearCount,
        levelCount,
        subjectCount,
      },
      securityPosture: {
        passwordHashing: 'Argon2id',
        jwtAccessTtl: this.config.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
        jwtRefreshTtl: this.config.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
        throttleTtlMs: Number(this.config.get('THROTTLE_TTL_MS', 60000)),
        throttleLimit: Number(this.config.get('THROTTLE_LIMIT', 60)),
      },
    };
  }

  async listAdministrators(query: AdminDirectoryQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      userRoles: {
        some: {
          status: 'ACTIVE',
          role: { code: { in: ADMIN_ROLES } },
        },
      },
      ...(query.status ? { accountStatus: query.status } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { email: { contains: query.q.trim(), mode: 'insensitive' } },
              { profile: { firstName: { contains: query.q.trim(), mode: 'insensitive' } } },
              { profile: { lastName: { contains: query.q.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        select: {
          id: true,
          email: true,
          accountStatus: true,
          createdAt: true,
          profile: { select: { firstName: true, lastName: true, displayName: true } },
          userRoles: {
            where: { status: 'ACTIVE' },
            select: { role: { select: { id: true, code: true, name: true } } },
          },
        },
      }),
    ]);

    return {
      items: users.map((u) => ({
        id: u.id,
        name: formatName(u, u.id),
        email: u.email,
        accountStatus: u.accountStatus,
        roles: u.userRoles.map((r) => ({ id: r.role.id, code: r.role.code, name: r.role.name })),
        createdAt: u.createdAt,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getSecuritySettings() {
    const now = new Date();
    const [activeSessions, recentSecurityEvents] = await Promise.all([
      this.prisma.userSession.findMany({
        where: { revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          userId: true,
          deviceId: true,
          ipAddress: true,
          createdAt: true,
          expiresAt: true,
          // Never select refreshTokenHash or any token material.
        },
      }),
      this.prisma.authorizationAuditLog.findMany({
        where: {
          action: {
            in: [
              'SESSIONS_REVOKED',
              'PASSWORD_RESET_INITIATED',
              'ROLE_PERMISSIONS_UPDATED',
              'USER_ROLE_ASSIGNED',
              'USER_ROLE_REVOKED',
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          actorUserId: true,
          targetUserId: true,
          action: true,
          resourceType: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      policy: {
        passwordHashing: 'Argon2id',
        jwtAccessTtl: this.config.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
        jwtRefreshTtl: this.config.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
        rateLimitWindowMs: Number(this.config.get('THROTTLE_TTL_MS', 60000)),
        rateLimitMaxRequests: Number(this.config.get('THROTTLE_LIMIT', 60)),
        sessionRevocationSupported: true,
      },
      activeSessions,
      recentSecurityEvents,
    };
  }

  async getAcademicConfiguration() {
    const [academicYears, educationLevels, subjects] = await Promise.all([
      this.prisma.academicYear.findMany({
        orderBy: { startDate: 'desc' },
        take: 20,
        select: { id: true, yearName: true, startDate: true, endDate: true, isCurrent: true, status: true },
      }),
      this.prisma.educationLevel.findMany({
        orderBy: { sequenceOrder: 'asc' },
        take: 50,
        select: { id: true, code: true, name: true, status: true },
      }),
      this.prisma.subject.findMany({
        orderBy: { name: 'asc' },
        take: 50,
        select: { id: true, code: true, name: true, isActive: true },
      }),
    ]);

    return {
      academicYears: academicYears.map((y) => ({
        id: y.id,
        name: y.yearName,
        startDate: y.startDate,
        endDate: y.endDate,
        isCurrent: y.isCurrent,
        status: y.status,
      })),
      educationLevels,
      subjects: subjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        status: s.isActive ? 'ACTIVE' : 'INACTIVE',
      })),
      gradingIntegrityNote:
        'Published examination and assignment results are immutable snapshots; changing course/subject configuration never alters previously published results.',
    };
  }

  async listAuditLogs(query: AdminAuditLogQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const skip = (page - 1) * pageSize;

    const where: Prisma.AuthorizationAuditLogWhereInput = {};
    if (query.action?.trim()) {
      where.action = { contains: query.action.trim(), mode: 'insensitive' };
    }
    if (query.resourceType?.trim()) {
      where.resourceType = { contains: query.resourceType.trim(), mode: 'insensitive' };
    }
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [total, logs] = await Promise.all([
      this.prisma.authorizationAuditLog.count({ where }),
      this.prisma.authorizationAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          actorUser: { select: { id: true, email: true } },
        },
      }),
    ]);

    return {
      items: logs.map((l) => ({
        id: l.id,
        timestamp: l.createdAt,
        actorUserId: l.actorUserId,
        actorEmail: l.actorUser?.email ?? null,
        targetUserId: l.targetUserId,
        action: l.action,
        resourceType: l.resourceType,
        resourceId: l.resourceId,
        oldValue: l.oldValue,
        newValue: l.newValue,
        immutable: true,
      })),
      total,
      page,
      pageSize,
    };
  }
}
