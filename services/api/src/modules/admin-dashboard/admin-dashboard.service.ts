import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PENDING_IN_DATABASE } from '../learning-content/review-decision';
import {
  ActivityCategory,
  DashboardActivityQueryDto,
  DashboardOverviewQueryDto,
  RegistrationGranularity,
} from './admin-dashboard.dto';

const MAX_RANGE_DAYS = 366;
const DEFAULT_RANGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RegistrationBucket {
  bucket: string;
  students: number;
  tutors: number;
  total: number;
}

export interface ActivityFeedItem {
  id: string;
  category: Exclude<ActivityCategory, 'all'>;
  action: string;
  resourceType: string;
  actorLabel: string;
  summary: string;
  createdAt: string;
}

function validateTimezone(timezone: string): string {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return timezone;
  } catch {
    throw new BadRequestException('Invalid IANA timezone');
  }
}

function resolveDateRange(startDate?: string, endDate?: string): { start: Date; end: Date } {
  const now = new Date();
  const end = endDate ? new Date(endDate) : now;
  const start = startDate ? new Date(startDate) : new Date(end.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new BadRequestException('Invalid date filter');
  }
  if (start > end) {
    throw new BadRequestException('startDate must be before or equal to endDate');
  }
  if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new BadRequestException(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);
  }
  return { start, end };
}

