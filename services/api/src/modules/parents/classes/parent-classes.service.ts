import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { hasClassTables, tabWhere } from '../../classes/tabs';
import { IParentsRepository, PARENTS_REPOSITORY } from '../interfaces/parents.interfaces';
import { ClassScheduleProvider, ClassScheduleResponse, MonitoringQueryFilter } from '../monitoring/monitoring-providers.interfaces';
import { ParentClassListQueryDto } from './parent-classes.dto';

/**
 * What a parent may know about a class. Deliberately no meeting link, join flag or provider, and no
 * free text or names from the class history: those belong to the tutor and the student.
 * The description is left out too: it is free text and could carry a link.
 */
export interface ParentClassItem {
  id: string;
  studentId: string;
  studentName: string;
  title: string;
  courseId: string | null;
  courseTitle: string | null;
  tutorName: string;
  startAt: string;
  endAt: string;
  timezone: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  inProgress: boolean;
  awaitingReview: boolean;
}

interface LinkedChild {
  studentId: string;
  studentName: string;
  /** Whether this parent holds VIEW_ENROLMENT for the child. */
  shared: boolean;
}

const withPeople = { participants: true } satisfies Prisma.LiveClassInclude;
type ClassRow = Prisma.LiveClassGetPayload<{ include: typeof withPeople }>;

/** Cancellations older than this are history, not news. */
const RECENT_CANCELLATION_MS = 14 * 86_400_000;

const attending = (studentIds: string[]): Prisma.LiveClassWhereInput => ({
  participants: { some: { participantRole: 'STUDENT', userId: { in: studentIds } } },
});

/**
 * The one source of a parent's view of classes: the list, one class, the dashboard figures and the
 * child calendar. It only reads. Every path to a child's classes goes through an ACTIVE relationship
 * with a granted VIEW_ENROLMENT permission.
 */
@Injectable()
export class ParentClassesService implements ClassScheduleProvider {
  private schemaReady = false;

  constructor(
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    private readonly prisma: PrismaService,
  ) {}

