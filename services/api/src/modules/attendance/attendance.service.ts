import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AttendanceFilterDto,
  CorrectAttendanceDto,
  SubmitClassAttendanceDto,
} from './attendance.dto';

function displayName(
  profile: { firstName?: string | null; lastName?: string | null; displayName?: string | null } | null | undefined,
  fallback: string,
): string {
  if (!profile) return fallback;
  if (profile.displayName?.trim()) return profile.displayName.trim();
  const full = [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
  return full || fallback;
}

function csvSafe(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  private isPlatformAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.includes('SUPER_ADMIN') || actor.roles.includes('PLATFORM_ADMIN');
  }

  /** live_classes.tutor_id holds a tutor PROFILE id; the name lives on the tutor's user account. */
  private async tutorNames(tutorProfileIds: string[]): Promise<Map<string, string>> {
    const ids = Array.from(new Set(tutorProfileIds));
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.tutorProfile.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        professionalDisplayName: true,
        user: { select: { email: true, profile: { select: { firstName: true, lastName: true, displayName: true } } } },
      },
    });
    return new Map(
      rows.map((r) => [r.id, r.professionalDisplayName?.trim() || displayName(r.user?.profile, r.user?.email ?? 'Tutor')]),
    );
  }

  /** The tutor's own class, or 404: another tutor's class is answered as if it did not exist. */
  private async assertTutorOwnsClass(actor: AuthenticatedUser, liveClassId: string): Promise<void> {
    const profile = await this.prisma.tutorProfile.findUnique({ where: { userId: actor.userId }, select: { id: true } });
    if (!profile) throw new ForbiddenException('A tutor profile is required.');
    const owned = await this.prisma.liveClass.findFirst({ where: { id: liveClassId, tutorId: profile.id }, select: { id: true } });
    if (!owned) throw new NotFoundException('Class session not found.');
  }

  /**
   * Resolves institution scope for the caller.
   * Non-platform admins are restricted to their ACTIVE INSTITUTION-scoped UserRole rows.
   */
  private async resolveInstitutionScope(
    actor: AuthenticatedUser,
    requestedInstitutionId?: string,
  ): Promise<string | string[] | undefined> {
    if (this.isPlatformAdmin(actor)) {
      return requestedInstitutionId;
    }
    const roles = await this.prisma.userRole.findMany({
      where: {
        userId: actor.userId,
        status: 'ACTIVE',
        scopeType: 'INSTITUTION',
        institutionId: { not: null },
      },
      select: { institutionId: true },
    });
    const allowed = roles
      .map((r) => r.institutionId)
      .filter((id): id is string => Boolean(id));

    if (requestedInstitutionId) {
      if (allowed.length === 0 || !allowed.includes(requestedInstitutionId)) {
        throw new ForbiddenException('Cross-institution attendance access is denied.');
      }
      return requestedInstitutionId;
    }

    if (allowed.length > 0) {
      return allowed;
    }
    return undefined;
  }

  private buildClassWhere(
    filter: AttendanceFilterDto,
    institutionScope: string | string[] | undefined,
  ): Prisma.LiveClassWhereInput {
    const where: Prisma.LiveClassWhereInput = {};
    if (typeof institutionScope === 'string') {
      where.courseId = where.courseId; // keep type clean
    }
    if (filter.courseId) where.courseId = filter.courseId;
    if (filter.tutorId) where.tutorId = filter.tutorId;
    if (filter.sessionStatus) where.status = filter.sessionStatus;
    if (filter.from || filter.to) {
      where.startAt = {
        ...(filter.from ? { gte: new Date(filter.from) } : {}),
        ...(filter.to ? { lte: new Date(filter.to) } : {}),
      };
    }
    if (typeof institutionScope === 'string') {
      where.attendanceRecords = { some: { institutionId: institutionScope } };
    } else if (Array.isArray(institutionScope)) {
      where.attendanceRecords = { some: { institutionId: { in: institutionScope } } };
    }
    return where;
  }

  private buildRecordWhere(
    filter: AttendanceFilterDto,
    institutionScope: string | string[] | undefined,
  ): Prisma.AttendanceRecordWhereInput {
    const where: Prisma.AttendanceRecordWhereInput = {};
    if (typeof institutionScope === 'string') {
      where.institutionId = institutionScope;
    } else if (Array.isArray(institutionScope)) {
      where.institutionId = { in: institutionScope };
    }
    if (filter.status) where.status = filter.status;
    if (filter.from || filter.to) {
      where.recordedAt = {
        ...(filter.from ? { gte: new Date(filter.from) } : {}),
        ...(filter.to ? { lte: new Date(filter.to) } : {}),
      };
    }
    const classWhere: Prisma.LiveClassWhereInput = {};
    if (filter.courseId) classWhere.courseId = filter.courseId;
    if (filter.tutorId) classWhere.tutorId = filter.tutorId;
    if (filter.sessionStatus) classWhere.status = filter.sessionStatus;
    if (Object.keys(classWhere).length > 0) {
      where.liveClass = classWhere;
    }
    return where;
  }

  async getSummary(actor: AuthenticatedUser, filter: AttendanceFilterDto) {
    const scope = await this.resolveInstitutionScope(actor, filter.institutionId);
    const recordWhere = this.buildRecordWhere(filter, scope);

    const classBaseWhere: Prisma.LiveClassWhereInput = {};
    if (filter.courseId) classBaseWhere.courseId = filter.courseId;
    if (filter.tutorId) classBaseWhere.tutorId = filter.tutorId;
    if (filter.from || filter.to) {
      classBaseWhere.startAt = {
        ...(filter.from ? { gte: new Date(filter.from) } : {}),
        ...(filter.to ? { lte: new Date(filter.to) } : {}),
      };
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setUTCHours(23, 59, 59, 999);

    const [
      totalScheduledSessions,
      conductedSessions,
      statusGroups,
      classesNeedingAttendance,
      todayClasses,
    ] = await Promise.all([
      this.prisma.liveClass.count({
        where: { ...classBaseWhere, status: { not: 'CANCELLED' } },
      }),
      this.prisma.liveClass.count({
        where: {
          ...classBaseWhere,
          OR: [{ status: 'COMPLETED' }, { status: 'SCHEDULED', endAt: { lte: now } }],
        },
      }),
      this.prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: recordWhere,
        _count: { _all: true },
      }),
      this.prisma.liveClass.count({
        where: {
          ...classBaseWhere,
          OR: [{ status: 'COMPLETED' }, { status: 'SCHEDULED', endAt: { lte: now } }],
          attendanceRecords: { none: {} },
        },
      }),
      this.prisma.liveClass.findMany({
        where: {
          ...classBaseWhere,
          status: { not: 'CANCELLED' },
          startAt: { gte: startOfToday, lte: endOfToday },
        },
        orderBy: { startAt: 'asc' },
        take: 10,
        select: {
          id: true,
          title: true,
          courseId: true,
          tutorId: true,
          startAt: true,
          endAt: true,
          status: true,
          _count: { select: { participants: true, attendanceRecords: true } },
        },
      }),
    ]);

    const todayTutorMap = await this.tutorNames(todayClasses.map((c) => c.tutorId));

    const todaySessions = todayClasses.length;
    const attendanceTakenToday = todayClasses.filter((c) => c._count.attendanceRecords > 0).length;
    const pendingToday = todayClasses.filter(
      (c) => c._count.attendanceRecords === 0 && c.startAt <= now,
    ).length;

    const countBy = (s: string) =>
      statusGroups.find((g) => g.status === s)?._count._all ?? 0;

    const presentCount = countBy('PRESENT');
    const absentCount = countBy('ABSENT');
    const lateCount = countBy('LATE');
    const excusedCount = countBy('EXCUSED');
    const recordsSubmitted = presentCount + absentCount + lateCount + excusedCount;
    const attendanceRate =
      recordsSubmitted > 0
        ? Math.round(((presentCount + lateCount) / recordsSubmitted) * 1000) / 10
        : null;

    return {
      totalScheduledSessions,
      conductedSessions,
      recordsSubmitted,
      presentCount,
      absentCount,
      lateCount,
      excusedCount,
      pendingSubmission: classesNeedingAttendance,
      attendanceRate,
      todaySessions,
      attendanceTakenToday,
      pendingToday,
      todaySchedule: todayClasses.map((c) => {
        const enrolledCount = Math.max(0, c._count.participants - 1);
        const markedCount = c._count.attendanceRecords;
        return {
          id: c.id,
          title: c.title,
          tutorName: todayTutorMap.get(c.tutorId) ?? 'Tutor',
          startAt: c.startAt,
          endAt: c.endAt,
          status: c.status,
          enrolledCount,
          markedCount,
          attendanceTaken: markedCount > 0,
          canTakeAttendance: c.status !== 'CANCELLED' && c.startAt <= now,
        };
      }),
    };
  }

  async listSessions(actor: AuthenticatedUser, filter: AttendanceFilterDto) {
    await this.resolveInstitutionScope(actor, filter.institutionId);
    const where: Prisma.LiveClassWhereInput = { status: { not: 'CANCELLED' } };
    if (filter.courseId) where.courseId = filter.courseId;
    if (filter.tutorId) where.tutorId = filter.tutorId;
    if (filter.q?.trim()) {
      where.title = { contains: filter.q.trim(), mode: 'insensitive' };
    }
    if (filter.from || filter.to) {
      where.startAt = {
        ...(filter.from ? { gte: new Date(filter.from) } : {}),
        ...(filter.to ? { lte: new Date(filter.to) } : {}),
      };
    }

    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;
    const now = new Date();

    const [total, items] = await Promise.all([
      this.prisma.liveClass.count({ where }),
      this.prisma.liveClass.findMany({
        where,
        orderBy: { startAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          title: true,
          courseId: true,
          tutorId: true,
          startAt: true,
          endAt: true,
          status: true,
          _count: { select: { participants: true, attendanceRecords: true } },
        },
      }),
    ]);

    const tutorMap = await this.tutorNames(items.map((i) => i.tutorId));

    return {
      items: items.map((c) => ({
        id: c.id,
        title: c.title,
        courseId: c.courseId,
        tutorId: c.tutorId,
        tutorName: tutorMap.get(c.tutorId) ?? 'Tutor',
        startAt: c.startAt,
        endAt: c.endAt,
        status: c.status,
        enrolledCount: Math.max(0, c._count.participants - 1),
        markedCount: c._count.attendanceRecords,
        canTakeAttendance: c.status !== 'CANCELLED' && c.startAt <= now,
      })),
      total,
      page,
      limit,
    };
  }

  async listCorrections(actor: AuthenticatedUser, filter: AttendanceFilterDto) {
    const scope = await this.resolveInstitutionScope(actor, filter.institutionId);
    const where: Prisma.AttendanceCorrectionAuditWhereInput = {};
    if (typeof scope === 'string') {
      where.record = { institutionId: scope };
    } else if (Array.isArray(scope)) {
      where.record = { institutionId: { in: scope } };
    }

    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      this.prisma.attendanceCorrectionAudit.count({ where }),
      this.prisma.attendanceCorrectionAudit.findMany({
        where,
        orderBy: { modifiedAt: 'desc' },
        skip,
        take: limit,
        include: {
          record: {
            select: {
              id: true,
              studentId: true,
              liveClass: { select: { id: true, title: true, startAt: true } },
            },
          },
        },
      }),
    ]);

    const userIds = Array.from(
      new Set(items.flatMap((c) => [c.modifiedBy, c.record.studentId])),
    );
    const users =
      userIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
            },
          })
        : [];
    const uMap = new Map(users.map((u) => [u.id, displayName(u.profile, u.email ?? 'User')]));

    return {
      items: items.map((c) => ({
        id: c.id,
        recordId: c.record.id,
        studentName: uMap.get(c.record.studentId) ?? 'Student',
        classTitle: c.record.liveClass.title,
        sessionStartAt: c.record.liveClass.startAt,
        previousStatus: c.previousStatus,
        newStatus: c.newStatus,
        reason: c.reason,
        modifiedByName: uMap.get(c.modifiedBy) ?? 'Admin',
        modifiedAt: c.modifiedAt,
      })),
      total,
      page,
      limit,
    };
  }

  async listRecords(actor: AuthenticatedUser, filter: AttendanceFilterDto) {
    const scope = await this.resolveInstitutionScope(actor, filter.institutionId);
    const where = this.buildRecordWhere(filter, scope);

    if (filter.q?.trim()) {
      const q = filter.q.trim();
      const matchingUsers = await this.prisma.user.findMany({
        where: {
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { profile: { firstName: { contains: q, mode: 'insensitive' } } },
            { profile: { lastName: { contains: q, mode: 'insensitive' } } },
            { profile: { displayName: { contains: q, mode: 'insensitive' } } },
          ],
        },
        select: { id: true },
        take: 100,
      });
      const userIds = matchingUsers.map((u) => u.id);
      where.OR = [
        { studentId: { in: userIds } },
        { liveClass: { title: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const orderBy: Prisma.AttendanceRecordOrderByWithRelationInput =
      filter.sortBy === 'status'
        ? { status: filter.sortOrder ?? 'asc' }
        : filter.sortBy === 'startAt'
          ? { liveClass: { startAt: filter.sortOrder ?? 'desc' } }
          : { recordedAt: filter.sortOrder ?? 'desc' };

    const [total, rows] = await Promise.all([
      this.prisma.attendanceRecord.count({ where }),
      this.prisma.attendanceRecord.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        select: {
          id: true,
          liveClassId: true,
          studentId: true,
          institutionId: true,
          status: true,
          recordedBy: true,
          recordedAt: true,
          updatedAt: true,
          version: true,
          notes: true,
          liveClass: {
            select: {
              id: true,
              title: true,
              courseId: true,
              tutorId: true,
              startAt: true,
              endAt: true,
              status: true,
            },
          },
          _count: { select: { corrections: true } },
        },
      }),
    ]);

    const userIds = Array.from(new Set(rows.flatMap((r) => [r.studentId, r.recordedBy])));
    const tutorNameMap = await this.tutorNames(rows.map((r) => r.liveClass.tutorId));
    const courseIds = Array.from(
      new Set(rows.map((r) => r.liveClass.courseId).filter((id): id is string => Boolean(id))),
    );

    const [users, courses] = await Promise.all([
      userIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
              studentProfile: { select: { studentCode: true } },
            },
          })
        : [],
      courseIds.length > 0
        ? this.prisma.course.findMany({
            where: { id: { in: courseIds } },
            select: { id: true, title: true },
          })
        : [],
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const courseMap = new Map(courses.map((c) => [c.id, c.title]));

    return {
      items: rows.map((r) => {
        const student = userMap.get(r.studentId);
        const recorder = userMap.get(r.recordedBy);
        return {
          id: r.id,
          liveClassId: r.liveClassId,
          studentId: r.studentId,
          studentCode: student?.studentProfile?.studentCode ?? null,
          studentName: displayName(student?.profile, student?.email ?? 'Student'),
          institutionId: r.institutionId,
          courseId: r.liveClass.courseId,
          courseTitle: r.liveClass.courseId ? (courseMap.get(r.liveClass.courseId) ?? 'Course') : 'General Session',
          classTitle: r.liveClass.title,
          tutorId: r.liveClass.tutorId,
          tutorName: tutorNameMap.get(r.liveClass.tutorId) ?? 'Tutor',
          sessionStartAt: r.liveClass.startAt,
          sessionStatus: r.liveClass.status,
          status: r.status,
          recordedByName: displayName(recorder?.profile, recorder?.email ?? 'Staff'),
          recordedAt: r.recordedAt,
          updatedAt: r.updatedAt,
          version: r.version,
          correctionCount: r._count.corrections,
          notes: r.notes,
        };
      }),
      total,
      page,
      limit,
    };
  }

  async getRecordDetail(actor: AuthenticatedUser, recordId: string) {
    const scope = await this.resolveInstitutionScope(actor);
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: recordId },
      include: {
        liveClass: {
          select: {
            id: true,
            title: true,
            courseId: true,
            tutorId: true,
            startAt: true,
            endAt: true,
            status: true,
          },
        },
        corrections: {
          orderBy: { modifiedAt: 'desc' },
        },
      },
    });
    if (!record) throw new NotFoundException('Attendance record not found.');

    if (typeof scope === 'string' && record.institutionId !== scope) {
      throw new ForbiddenException('Cross-institution attendance access is denied.');
    }
    if (Array.isArray(scope) && (!record.institutionId || !scope.includes(record.institutionId))) {
      throw new ForbiddenException('Cross-institution attendance access is denied.');
    }

    const userIds = Array.from(
      new Set([
        record.studentId,
        record.recordedBy,
        ...record.corrections.map((c) => c.modifiedBy),
      ]),
    );
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        email: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true } },
      },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    const student = userMap.get(record.studentId);
    const recordTutorName = (await this.tutorNames([record.liveClass.tutorId])).get(record.liveClass.tutorId) ?? 'Tutor';
    const recorder = userMap.get(record.recordedBy);

    const originalStatus =
      record.corrections.length > 0
        ? record.corrections[record.corrections.length - 1].previousStatus
        : record.status;

    return {
      id: record.id,
      liveClassId: record.liveClassId,
      classTitle: record.liveClass.title,
      sessionStartAt: record.liveClass.startAt,
      sessionEndAt: record.liveClass.endAt,
      sessionStatus: record.liveClass.status,
      studentId: record.studentId,
      studentCode: student?.studentProfile?.studentCode ?? null,
      studentName: displayName(student?.profile, student?.email ?? 'Student'),
      tutorName: recordTutorName,
      institutionId: record.institutionId,
      originalStatus,
      status: record.status,
      recordedByName: displayName(recorder?.profile, recorder?.email ?? 'Staff'),
      recordedAt: record.recordedAt,
      updatedAt: record.updatedAt,
      version: record.version,
      notes: record.notes,
      corrections: record.corrections.map((c) => {
        const mod = userMap.get(c.modifiedBy);
        return {
          id: c.id,
          previousStatus: c.previousStatus,
          newStatus: c.newStatus,
          reason: c.reason,
          modifiedByName: displayName(mod?.profile, mod?.email ?? 'Admin'),
          modifiedAt: c.modifiedAt,
        };
      }),
    };
  }

  async getClassAttendance(actor: AuthenticatedUser, liveClassId: string) {
    await this.resolveInstitutionScope(actor);
    return this.classRoster(liveClassId);
  }

  /** A tutor's register for one of the tutor's own classes. */
  async getTutorClassAttendance(actor: AuthenticatedUser, liveClassId: string) {
    await this.assertTutorOwnsClass(actor, liveClassId);
    return this.classRoster(liveClassId, { forTutor: true });
  }

  /** The tutor marks the register (online or in-person) for one of the tutor's own classes. */
  async submitTutorClassAttendance(actor: AuthenticatedUser, liveClassId: string, dto: SubmitClassAttendanceDto) {
    await this.assertTutorOwnsClass(actor, liveClassId);
    return this.recordAttendance(actor, liveClassId, dto);
  }

  /**
   * The register of one class. For a tutor (EDU-TUTOR-E2E-004) a student with no name on their profile is shown by
   * academic id, never by email: tutors are not given students' contact details, and email is not even read.
   */
  private async classRoster(liveClassId: string, opts: { forTutor?: boolean } = {}) {
    const liveClass = await this.prisma.liveClass.findUnique({
      where: { id: liveClassId },
      include: {
        participants: { select: { userId: true, participantRole: true, status: true } },
        attendanceRecords: {
          select: { id: true, studentId: true, status: true, recordedAt: true, version: true, notes: true },
        },
      },
    });
    if (!liveClass) throw new NotFoundException('Class session not found.');

    const userIds = Array.from(new Set(liveClass.participants.map((p) => p.userId)));
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        email: !opts.forTutor,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: { select: { studentCode: true, institutionId: true } },
      },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    const fallbackName = (u: (typeof users)[number] | undefined) =>
      opts.forTutor ? u?.studentProfile?.studentCode ?? 'Student' : u?.email ?? 'Student';
    const recordMap = new Map(liveClass.attendanceRecords.map((r) => [r.studentId, r]));
    const rosterTutorName = (await this.tutorNames([liveClass.tutorId])).get(liveClass.tutorId) ?? 'Tutor';

    return {
      id: liveClass.id,
      title: liveClass.title,
      status: liveClass.status,
      startAt: liveClass.startAt,
      endAt: liveClass.endAt,
      bookingType: liveClass.bookingType,
      deliveryFormat: liveClass.deliveryFormat,
      venueName: liveClass.venueName,
      tutorName: rosterTutorName,
      // Only seat holders are on the register; the tutor is a participant too but never a student.
      participants: liveClass.participants
        .filter((p) => p.participantRole === 'STUDENT')
        .map((p) => {
          const u = userMap.get(p.userId);
          const rec = recordMap.get(p.userId);
          return {
            studentId: p.userId,
            studentCode: u?.studentProfile?.studentCode ?? null,
            studentName: displayName(u?.profile, fallbackName(u)),
            recordId: rec?.id ?? null,
            attendanceStatus: rec?.status ?? 'PENDING',
            recordedAt: rec?.recordedAt ?? null,
            version: rec?.version ?? null,
            notes: rec?.notes ?? null,
          };
        }),
    };
  }

  async submitClassAttendance(
    actor: AuthenticatedUser,
    liveClassId: string,
    dto: SubmitClassAttendanceDto,
  ) {
    await this.resolveInstitutionScope(actor);
    return this.recordAttendance(actor, liveClassId, dto);
  }

  private async recordAttendance(actor: AuthenticatedUser, liveClassId: string, dto: SubmitClassAttendanceDto) {
    const liveClass = await this.prisma.liveClass.findUnique({
      where: { id: liveClassId },
      select: {
        id: true,
        status: true,
        startAt: true,
        participants: { select: { userId: true, participantRole: true } },
      },
    });
    if (!liveClass) throw new NotFoundException('Class session not found.');
    if (liveClass.status === 'CANCELLED') {
      throw new BadRequestException('Cannot record attendance for a cancelled session.');
    }
    if (liveClass.status === 'SCHEDULED' && liveClass.startAt > new Date()) {
      throw new BadRequestException('Cannot record attendance before a session has started.');
    }

    const eligibleIds = new Set(
      liveClass.participants.filter((p) => p.participantRole === 'STUDENT').map((p) => p.userId),
    );
    if (new Set(dto.entries.map((e) => e.studentId)).size !== dto.entries.length) {
      throw new BadRequestException('Each student can appear only once in a register.');
    }
    for (const entry of dto.entries) {
      if (!eligibleIds.has(entry.studentId)) {
        throw new BadRequestException(`Student ${entry.studentId} is not a participant of this class.`);
      }
    }

    const studentProfiles = await this.prisma.studentProfile.findMany({
      where: { userId: { in: dto.entries.map((e) => e.studentId) } },
      select: { userId: true, institutionId: true },
    });
    const instMap = new Map(studentProfiles.map((p) => [p.userId, p.institutionId]));

    const results = await this.prisma.$transaction(
      dto.entries.map((entry) =>
        this.prisma.attendanceRecord.upsert({
          where: { liveClassId_studentId: { liveClassId, studentId: entry.studentId } },
          create: {
            liveClassId,
            studentId: entry.studentId,
            institutionId: instMap.get(entry.studentId) ?? null,
            status: entry.status,
            recordedBy: actor.userId,
            notes: entry.notes?.trim() ?? null,
          },
          update: {
            status: entry.status,
            recordedBy: actor.userId,
            notes: entry.notes?.trim() ?? null,
            version: { increment: 1 },
          },
        }),
      ),
    );

    return { saved: results.length };
  }

  async correctRecord(
    actor: AuthenticatedUser,
    recordId: string,
    dto: CorrectAttendanceDto,
  ) {
    const scope = await this.resolveInstitutionScope(actor);
    const existing = await this.prisma.attendanceRecord.findUnique({
      where: { id: recordId },
      select: { id: true, status: true, institutionId: true, version: true },
    });
    if (!existing) throw new NotFoundException('Attendance record not found.');

    if (typeof scope === 'string' && existing.institutionId !== scope) {
      throw new ForbiddenException('Cross-institution attendance correction is denied.');
    }
    if (Array.isArray(scope) && (!existing.institutionId || !scope.includes(existing.institutionId))) {
      throw new ForbiddenException('Cross-institution attendance correction is denied.');
    }
    if (dto.version !== undefined && dto.version !== existing.version) {
      throw new ConflictException('Attendance record was modified by another administrator. Refresh and retry.');
    }
    if (existing.status === dto.newStatus) {
      throw new BadRequestException('New attendance status must differ from the current status.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updateRes = await tx.attendanceRecord.updateMany({
        where: { id: recordId, version: existing.version },
        data: { status: dto.newStatus, version: { increment: 1 } },
      });
      if (updateRes.count === 0) {
        throw new ConflictException('Concurrent modification detected. Refresh and retry.');
      }
      await tx.attendanceCorrectionAudit.create({
        data: {
          attendanceRecordId: recordId,
          previousStatus: existing.status,
          newStatus: dto.newStatus,
          reason: dto.reason.trim(),
          modifiedBy: actor.userId,
        },
      });
      return tx.attendanceRecord.findUnique({ where: { id: recordId } });
    });

    return updated;
  }

  async getReports(actor: AuthenticatedUser, filter: AttendanceFilterDto) {
    const scope = await this.resolveInstitutionScope(actor, filter.institutionId);
    const where = this.buildRecordWhere(filter, scope);

    const records = await this.prisma.attendanceRecord.findMany({
      where,
      take: 1000,
      select: {
        studentId: true,
        status: true,
        liveClass: { select: { courseId: true, tutorId: true } },
      },
    });

    const agg = <K extends string>(keyFn: (r: (typeof records)[number]) => K) => {
      const map = new Map<K, { total: number; present: number; absent: number; late: number; excused: number }>();
      for (const r of records) {
        const k = keyFn(r);
        const cur = map.get(k) ?? { total: 0, present: 0, absent: 0, late: 0, excused: 0 };
        cur.total += 1;
        if (r.status === 'PRESENT') cur.present += 1;
        else if (r.status === 'ABSENT') cur.absent += 1;
        else if (r.status === 'LATE') cur.late += 1;
        else if (r.status === 'EXCUSED') cur.excused += 1;
        map.set(k, cur);
      }
      return map;
    };

    const byStudent = agg((r) => r.studentId);
    const byTutor = agg((r) => r.liveClass.tutorId);
    const byCourse = agg((r) => r.liveClass.courseId ?? 'GENERAL');

    const userIds = Array.from(byStudent.keys());
    const reportTutorNames = await this.tutorNames(Array.from(byTutor.keys()));
    const courseIds = Array.from(byCourse.keys()).filter((id) => id !== 'GENERAL');
    const [users, courses] = await Promise.all([
      userIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              email: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
            },
          })
        : [],
      courseIds.length > 0
        ? this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } })
        : [],
    ]);
    const uMap = new Map(users.map((u) => [u.id, displayName(u.profile, u.email ?? 'User')]));
    const cMap = new Map(courses.map((c) => [c.id, c.title]));

    const toRows = (map: Map<string, { total: number; present: number; absent: number; late: number; excused: number }>, label: (k: string) => string) =>
      Array.from(map.entries()).map(([id, s]) => ({
        id,
        label: label(id),
        ...s,
        rate: s.total > 0 ? Math.round(((s.present + s.late) / s.total) * 1000) / 10 : null,
      }));

    return {
      students: toRows(byStudent, (id) => uMap.get(id) ?? id),
      tutors: toRows(byTutor, (id) => reportTutorNames.get(id) ?? 'Tutor'),
      courses: toRows(byCourse, (id) => (id === 'GENERAL' ? 'General Session' : (cMap.get(id) ?? id))),
    };
  }

  async exportCsv(actor: AuthenticatedUser, filter: AttendanceFilterDto): Promise<string> {
    const data = await this.listRecords(actor, { ...filter, page: 1, limit: 100 });
    const header = ['Record ID', 'Student', 'Course', 'Class', 'Tutor', 'Session Date', 'Status', 'Recorded By', 'Recorded At'];
    const lines = [
      header.map(csvSafe).join(','),
      ...data.items.map((r) =>
        [
          r.id,
          r.studentName,
          r.courseTitle,
          r.classTitle,
          r.tutorName,
          new Date(r.sessionStartAt).toISOString(),
          r.status,
          r.recordedByName,
          new Date(r.recordedAt).toISOString(),
        ]
          .map(csvSafe)
          .join(','),
      ),
    ];
    return lines.join('\n');
  }

  /**
   * EDU-TUTOR-E2E-004: the caller's own attendance, as the tutors' registers recorded it. The totals use the same rule
   * as the report card (present or late, over all marked classes); a class nobody marked is not counted at all, so an
   * unmarked class is never shown as an absence. Tutor notes on a record are not returned: they are the tutor's.
   */
  async getMyAttendance(actor: AuthenticatedUser, query: { page?: number; limit?: number }) {
    const studentId = actor.userId;
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 50);
    const [counts, byCourse, rows] = await Promise.all([
      this.prisma.attendanceRecord.groupBy({ by: ['status'], where: { studentId }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ course_id: string | null; course_title: string | null; status: string; n: number }[]>(Prisma.sql`
        select l.course_id::text as course_id, c.title as course_title, a.status::text as status, count(*)::int as n
          from attendance_records a
          join live_classes l on l.id = a.live_class_id
          left join courses c on c.id = l.course_id
         where a.student_id = ${studentId}::uuid
         group by l.course_id, c.title, a.status`),
      this.prisma.attendanceRecord.findMany({
        where: { studentId },
        orderBy: [{ liveClass: { startAt: 'desc' } }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, status: true, recordedAt: true,
          liveClass: { select: { id: true, title: true, startAt: true, endAt: true, courseId: true, bookingType: true, deliveryFormat: true } },
        },
      }),
    ]);

    const tally = () => ({ present: 0, late: 0, excused: 0, absent: 0 });
    const add = (t: ReturnType<typeof tally>, status: string, n: number) => {
      const key = status.toLowerCase() as keyof typeof t;
      if (key in t) t[key] += n;
    };
    const finish = (t: ReturnType<typeof tally>) => {
      const totalSessions = t.present + t.late + t.excused + t.absent;
      return { ...t, totalSessions, attendanceRate: totalSessions > 0 ? Number((((t.present + t.late) / totalSessions) * 100).toFixed(2)) : null };
    };
    const total = tally();
    for (const r of counts) add(total, r.status, r._count._all);
    const courses = new Map<string, { courseId: string | null; courseTitle: string | null; t: ReturnType<typeof tally> }>();
    for (const r of byCourse) {
      const key = r.course_id ?? '';
      const c = courses.get(key) ?? courses.set(key, { courseId: r.course_id, courseTitle: r.course_title, t: tally() }).get(key)!;
      add(c.t, r.status, r.n);
    }
    const courseTitles = new Map([...courses.values()].map((c) => [c.courseId, c.courseTitle]));
    const summary = finish(total);
    return {
      summary,
      byCourse: [...courses.values()]
        .map((c) => ({ courseId: c.courseId, courseTitle: c.courseTitle, ...finish(c.t) }))
        .sort((a, b) => (a.courseTitle ?? '').localeCompare(b.courseTitle ?? '')),
      items: rows.map((r) => ({
        id: r.id,
        status: r.status,
        recordedAt: r.recordedAt,
        classId: r.liveClass.id,
        classTitle: r.liveClass.title,
        startAt: r.liveClass.startAt,
        endAt: r.liveClass.endAt,
        courseId: r.liveClass.courseId,
        courseTitle: r.liveClass.courseId ? courseTitles.get(r.liveClass.courseId) ?? null : null,
        bookingType: r.liveClass.bookingType,
        deliveryFormat: r.liveClass.deliveryFormat,
      })),
      total: summary.totalSessions,
      page,
      limit,
    };
  }
}