export function formatBucketKey(date: Date, granularity: RegistrationGranularity, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '1970');
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '01');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '01');

  if (granularity === 'monthly') {
    return `${year}-${String(month).padStart(2, '0')}`;
  }
  if (granularity === 'weekly') {
    // Anchor week to Monday in the target calendar date
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    const weekday = utcDate.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = weekday === 0 ? -6 : 1 - weekday;
    utcDate.setUTCDate(utcDate.getUTCDate() + diffToMonday);
    return utcDate.toISOString().slice(0, 10);
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(query: DashboardOverviewQueryDto) {
    const timezone = validateTimezone(query.timezone ?? 'UTC');
    const granularity: RegistrationGranularity = query.granularity ?? 'daily';
    const { start, end } = resolveDateRange(query.startDate, query.endDate);
    const now = new Date();

    const activeRoleWhere = (code: string): Prisma.UserWhereInput => ({
      deletedAt: null,
      userRoles: {
        some: {
          status: 'ACTIVE',
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          role: { code },
        },
      },
    });

    const [
      totalStudents,
      activeStudents,
      totalTutors,
      approvedTutors,
      pendingTutorVerification,
      coursesByStatus,
      classesByStatus,
      upcomingClasses,
      activeEnrolments,
      totalSubmissions,
      pendingEvaluations,
      publishedEvaluations,
      totalExams,
      attemptsByStatus,
      publishedResults,
      pendingContentReviews,
      pendingTutorServices,
      accountIssues,
      registrations,
    ] = await Promise.all([
      this.prisma.user.count({ where: activeRoleWhere('STUDENT') }),
      this.prisma.user.count({ where: { ...activeRoleWhere('STUDENT'), accountStatus: 'ACTIVE' } }),
      this.prisma.user.count({ where: activeRoleWhere('TUTOR') }),
      this.prisma.tutorProfile.count({
        where: { verificationStatus: 'APPROVED', user: { deletedAt: null } },
      }),
      this.prisma.tutorProfile.count({
        where: { verificationStatus: { in: ['SUBMITTED', 'UNDER_REVIEW'] }, user: { deletedAt: null } },
      }),
      this.prisma.course.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.liveClass.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.liveClass.count({ where: { status: 'SCHEDULED', endAt: { gt: now } } }),
      this.prisma.studentCourseEnrolment.count({ where: { status: 'ACTIVE' } }),
      this.prisma.assignmentSubmission.count(),
      this.prisma.assignmentSubmission.count({
        where: {
          submissionStatus: { in: ['SUBMITTED', 'UNDER_REVIEW'] },
          evaluations: { none: { evaluationStatus: 'PUBLISHED' } },
        },
      }),
      this.prisma.assignmentEvaluation.count({ where: { evaluationStatus: 'PUBLISHED' } }),
      this.prisma.examination.count(),
      this.prisma.examinationAttempt.groupBy({ by: ['attemptStatus'], _count: { _all: true } }),
      this.prisma.examinationResult.count({ where: { publishedAt: { not: null } } }),
      this.prisma.contentPublicationReview.count({ where: { decision: PENDING_IN_DATABASE } }),
      this.prisma.tutorService.count({ where: { publicationStatus: 'PENDING_APPROVAL' } }),
      this.prisma.user.count({ where: { deletedAt: null, accountStatus: { not: 'ACTIVE' } } }),
      this.prisma.user.findMany({
        where: {
          deletedAt: null,
          createdAt: { gte: start, lte: end },
          userRoles: {
            some: {
              status: 'ACTIVE',
              role: { code: { in: ['STUDENT', 'TUTOR'] } },
            },
          },
        },
        select: {
          createdAt: true,
          userRoles: {
            where: { status: 'ACTIVE' },
            select: { role: { select: { code: true } } },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const courseCount = (status: string) =>
      coursesByStatus.find((g) => g.status === status)?._count._all ?? 0;
    const totalCourses = coursesByStatus.reduce((sum, g) => sum + g._count._all, 0);
    const publishedCourses = courseCount('PUBLISHED');
    const draftCourses = courseCount('DRAFT');

    const classCount = (status: string) =>
      classesByStatus.find((g) => g.status === status)?._count._all ?? 0;
    const totalClasses = classesByStatus.reduce((sum, g) => sum + g._count._all, 0);
    const completedClasses = classCount('COMPLETED');
    const cancelledClasses = classCount('CANCELLED');

    const totalAttempts = attemptsByStatus.reduce((sum, g) => sum + g._count._all, 0);
    const submittedAttempts = attemptsByStatus
      .filter((g) => ['SUBMITTED', 'EVALUATED'].includes(g.attemptStatus))
      .reduce((sum, g) => sum + g._count._all, 0);

    const bucketMap = new Map<string, { students: number; tutors: number }>();
    let periodStudents = 0;
    let periodTutors = 0;

    for (const row of registrations) {
      const key = formatBucketKey(row.createdAt, granularity, timezone);
      const entry = bucketMap.get(key) ?? { students: 0, tutors: 0 };
      const codes = new Set(row.userRoles.map((ur) => ur.role.code));
      if (codes.has('STUDENT')) {
        entry.students += 1;
        periodStudents += 1;
      }
      if (codes.has('TUTOR')) {
        entry.tutors += 1;
        periodTutors += 1;
      }
      bucketMap.set(key, entry);
    }

    const series: RegistrationBucket[] = Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bucket, counts]) => ({
        bucket,
        students: counts.students,
        tutors: counts.tutors,
        total: counts.students + counts.tutors,
      }));

    return {
      overview: {
        totalStudents,
        activeStudents,
        totalTutors,
        approvedTutors,
        pendingTutorVerification,
        totalCourses,
        publishedCourses,
        draftCourses,
        totalClasses,
        upcomingClasses,
        completedClasses,
        cancelledClasses,
      },
      registrations: {
        granularity,
        timezone,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        totals: {
          students: periodStudents,
          tutors: periodTutors,
          combined: periodStudents + periodTutors,
        },
        series,
      },
      academic: {
        courses: {
          total: totalCourses,
          published: publishedCourses,
          draft: draftCourses,
          activeEnrolments,
        },
        classes: {
          total: totalClasses,
          upcoming: upcomingClasses,
          completed: completedClasses,
          cancelled: cancelledClasses,
        },
        assignments: {
          totalSubmissions,
          pendingEvaluations,
          publishedEvaluations,
        },
        examinations: {
          totalExams,
          totalAttempts,
          submittedAttempts,
          publishedResults,
        },
      },
      pendingActions: {
        tutorVerification: pendingTutorVerification,
        contentReviews: pendingContentReviews,
        tutorServices: pendingTutorServices,
        accountIssues,
        pendingEvaluations,
        supportTicketsSupported: false,
      },
    };
  }

  async getActivityFeed(query: DashboardActivityQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 15;
    const category: ActivityCategory = query.category ?? 'all';
    const { start, end } =
      query.startDate || query.endDate
        ? resolveDateRange(query.startDate, query.endDate)
        : { start: undefined, end: undefined };

    const createdAtFilter = start && end ? { gte: start, lte: end } : undefined;
    const takeEach = page * limit;

    const [authzRows, authzTotal, authRows, authTotal, contentRows, contentTotal] =
      await Promise.all([
        category === 'all' || category === 'authorization'
          ? this.prisma.authorizationAuditLog.findMany({
              where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
              orderBy: { createdAt: 'desc' },
              take: takeEach,
              select: {
                id: true,
                action: true,
                resourceType: true,
                createdAt: true,
                actorUser: { select: { email: true } },
              },
            })
          : Promise.resolve([]),
        category === 'all' || category === 'authorization'
          ? this.prisma.authorizationAuditLog.count({
              where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
            })
          : Promise.resolve(0),
        category === 'all' || category === 'authentication'
          ? this.prisma.authenticationEvent.findMany({
              where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
              orderBy: { createdAt: 'desc' },
              take: takeEach,
              select: {
                id: true,
                eventType: true,
                createdAt: true,
                user: { select: { email: true } },
              },
            })
          : Promise.resolve([]),
        category === 'all' || category === 'authentication'
          ? this.prisma.authenticationEvent.count({
              where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
            })
          : Promise.resolve(0),
        category === 'all' || category === 'content'
          ? this.prisma.contentAuditLog.findMany({
              where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
              orderBy: { createdAt: 'desc' },
              take: takeEach,
              select: {
                id: true,
                actionType: true,
                entityType: true,
                actorUserId: true,
                createdAt: true,
              },
            })
          : Promise.resolve([]),
        category === 'all' || category === 'content'
          ? this.prisma.contentAuditLog.count({
              where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
            })
          : Promise.resolve(0),
      ]);

    const combined: ActivityFeedItem[] = [
      ...authzRows.map((r) => ({
        id: `authz:${r.id}`,
        category: 'authorization' as const,
        action: r.action,
        resourceType: r.resourceType,
        actorLabel: r.actorUser?.email ?? 'System',
        summary: `${r.action} on ${r.resourceType}`,
        createdAt: r.createdAt.toISOString(),
      })),
      ...authRows.map((r) => ({
        id: `auth:${r.id}`,
        category: 'authentication' as const,
        action: r.eventType,
        resourceType: 'SESSION',
        actorLabel: r.user?.email ?? 'Anonymous / Unknown',
        summary: `Security event: ${r.eventType}`,
        createdAt: r.createdAt.toISOString(),
      })),
      ...contentRows.map((r) => ({
        id: `content:${r.id}`,
        category: 'content' as const,
        action: r.actionType,
        resourceType: r.entityType,
        actorLabel: `User ${r.actorUserId.slice(0, 8)}`,
        summary: `${r.actionType} on ${r.entityType}`,
        createdAt: r.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const skip = (page - 1) * limit;
    const total = authzTotal + authTotal + contentTotal;

    return {
      items: combined.slice(skip, skip + limit),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
