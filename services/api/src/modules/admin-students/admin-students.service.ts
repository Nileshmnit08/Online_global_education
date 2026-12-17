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
import {
  AdminEnrollStudentDto,
  AdminStudentListQueryDto,
  LinkParentDto,
  RevokeParentLinkDto,
  WithdrawEnrollmentDto,
} from './admin-students.dto';

@Injectable()
export class AdminStudentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTHORIZATION_REPOSITORY) private readonly authzRepo: IAuthorizationRepository,
  ) {}

  private studentRoleWhere(): Prisma.UserWhereInput {
    return {
      deletedAt: null,
      userRoles: {
        some: {
          status: 'ACTIVE',
          role: { code: 'STUDENT' },
        },
      },
    };
  }

  private async requireStudent(studentId: string) {
    const student = await this.prisma.user.findFirst({
      where: { id: studentId, ...this.studentRoleWhere() },
      select: {
        id: true,
        email: true,
        mobileNumber: true,
        accountStatus: true,
        emailVerifiedAt: true,
        mobileVerifiedAt: true,
        createdAt: true,
        profile: { select: { firstName: true, lastName: true, displayName: true } },
        studentProfile: {
          select: {
            id: true,
            studentCode: true,
            academicStatus: true,
            onboardingStatus: true,
            preferredLanguage: true,
            timezone: true,
          },
        },
      },
    });
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    return student;
  }

  async getSummary() {
    const base = this.studentRoleWhere();
    const [totalStudents, activeStudents, enrolledStudentsGroups, pendingEnrollments] =
      await Promise.all([
        this.prisma.user.count({ where: base }),
        this.prisma.user.count({ where: { ...base, accountStatus: 'ACTIVE' } }),
        this.prisma.studentCourseEnrolment.findMany({
          where: { status: { in: ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'] } },
          select: { studentId: true },
          distinct: ['studentId'],
        }),
        this.prisma.enrolmentRequest.count({ where: { status: 'PENDING' } }),
      ]);

    return {
      totalStudents,
      activeStudents,
      enrolledStudents: enrolledStudentsGroups.length,
      pendingEnrollments,
    };
  }

  async listStudents(query: AdminStudentListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const and: Prisma.UserWhereInput[] = [this.studentRoleWhere()];
    if (query.status) {
      and.push({ accountStatus: query.status });
    }
    if (query.registeredFrom || query.registeredTo) {
      const from = query.registeredFrom
        ? new Date(query.registeredFrom.length === 10 ? `${query.registeredFrom}T00:00:00.000Z` : query.registeredFrom)
        : undefined;
      const to = query.registeredTo
        ? new Date(query.registeredTo.length === 10 ? `${query.registeredTo}T23:59:59.999Z` : query.registeredTo)
        : undefined;
      if (from && to && from > to) {
        throw new BadRequestException('registeredFrom must be before or equal to registeredTo');
      }
      and.push({
        createdAt: {
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {}),
        },
      });
    }
    if (query.search?.trim()) {
      for (const word of query.search.trim().split(/\s+/).filter(Boolean)) {
        const contains = { contains: word, mode: 'insensitive' as const };
        and.push({
          OR: [
            { email: contains },
            { studentProfile: { is: { studentCode: contains } } },
            { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } },
          ],
        });
      }
    }
    if (query.enrolmentStatus) {
      const matched = await this.prisma.studentCourseEnrolment.findMany({
        where: { status: query.enrolmentStatus },
        select: { studentId: true },
        distinct: ['studentId'],
      });
      and.push({ id: { in: matched.map((m) => m.studentId) } });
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
          studentProfile: { select: { studentCode: true, academicStatus: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const studentIds = rows.map((r) => r.id);
    const enrolmentRows = studentIds.length
      ? await this.prisma.studentCourseEnrolment.findMany({
          where: { studentId: { in: studentIds } },
          select: { studentId: true, status: true },
        })
      : [];

    return {
      items: rows.map((u) => {
        const own = enrolmentRows.filter((g) => g.studentId === u.id);
        const enrolledCoursesCount = own.filter((g) => ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'].includes(g.status)).length;
        const completedCoursesCount = own.filter((g) => g.status === 'COMPLETED').length;

        return {
          id: u.id,
          email: u.email,
          name: u.profile?.displayName || [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ') || null,
          accountStatus: u.accountStatus,
          studentCode: u.studentProfile?.studentCode ?? null,
          academicStatus: u.studentProfile?.academicStatus ?? null,
          enrolledCoursesCount,
          completedCoursesCount,
          registeredAt: u.createdAt,
        };
      }),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getStudentOverview(studentId: string) {
    const student = await this.requireStudent(studentId);
    const [guardians, classParticipations, auditLogs] = await Promise.all([
      this.prisma.studentGuardianRelationship.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          guardianUserId: true,
          relationshipType: true,
          isPrimaryGuardian: true,
          accessStatus: true,
          verifiedAt: true,
          revokedAt: true,
          revocationReason: true,
          createdAt: true,
        },
      }),
      this.prisma.liveClassParticipant.findMany({
        where: { userId: studentId },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          id: true,
          status: true,
          liveClass: {
            select: { id: true, title: true, startAt: true, endAt: true, status: true },
          },
        },
      }),
      this.prisma.authorizationAuditLog.findMany({
        where: { targetUserId: studentId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          action: true,
          resourceType: true,
          createdAt: true,
          actorUser: { select: { email: true } },
        },
      }),
    ]);

    const guardianIds = Array.from(new Set(guardians.map((g) => g.guardianUserId)));
    const guardianUsers = guardianIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: guardianIds } },
          select: {
            id: true,
            email: true,
            accountStatus: true,
            profile: { select: { firstName: true, lastName: true, displayName: true } },
          },
        })
      : [];
    const guardianMap = new Map(guardianUsers.map((u) => [u.id, u]));

    return {
      student,
      guardians: guardians.map((g) => {
        const gu = guardianMap.get(g.guardianUserId);
        return {
          id: g.id,
          guardianUserId: g.guardianUserId,
          guardianEmail: gu?.email ?? null,
          guardianName:
            gu?.profile?.displayName ||
            [gu?.profile?.firstName, gu?.profile?.lastName].filter(Boolean).join(' ') ||
            null,
          guardianStatus: gu?.accountStatus ?? 'UNKNOWN',
          relationshipType: g.relationshipType,
          isPrimaryGuardian: g.isPrimaryGuardian,
          accessStatus: g.accessStatus,
          verifiedAt: g.verifiedAt,
          revokedAt: g.revokedAt,
          revocationReason: g.revocationReason,
          createdAt: g.createdAt,
        };
      }),
      classes: classParticipations.map((cp) => ({
        id: cp.id,
        classId: cp.liveClass.id,
        title: cp.liveClass.title,
        startAt: cp.liveClass.startAt,
        status: cp.liveClass.status,
        attendanceStatus: cp.status,
      })),
      activity: auditLogs.map((l) => ({
        id: l.id,
        action: l.action,
        resourceType: l.resourceType,
        actorEmail: l.actorUser?.email ?? 'System',
        createdAt: l.createdAt,
      })),
    };
  }

  async linkParent(actorUserId: string, studentId: string, dto: LinkParentDto) {
    if (dto.parentUserId === studentId) {
      throw new BadRequestException('A user cannot be linked as their own guardian');
    }
    await this.requireStudent(studentId);

    // Verify parent holds an active PARENT role — never trust name or email matches.
    const parent = await this.prisma.user.findFirst({
      where: {
        id: dto.parentUserId,
        deletedAt: null,
        userRoles: { some: { status: 'ACTIVE', role: { code: 'PARENT' } } },
      },
      select: { id: true, email: true },
    });
    if (!parent) {
      throw new BadRequestException('Target user does not hold an active PARENT role');
    }

    const existing = await this.prisma.studentGuardianRelationship.findFirst({
      where: {
        studentId,
        guardianUserId: dto.parentUserId,
        accessStatus: { in: ['ACTIVE', 'PENDING_VERIFICATION'] },
        revokedAt: null,
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('This parent is already linked to the student');
    }

    const now = new Date();
    const created = await this.prisma.studentGuardianRelationship.create({
      data: {
        studentId,
        guardianUserId: dto.parentUserId,
        relationshipType: dto.relationshipType ?? 'LEGAL_GUARDIAN',
        isPrimaryGuardian: dto.isPrimaryGuardian ?? false,
        accessStatus: 'ACTIVE',
        requestedBy: actorUserId,
        verifiedAt: now,
        activatedAt: now,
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
      targetUserId: studentId,
      action: 'PARENT_STUDENT_LINKED',
      resourceType: 'GUARDIAN_RELATIONSHIP',
      resourceId: created.id,
      oldValue: null,
      newValue: {
        guardianUserId: dto.parentUserId,
        relationshipType: created.relationshipType,
        isPrimaryGuardian: created.isPrimaryGuardian,
      },
    });

    return created;
  }

  async revokeParentLink(
    actorUserId: string,
    studentId: string,
    relationshipId: string,
    dto: RevokeParentLinkDto,
  ) {
    await this.requireStudent(studentId);
    const rel = await this.prisma.studentGuardianRelationship.findUnique({
      where: { id: relationshipId },
    });
    if (!rel || rel.studentId !== studentId) {
      throw new NotFoundException('Parent-student relationship not found');
    }
    if (rel.accessStatus === 'REVOKED') {
      throw new ConflictException('Relationship is already revoked');
    }

    const now = new Date();
    const updated = await this.prisma.studentGuardianRelationship.update({
      where: { id: rel.id },
      data: {
        accessStatus: 'REVOKED',
        revokedAt: now,
        revokedBy: actorUserId,
        revocationReason: dto.reason.trim(),
      },
      select: {
        id: true,
        accessStatus: true,
        revokedAt: true,
        revocationReason: true,
      },
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: studentId,
      action: 'PARENT_STUDENT_REVOKED',
      resourceType: 'GUARDIAN_RELATIONSHIP',
      resourceId: rel.id,
      oldValue: { accessStatus: rel.accessStatus },
      newValue: { accessStatus: 'REVOKED', reason: dto.reason.trim() },
    });

    return updated;
  }

  async enrollInCourse(actorUserId: string, studentId: string, dto: AdminEnrollStudentDto) {
    const student = await this.requireStudent(studentId);
    if (student.accountStatus !== 'ACTIVE') {
      throw new BadRequestException('Only ACTIVE students can be enrolled in a course');
    }

    const course = await this.prisma.course.findUnique({
      where: { id: dto.courseId },
      select: { id: true, title: true, status: true },
    });
    if (!course) {
      throw new NotFoundException('Course not found');
    }
    if (course.status !== 'PUBLISHED') {
      throw new BadRequestException('Students can only be enrolled in PUBLISHED courses');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const duplicate = await tx.studentCourseEnrolment.findFirst({
        where: {
          studentId,
          courseId: dto.courseId,
          status: { in: ['ACTIVE', 'IN_PROGRESS', 'ENROLLED', 'PENDING'] },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException('Student is already enrolled in this course');
      }

      return tx.studentCourseEnrolment.create({
        data: {
          studentId,
          courseId: dto.courseId,
          enrolmentSource: 'ADMIN_ASSIGNED',
          status: 'ACTIVE',
        },
        select: {
          id: true,
          studentId: true,
          courseId: true,
          status: true,
          enrolmentSource: true,
          createdAt: true,
        },
      });
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: studentId,
      action: 'STUDENT_COURSE_ENROLLED',
      resourceType: 'COURSE_ENROLMENT',
      resourceId: created.id,
      oldValue: null,
      newValue: { courseId: dto.courseId, courseTitle: course.title },
    });

    return created;
  }

  async withdrawFromCourse(
    actorUserId: string,
    studentId: string,
    enrolmentId: string,
    dto: WithdrawEnrollmentDto,
  ) {
    await this.requireStudent(studentId);
    const enrolment = await this.prisma.studentCourseEnrolment.findUnique({
      where: { id: enrolmentId },
    });
    if (!enrolment || enrolment.studentId !== studentId) {
      throw new NotFoundException('Course enrollment not found');
    }
    if (enrolment.status === 'WITHDRAWN') {
      throw new ConflictException('Enrollment is already withdrawn');
    }

    const now = new Date();
    const updated = await this.prisma.studentCourseEnrolment.update({
      where: { id: enrolment.id },
      data: {
        status: 'WITHDRAWN',
        actualEndDate: now,
      },
      select: {
        id: true,
        courseId: true,
        status: true,
        actualEndDate: true,
      },
    });

    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: studentId,
      action: 'STUDENT_COURSE_WITHDRAWN',
      resourceType: 'COURSE_ENROLMENT',
      resourceId: enrolment.id,
      oldValue: { status: enrolment.status },
      newValue: { status: 'WITHDRAWN', reason: dto.reason?.trim() ?? null },
    });

    return updated;
  }
}