  async list(parentUserId: string, query: ParentClassListQueryDto, requestId?: string) {
    await this.assertReady();
    const linked = await this.linkedChildren(parentUserId);
    // Child IDs from the browser only narrow what the server already allows.
    const asked = query.studentId?.map((id) => this.assertShared(linked, id).studentId);
    const ids = asked?.length ? asked : linked.filter((c) => c.shared).map((c) => c.studentId);

    const zone = this.zone(query.timezone);
    const and: Prisma.LiveClassWhereInput[] = [attending(ids)];
    if (query.tab) and.push(tabWhere(query.tab, zone, new Date()));
    if (query.status) and.push({ status: query.status });
    if (query.courseId) and.push({ courseId: query.courseId });

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    // Today and upcoming read forwards; history reads from the latest.
    const order = query.tab === 'today' || query.tab === 'upcoming' ? 'asc' : 'desc';
    const [rows, total] = await Promise.all([
      this.prisma.liveClass.findMany({
        where: { AND: and }, include: withPeople, orderBy: [{ startAt: order }, { id: 'asc' }],
        skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.liveClass.count({ where: { AND: and } }),
    ]);
    const items = await this.present(rows, linked.filter((c) => ids.includes(c.studentId)));
    await this.logAccess(parentUserId, ids, requestId);
    return { items, total, page, limit };
  }

  /** Counts and highlights for every linked child, used by the Live Classes page and the dashboard. */
  async summary(parentUserId: string, timezone?: string, requestId?: string) {
    await this.assertReady();
    const zone = this.zone(timezone);
    const linked = await this.linkedChildren(parentUserId);
    const shared = linked.filter((c) => c.shared);
    const ids = shared.map((c) => c.studentId);
    const now = new Date();

    const children = await Promise.all(
      linked.map(async (child) => {
        if (!child.shared) return { ...child, counts: null, next: null };
        const mine = attending([child.studentId]);
        const count = (tab?: string) => this.prisma.liveClass.count({ where: { AND: tab ? [mine, tabWhere(tab, zone, now)] : [mine] } });
        const [today, upcoming, completed, cancelled, total, next] = await Promise.all([
          count('today'), count('upcoming'), count('completed'), count('cancelled'), count(),
          this.prisma.liveClass.findMany({ where: { AND: [mine, tabWhere('upcoming', zone, now)] }, include: withPeople, orderBy: { startAt: 'asc' }, take: 1 }),
        ]);
        return { ...child, counts: { today, upcoming, completed, cancelled, total }, next: (await this.present(next, [child]))[0] ?? null };
      }),
    );

    const [completed, cancellations, courseRows] = await Promise.all([
      this.prisma.liveClass.findMany({ where: { AND: [attending(ids), { status: 'COMPLETED' }] }, include: withPeople, orderBy: { startAt: 'desc' }, take: 3 }),
      this.prisma.liveClassEvent.findMany({
        where: { eventType: 'CANCELLED', createdAt: { gte: new Date(now.getTime() - RECENT_CANCELLATION_MS) }, liveClass: attending(ids) },
        include: { liveClass: { include: withPeople } }, orderBy: { createdAt: 'desc' }, take: 3,
      }),
      this.prisma.liveClass.findMany({ where: attending(ids), distinct: ['courseId'], select: { courseId: true } }),
    ]);
    const courses = await this.prisma.course.findMany({
      where: { id: { in: courseRows.map((r) => r.courseId).filter((v): v is string => !!v) } },
      select: { id: true, title: true }, orderBy: { title: 'asc' },
    });
    await this.logAccess(parentUserId, ids, requestId);

    return {
      children,
      courses,
      recentCompleted: await this.present(completed, shared),
      recentCancelled: await this.present(cancellations.map((e) => e.liveClass), shared),
    };
  }

  async detail(parentUserId: string, studentId: string, classId: string, requestId?: string) {
    await this.assertReady();
    const child = this.assertShared(await this.linkedChildren(parentUserId), studentId);
    // Found only among the child's own classes, so any other ID is "not found".
    const row = await this.prisma.liveClass.findFirst({ where: { AND: [{ id: classId }, attending([studentId])] }, include: withPeople });
    if (!row) throw new NotFoundException('Class not found for this child');

    const events = await this.prisma.liveClassEvent.findMany({
      where: { liveClassId: classId, eventType: { in: ['CREATED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED'] } },
      orderBy: { createdAt: 'asc' },
    });
    const [item] = await this.present([row], [child]);
    await this.logAccess(parentUserId, [studentId], requestId);

    return {
      ...item,
      // The platform keeps no attendance for classes, and a completed class does not mean the child attended.
      attendance: null,
      history: events.map((e) => ({
        type: e.eventType, at: e.createdAt.toISOString(),
        previousStartAt: e.previousStartAt?.toISOString() ?? null, newStartAt: e.newStartAt?.toISOString() ?? null,
      })),
    };
  }

  /** Upcoming classes for the child calendar. The caller has already checked VIEW_ENROLMENT. */
  async getUpcomingClasses(studentId: string, timezone: string, filter: MonitoringQueryFilter): Promise<ClassScheduleResponse> {
    if (!(await this.ready())) return { integrationStatus: 'NOT_INTEGRATED', classes: [], lastUpdatedAt: null };
    const and: Prisma.LiveClassWhereInput[] = [attending([studentId]), tabWhere('upcoming', 'UTC', new Date())];
    if (filter.fromDate) and.push({ startAt: { gte: new Date(filter.fromDate) } });
    if (filter.toDate) and.push({ startAt: { lte: new Date(filter.toDate) } });
    const limit = filter.limit ?? 20;
    const rows = await this.prisma.liveClass.findMany({
      where: { AND: and }, include: withPeople, orderBy: { startAt: 'asc' }, skip: ((filter.page ?? 1) - 1) * limit, take: limit,
    });
    const items = await this.present(rows, [{ studentId, studentName: '', shared: true }]);
    return {
      integrationStatus: 'AVAILABLE',
      classes: items.map((c) => ({
        id: c.id, title: c.title, subjectOrCourse: c.courseTitle ?? '',
        startDatetime: c.startAt, endDatetime: c.endAt, timezone,
      })),
      lastUpdatedAt: new Date().toISOString(),
    };
  }

  private async ready() {
    this.schemaReady ||= await hasClassTables(this.prisma);
    return this.schemaReady;
  }

  /** Fails with 503, never with an empty result, while migration 0033 has not been applied. */
  private async assertReady() {
    if (!(await this.ready())) throw new ServiceUnavailableException('Class information is not available until the database update has been applied');
  }

  /** ACTIVE links only: a pending, suspended or revoked link does not even name the child. */
  private async linkedChildren(parentUserId: string): Promise<LinkedChild[]> {
    const relationships = (await this.parentsRepo.listRelationshipsForGuardian(parentUserId)).filter((r) => r.accessStatus === 'ACTIVE');
    const names = await this.names(relationships.map((r) => r.studentId));
    return Promise.all(
      relationships.map(async (rel) => ({
        studentId: rel.studentId,
        studentName: names.get(rel.studentId) || 'Student',
        shared: (await this.parentsRepo.getPermissionsForRelationship(rel.id)).some(
          (p) => p.permissionCode === 'VIEW_ENROLMENT' && p.permissionStatus === 'GRANTED',
        ),
      })),
    );
  }

  private assertShared(linked: LinkedChild[], studentId: string): LinkedChild {
    const child = linked.find((c) => c.studentId === studentId);
    if (!child) throw new ForbiddenException('Active verified guardian relationship required');
    if (!child.shared) throw new ForbiddenException('Missing required guardian permission: VIEW_ENROLMENT');
    return child;
  }

  /** One item for each of these children on each class. Other participants are never listed. */
  private async present(rows: ClassRow[], children: LinkedChild[]): Promise<ParentClassItem[]> {
    const tutorOf = (row: ClassRow) => row.participants.find((p) => p.participantRole === 'TUTOR')?.userId;
    const courseIds = [...new Set(rows.map((r) => r.courseId).filter((v): v is string => !!v))];
    const [names, courses] = await Promise.all([
      this.names(rows.map(tutorOf).filter((v): v is string => !!v)),
      courseIds.length ? this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } }) : [],
    ]);
    const now = Date.now();
    return rows.flatMap((r) => {
      const scheduled = r.status === 'SCHEDULED';
      const tutor = tutorOf(r);
      return children
        .filter((c) => r.participants.some((p) => p.participantRole === 'STUDENT' && p.userId === c.studentId))
        .map((child) => ({
          id: r.id,
          studentId: child.studentId,
          studentName: child.studentName,
          title: r.title,
          courseId: r.courseId,
          courseTitle: courses.find((c) => c.id === r.courseId)?.title ?? null,
          tutorName: (tutor && names.get(tutor)) || 'Tutor',
          startAt: r.startAt.toISOString(),
          endAt: r.endAt.toISOString(),
          timezone: r.timezone,
          status: r.status as ParentClassItem['status'],
          inProgress: scheduled && now >= r.startAt.getTime() && now < r.endAt.getTime(),
          awaitingReview: scheduled && now >= r.endAt.getTime(),
        }));
    });
  }

  private zone(value?: string): string {
    if (!value) return 'UTC';
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return value;
    } catch {
      throw new BadRequestException('Unknown time zone');
    }
  }

  private async names(userIds: string[]) {
    const rows = await this.prisma.userProfile.findMany({
      where: { userId: { in: [...new Set(userIds)] } }, select: { userId: true, displayName: true, firstName: true, lastName: true },
    });
    return new Map(rows.map((p) => [p.userId, p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ')]));
  }

  private async logAccess(parentUserId: string, studentIds: string[], requestId?: string) {
    await Promise.all(
      studentIds.map((studentId) =>
        this.parentsRepo.recordDashboardAccessLog({ parentUserId, studentId, resourceType: 'CLASSES', accessAction: 'VIEW', requestId }),
      ),
    );
  }
}
