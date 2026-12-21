import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { INotificationsRepository, NOTIFICATIONS_REPOSITORY } from '../notifications/interfaces/notifications.interfaces';
import { NotificationsService } from '../notifications/notifications.service';
import { publishClassEvent } from './class-notices';
import { classEligibility, ENROLLED, tutorEligibility } from './eligibility';
import { TutorAvailabilityService } from '../tutors/availability/tutor-availability.service';
import { CancelClassDto, ClassListQueryDto, CreateClassDto, GroupSessionsQueryDto, MeetingLinkDto, RescheduleClassDto, SlotQueryDto, SlotRangeQueryDto, UpdateClassDto } from './classes.dto';
import { hasClassTables, tabWhere } from './tabs';
import { addDays, DAY, DEFAULT_DURATIONS, freeStarts, localDate, MINUTE, SlotLimits, Span, startOfDay } from './slots';

export type Audience = 'student' | 'tutor' | 'admin';
export interface Scope { audience: Audience; userId: string; tutorId?: string }

/** A class can be joined from this long before it starts until it ends. */
export const JOIN_EARLY_MS = 15 * MINUTE;
/** The database defaults, used until a tutor saves preferences of their own. */
const DEFAULTS = { minimumNoticeMinutes: 120, maximumBookingDays: 60, bufferMinutes: 10, maximumSessionsPerDay: 8, maximumDailyTeachingMinutes: 480, maximumConsecutiveSessions: 3 };
const MAX_RANGE_DAYS = 42;

const withPeople = { participants: true } satisfies Prisma.LiveClassInclude;
type ClassRow = Prisma.LiveClassGetPayload<{ include: typeof withPeople }>;
type Db = PrismaService | Prisma.TransactionClient;

/**
 * Persistent classes on the live class tables. A class can only be placed inside the tutor's calculated availability,
 * and every write re-checks that and both people's other classes while holding a lock on each of them.
 */
@Injectable()
export class ClassesService {
  private readonly logger = new Logger(ClassesService.name);
  private schemaReady = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: TutorAvailabilityService,
    private readonly notifications: NotificationsService,
    @Inject(NOTIFICATIONS_REPOSITORY) private readonly notificationRows: INotificationsRepository,
  ) {}

  // ---------------------------------------------------------------- scope

  /** Fails with 503, never with an empty result, while migration 0033 has not been applied. */
  private async assertReady() {
    if (this.schemaReady) return;
    if (!(await hasClassTables(this.prisma))) throw new ServiceUnavailableException('Class scheduling is not available until the database update has been applied');
    this.schemaReady = true;
  }

  async scope(user: AuthenticatedUser, audience: Audience): Promise<Scope> {
    await this.assertReady();
    if (audience !== 'tutor') return { audience, userId: user.userId };
    const profile = await this.prisma.tutorProfile.findUnique({ where: { userId: user.userId }, select: { id: true } });
    if (!profile) throw new ForbiddenException('A tutor profile is required');
    return { audience, userId: user.userId, tutorId: profile.id };
  }

  /** The rows a caller may ever see. Everything else is combined with this, so no filter can widen it. */
  private mine(scope: Scope): Prisma.LiveClassWhereInput {
    if (scope.audience === 'admin') return {};
    if (scope.audience === 'tutor') return { tutorId: scope.tutorId };
    return { participants: { some: { userId: scope.userId, participantRole: 'STUDENT' } } };
  }

  private async find(scope: Scope, id: string): Promise<ClassRow> {
    const row = await this.prisma.liveClass.findFirst({ where: { AND: [{ id }, this.mine(scope)] }, include: withPeople });
    // The same answer for "not yours" and "does not exist".
    if (!row) throw new NotFoundException('Class not found');
    return row;
  }

  // ---------------------------------------------------------------- reading

  async list(scope: Scope, query: ClassListQueryDto) {
    // A filter only ever narrows the caller's own rows. Naming another student is still for administrators.
    if ((scope.audience !== 'admin' && query.studentId) || (scope.audience === 'tutor' && query.tutorId)) {
      throw new BadRequestException('Those filters are for administrators');
    }
    const zone = this.zone(query.timezone);
    const where: Prisma.LiveClassWhereInput[] = [this.mine(scope)];
    if (query.tab) where.push(tabWhere(query.tab, zone, new Date()));
    if (query.status) where.push({ status: query.status });
    if (query.courseId) where.push({ courseId: query.courseId });
    if (query.tutorId) where.push({ tutorId: query.tutorId });
    if (query.studentId) where.push({ participants: { some: { userId: query.studentId, participantRole: 'STUDENT' } } });
    if (query.from) where.push({ startAt: { gte: new Date(startOfDay(query.from, zone)) } });
    if (query.to) where.push({ startAt: { lt: new Date(startOfDay(addDays(query.to, 1), zone)) } });
    if (query.q?.trim()) where.push(await this.search(query.q.trim()));

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    // Upcoming and today read forwards; history, including "all", reads from the latest.
    const newestFirst = (query.tab !== 'upcoming' && query.tab !== 'today') || scope.audience === 'admin';
    const [rows, total] = await Promise.all([
      this.prisma.liveClass.findMany({
        where: { AND: where }, include: withPeople, orderBy: [{ startAt: newestFirst ? 'desc' : 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.liveClass.count({ where: { AND: where } }),
    ]);
    return { items: await this.present(scope, rows), total, page, limit };
  }

  /** Counts for the tabs and dashboards, with the next class and the last completed ones. */
  async summary(scope: Scope, timezone?: string) {
    const zone = this.zone(timezone);
    const now = new Date();
    const mine = this.mine(scope);
    const count = (extra: Prisma.LiveClassWhereInput) => this.prisma.liveClass.count({ where: { AND: [mine, extra] } });
    // Two counts and one grouping instead of seven counts: the tabs are made of the status groups, and a scheduled
    // class is either still ahead ("upcoming") or ended without being confirmed ("review"); end time is never null.
    const [today, upcoming, live, totalParticipants, byStatus, next, recent] = await Promise.all([
      count(tabWhere('today', zone, now)),
      count(tabWhere('upcoming', zone, now)),
      count({ status: 'SCHEDULED', startAt: { lte: now }, endAt: { gte: now } }),
      this.prisma.liveClassParticipant.count({ where: { liveClass: mine } }),
      this.prisma.liveClass.groupBy({ by: ['status'], where: mine, _count: { _all: true } }),
      this.prisma.liveClass.findMany({ where: { AND: [mine, { status: 'SCHEDULED', endAt: { gt: now } }] }, include: withPeople, orderBy: { startAt: 'asc' }, take: 1 }),
      this.prisma.liveClass.findMany({ where: { AND: [mine, { status: 'COMPLETED' }] }, include: withPeople, orderBy: { startAt: 'desc' }, take: 3 }),
    ]);
    const inStatus = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
    const scheduled = inStatus('SCHEDULED');
    const total = byStatus.reduce((sum, r) => sum + r._count._all, 0);
    return {
      today, upcoming, live, totalParticipants, completed: inStatus('COMPLETED'), cancelled: inStatus('CANCELLED'), review: scheduled - upcoming, scheduled, total,
      next: next.length ? (await this.present(scope, next))[0] : null,
      recentCompleted: await this.present(scope, recent),
    };
  }

  async detail(scope: Scope, id: string) {
    const row = await this.find(scope, id);
    const [view] = await this.present(scope, [row]);
    const events = await this.prisma.liveClassEvent.findMany({ where: { liveClassId: id }, orderBy: { createdAt: 'asc' } });
    const names = await this.names(events.map((e) => e.actorUserId).filter((v): v is string => !!v));
    return {
      ...view,
      history: events.map((e) => ({
        type: e.eventType, at: e.createdAt, by: (e.actorUserId && names.get(e.actorUserId)) || 'Unknown',
        previousStartAt: e.previousStartAt, newStartAt: e.newStartAt, reason: e.reason,
      })),
    };
  }

  /** What the caller can book: a student sees tutors of their courses; a tutor sees their courses' students. */
  async options(scope: Scope) {
    if (scope.audience === 'student') {
      const enrolled = await this.prisma.studentCourseEnrolment.findMany({ where: { studentId: scope.userId, status: { in: ENROLLED } }, select: { courseId: true } });
      const courseIds = [...new Set(enrolled.map((e) => e.courseId))];
      const courses = await this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true }, orderBy: { title: 'asc' } });
      const tutors = await this.bookableTutors(courseIds, scope.userId);
      return {
        courses: courses.map((c) => ({
          courseId: c.id, title: c.title,
          tutors: tutors.filter((t) => t.courseId === c.id).map((t) => ({ tutorId: t.tutorId, name: t.name, durations: t.durations })),
        })),
      };
    }
    const ids = await tutorCourseIds(this.prisma, scope.userId);
    const [courses, enrolments, durations] = await Promise.all([
      this.prisma.course.findMany({ where: { id: { in: ids } }, select: { id: true, title: true }, orderBy: { title: 'asc' } }),
      this.prisma.studentCourseEnrolment.findMany({ where: { courseId: { in: ids }, status: { in: ENROLLED }, studentId: { not: scope.userId } }, select: { courseId: true, studentId: true } }),
      this.durations(scope.tutorId!),
    ]);
    const names = await this.names(enrolments.map((e) => e.studentId));
    return {
      durations,
      courses: courses.map((c) => ({
        courseId: c.id, title: c.title,
        students: [...new Set(enrolments.filter((e) => e.courseId === c.id).map((e) => e.studentId))]
          .map((id) => ({ studentId: id, name: names.get(id) ?? 'Student' }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      })),
    };
  }

  /** The tutors, students and courses that appear on the caller's classes (any class for an administrator), for the filter lists. */
  async filters(scope: Scope) {
    const mine = this.mine(scope);
    const [tutors, people, courses] = await Promise.all([
      this.prisma.liveClassParticipant.findMany({ where: { participantRole: 'TUTOR', liveClass: mine }, distinct: ['userId'], select: { userId: true, liveClass: { select: { tutorId: true } } } }),
      this.prisma.liveClassParticipant.findMany({ where: { participantRole: 'STUDENT', liveClass: mine }, distinct: ['userId'], select: { userId: true } }),
      this.prisma.liveClass.findMany({ where: mine, distinct: ['courseId'], select: { courseId: true } }),
    ]);
    const names = await this.names([...tutors, ...people].map((p) => p.userId));
    const named = await this.prisma.course.findMany({
      where: { id: { in: courses.map((c) => c.courseId).filter((v): v is string => !!v) } }, select: { id: true, title: true }, orderBy: { title: 'asc' },
    });
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    return {
      tutors: tutors.map((t) => ({ id: t.liveClass.tutorId, name: names.get(t.userId) ?? 'Tutor' })).sort(byName),
      students: people.map((s) => ({ id: s.userId, name: names.get(s.userId) ?? 'Student' })).sort(byName),
      courses: named,
    };
  }

  private async bookableTutors(courseIds: string[], studentId: string) {
    if (!courseIds.length) return [];
    const expertise = await this.prisma.tutorSubjectExpertise.findMany({
      where: { courseId: { in: courseIds }, tutor: { verificationStatus: 'APPROVED' } },
      select: { courseId: true, tutor: { select: { id: true, userId: true } } },
    });
    const published = new Set(
      (await this.prisma.tutorPublicProfileSetting.findMany({ where: { tutorId: { in: expertise.map((e) => e.tutor.id) }, publicationStatus: 'PUBLISHED' }, select: { tutorId: true } })).map((s) => s.tutorId),
    );
    const allowed = expertise.filter((e) => published.has(e.tutor.id) && e.tutor.userId !== studentId);
    const names = await this.names(allowed.map((e) => e.tutor.userId));
    const unique = new Map(allowed.map((e) => [`${e.tutor.id}:${e.courseId}`, e]));
    return Promise.all(
      [...unique.values()].map(async (e) => ({ tutorId: e.tutor.id, courseId: e.courseId!, name: names.get(e.tutor.userId) ?? 'Tutor', durations: await this.durations(e.tutor.id) })),
    );
  }

  private async durations(tutorId: string): Promise<number[]> {
    const rows = await this.prisma.tutorSessionDurationPreference.findMany({ where: { tutorId, isEnabled: true }, orderBy: { durationMinutes: 'asc' } });
    return rows.length ? rows.map((r) => r.durationMinutes) : DEFAULT_DURATIONS;
  }

  // ---------------------------------------------------------------- eligibility and slots

  /** Resolves the two people and refuses any pairing the platform does not support. Nothing here trusts the caller's IDs. */
  private async pair(scope: Scope, courseId: string, named: { tutorId?: string; studentId?: string }) {
    const tutorId = scope.audience === 'tutor' ? scope.tutorId! : named.tutorId;
    const studentId = scope.audience === 'student' ? scope.userId : named.studentId;
    if (scope.audience === 'tutor' && named.tutorId && named.tutorId !== scope.tutorId) throw new ForbiddenException('You can only schedule your own classes');
    if (scope.audience === 'student' && named.studentId && named.studentId !== scope.userId) throw new ForbiddenException('You can only book for yourself');
    if (!tutorId || !studentId) throw new BadRequestException(scope.audience === 'student' ? 'Choose a tutor' : 'Choose a student');

    const { refused, tutorUserId } = await classEligibility(this.prisma, tutorId, studentId, courseId);
    if (refused === 'tutor') {
      throw new ForbiddenException(scope.audience === 'tutor' ? 'You are not assigned to this course' : 'This tutor cannot be booked for this course');
    }
    if (refused === 'student') {
      throw new ForbiddenException(scope.audience === 'student' ? 'You are not enrolled in this course' : 'This student is not enrolled in the course');
    }
    return { tutorId, tutorUserId: tutorUserId!, studentId };
  }

  /**
   * Fails closed: a class without a course, or a private class without a student, cannot be joined.
   * A group class is asked about the student looking at it (each seat holder separately); for the tutor it is open
   * while the tutor may still teach the course.
   */
  private async mayMeet(row: ClassRow, viewer?: Scope): Promise<boolean> {
    if (!row.courseId) return false;
    if (row.bookingType === 'GROUP') {
      if (viewer?.audience === 'student') {
        return !(await classEligibility(this.prisma, row.tutorId, viewer.userId, row.courseId)).refused;
      }
      return !!(await tutorEligibility(this.prisma, row.tutorId, row.courseId));
    }
    const studentId = row.participants.find((p) => p.participantRole === 'STUDENT')?.userId;
    if (!studentId) return false;
    return !(await classEligibility(this.prisma, row.tutorId, studentId, row.courseId)).refused;
  }

  /** A seat holder in a group class leaves it; only the tutor or an administrator changes the class itself. */
  private assertMayManage(scope: Scope, row: ClassRow) {
    if (scope.audience === 'student' && row.bookingType === 'GROUP') {
      throw new ForbiddenException('Only the tutor can change a group class. Leave the class instead.');
    }
  }

  private async assertPublished(tutorId: string) {
    const setting = await this.prisma.tutorPublicProfileSetting.findFirst({ where: { tutorId, publicationStatus: 'PUBLISHED' }, select: { tutorId: true } });
    if (!setting) throw new ForbiddenException('This tutor cannot be booked for this course');
  }

  private async preferences(tutorId: string) {
    const saved = await this.prisma.tutorSchedulingPreference.findUnique({ where: { tutorId } });
    return { ...DEFAULTS, ...(saved ?? {}) };
  }

  /** Availability windows covering the range, from the same calculation the tutor's calendar uses. */
  private async windows(tutorId: string, courseId: string | null, from: string, to: string) {
    const course = courseId ? await this.prisma.course.findUnique({ where: { id: courseId }, select: { subjectId: true } }) : null;
    const slots = await this.availability.calculateSlotsForTutor(tutorId, {
      fromDate: addDays(from, -1), toDate: addDays(to, 1),
      ...(courseId ? { courseId } : {}), ...(course?.subjectId ? { subjectId: course.subjectId } : {}),
    });
    return {
      spans: slots.map((s) => ({ start: Date.parse(s.startAtUtc), end: Date.parse(s.endAtUtc) })),
      zone: slots[0]?.tutorTimezone,
    };
  }

  private async busy(db: Db, userId: string, from: number, to: number, excludeId?: string): Promise<Span[]> {
    const rows = await db.liveClass.findMany({
      where: {
        status: { not: 'CANCELLED' }, participants: { some: { userId } }, startAt: { lt: new Date(to) }, endAt: { gt: new Date(from) },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { startAt: true, endAt: true },
    });
    return rows.map((r) => ({ start: r.startAt.getTime(), end: r.endAt.getTime() }));
  }

  /** The tutor's rules for a date range. Read before any transaction, so a lock is never held waiting for a connection. */
  private async rules(tutorId: string, courseId: string | null, from: string, to: string, durationMinutes: number) {
    if (!(await this.durations(tutorId)).includes(durationMinutes)) throw new BadRequestException('The tutor does not offer classes of that length');
    const prefs = await this.preferences(tutorId);
    const { spans, zone } = await this.windows(tutorId, courseId, from, to);
    return { prefs, spans, timeZone: zone ?? (prefs as { timezone?: string }).timezone ?? 'UTC', from, to, durationMinutes };
  }

  /** Bookable start times: the tutor's rules minus both people's existing classes. */
  private async open(db: Db, scope: Scope, who: { tutorUserId: string; studentId?: string }, rules: Awaited<ReturnType<ClassesService['rules']>>, excludeId?: string) {
    const { prefs, spans, timeZone, from, to, durationMinutes } = rules;
    const rangeStart = startOfDay(addDays(from, -2), timeZone);
    const rangeEnd = startOfDay(addDays(to, 3), timeZone);
    // One after the other: a transaction has a single connection.
    const tutorBusy = await this.busy(db, who.tutorUserId, rangeStart, rangeEnd, excludeId);
    const studentBusy = who.studentId ? await this.busy(db, who.studentId, rangeStart, rangeEnd, excludeId) : [];
    const now = Date.now();
    const limits: SlotLimits = prefs;
    const starts = freeStarts({
      windows: spans, tutorBusy, studentBusy, durationMinutes, timeZone, limits,
      // The notice period protects the tutor from others; it does not stop a tutor adding a class of their own.
      earliest: scope.audience === 'student' ? now + prefs.minimumNoticeMinutes * MINUTE : now + MINUTE,
      latest: now + prefs.maximumBookingDays * DAY,
    });
    return { starts, timeZone };
  }

  private assertRange(from: string, to: string) {
    const days = (Date.parse(to) - Date.parse(from)) / DAY;
    if (!(days >= 0 && days <= MAX_RANGE_DAYS)) throw new BadRequestException(`Ask for at most ${MAX_RANGE_DAYS} days at a time`);
  }

  private shape(found: { starts: number[]; timeZone: string }, from: string, to: string, durationMinutes: number) {
    // Widened by a day on each side, because the viewer's calendar date can differ from the tutor's.
    const min = addDays(from, -1);
    const max = addDays(to, 1);
    return {
      timezone: found.timeZone,
      slots: found.starts
        .filter((s) => localDate(s, found.timeZone) >= min && localDate(s, found.timeZone) <= max)
        .map((s) => ({ startAt: new Date(s).toISOString(), endAt: new Date(s + durationMinutes * MINUTE).toISOString() })),
    };
  }

  async slots(scope: Scope, query: SlotQueryDto) {
    this.assertRange(query.from, query.to);
    if (scope.audience === 'tutor' && !query.studentId) {
      // Group-class slots: no student yet, so only the tutor's side is checked. tutorEligibility asks by USER id.
      if (!(await tutorEligibility(this.prisma, scope.tutorId!, query.courseId))) throw new ForbiddenException('You are not assigned to this course');
      const found = await this.open(this.prisma, scope, { tutorUserId: scope.userId }, await this.rules(scope.tutorId!, query.courseId, query.from, query.to, query.durationMinutes));
      return this.shape(found, query.from, query.to, query.durationMinutes);
    }
    const who = await this.pair(scope, query.courseId, query);
    if (scope.audience === 'student') await this.assertPublished(who.tutorId);
    const found = await this.open(this.prisma, scope, who, await this.rules(who.tutorId, query.courseId, query.from, query.to, query.durationMinutes));
    return this.shape(found, query.from, query.to, query.durationMinutes);
  }

  async rescheduleSlots(scope: Scope, id: string, query: SlotRangeQueryDto) {
    this.assertRange(query.from, query.to);
    const row = await this.find(scope, id);
    const who = await this.pairOf(scope, row);
    const found = await this.open(this.prisma, scope, who, await this.rules(who.tutorId, row.courseId, query.from, query.to, query.durationMinutes), id);
    // The time the class already has is not a move, so it is not offered.
    const unchanged = row.endAt.getTime() - row.startAt.getTime() === query.durationMinutes * MINUTE ? row.startAt.getTime() : null;
    return this.shape({ ...found, starts: found.starts.filter((s) => s !== unchanged) }, query.from, query.to, query.durationMinutes);
  }

  private async pairOf(scope: Scope, row: ClassRow) {
    const studentId = row.participants.find((p) => p.participantRole === 'STUDENT')?.userId;
    if (!studentId || !row.courseId) throw new BadRequestException('This class cannot be rescheduled');
    // Re-checked: an enrolment or a course assignment may have ended since the class was made.
    const asTutor: Scope = { audience: 'admin', userId: scope.userId };
    return this.pair(asTutor, row.courseId, { tutorId: row.tutorId, studentId });
  }

  // ---------------------------------------------------------------- writing

  /**
   * Holds a lock on both people until the transaction ends, so two requests for overlapping times are handled one after
   * the other and the second sees the first. Locks are taken in a fixed order to avoid deadlock.
   */
  private async locked<T>(userIds: string[], work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      for (const id of [...userIds].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`class:${id}`}))`;
      return work(tx);
    }, { timeout: 15_000, maxWait: 10_000 });
  }

  private async assertOpen(tx: Db, scope: Scope, who: { tutorUserId: string; studentId?: string }, rules: Awaited<ReturnType<ClassesService['rules']>>, start: number, excludeId?: string) {
    const { starts, timeZone } = await this.open(tx, scope, who, rules, excludeId);
    if (!starts.includes(start)) throw new ConflictException('That time is no longer available. Choose another slot.');
    return timeZone;
  }

  /**
   * The teaching service named on a booking must be one of this tutor's own: otherwise another tutor's venue
   * (a private address) could be copied into the class, and the class would point at a service it is not part of.
   */
  private async ownService(tutorId: string, tutorServiceId?: string) {
    if (!tutorServiceId) return null;
    const svc = await this.prisma.tutorService.findFirst({
      where: { id: tutorServiceId, tutorId },
      select: { venueName: true, venueAddress: true, venueInstructions: true },
    });
    if (!svc) throw new BadRequestException('That teaching service is not offered by this tutor');
    return svc;
  }

  private resolveVenue(dto: CreateClassDto, svc: { venueName: string | null; venueAddress: string | null; venueInstructions: string | null } | null) {
    const venueName = dto.venueName?.trim() || svc?.venueName || null;
    const venueAddress = dto.venueAddress?.trim() || svc?.venueAddress || null;
    const venueInstructions = dto.venueInstructions?.trim() || svc?.venueInstructions || null;
    if (!venueName || !venueAddress) {
      throw new BadRequestException('Offline classes require both a teaching venue name and venue address.');
    }
    return { venueName, venueAddress, venueInstructions };
  }

  async create(scope: Scope, dto: CreateClassDto) {
    const bookingType = dto.bookingType ?? 'PRIVATE';
    const deliveryFormat = dto.deliveryFormat ?? 'ONLINE';
    if (bookingType === 'GROUP' && scope.audience === 'student') {
      throw new BadRequestException('Students join scheduled group classes via the group sessions directory.');
    }
    const maxCapacity = bookingType === 'GROUP' ? (dto.maxCapacity ?? 10) : 1;
    if (bookingType === 'GROUP' && maxCapacity < 2) {
      throw new BadRequestException('Scheduled group classes must allow at least 2 seats.');
    }
    let who: { tutorId: string; tutorUserId: string; studentId?: string };
    if (bookingType === 'GROUP' && !dto.studentId) {
      const tutorId = scope.audience === 'tutor' ? scope.tutorId! : dto.tutorId;
      if (!tutorId) throw new BadRequestException('Choose a tutor');
      // The same tutor-side rule as a private class: approved, active and still teaching the course.
      // (tutorEligibility looks the course up by the tutor's USER id; the profile id here is not that.)
      const tutorUserId = await tutorEligibility(this.prisma, tutorId, dto.courseId);
      if (!tutorUserId) throw new ForbiddenException('Tutor is not assigned to this course');
      who = { tutorId, tutorUserId };
    } else {
      who = await this.pair(scope, dto.courseId, dto);
    }
    const service = await this.ownService(who.tutorId, dto.tutorServiceId);
    const venue = deliveryFormat === 'OFFLINE'
      ? this.resolveVenue(dto, service)
      : { venueName: null, venueAddress: null, venueInstructions: null };

    if (scope.audience === 'student') {
      await this.assertPublished(who.tutorId);
      if (dto.meetingUrl) throw new ForbiddenException('Only the tutor can set the meeting link');
    }
    const meetingUrl = deliveryFormat === 'OFFLINE' ? null : this.meetingUrl(dto.meetingUrl);
    const providerCode = deliveryFormat === 'OFFLINE' ? 'IN_PERSON' : meetingUrl ? 'EXTERNAL_LINK' : 'NONE';
    const start = Date.parse(dto.startAt);
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: dto.courseId }, select: { title: true } });

    const date = localDate(start, 'UTC');
    const rules = await this.rules(who.tutorId, dto.courseId, date, date, dto.durationMinutes);
    const lockIds = who.studentId ? [who.tutorUserId, who.studentId] : [who.tutorUserId];

    const { row, eventId } = await this.locked(lockIds, async (tx) => {
      const timeZone = await this.assertOpen(tx, scope, who, rules, start);
      const participants: { userId: string; participantRole: string }[] = [{ userId: who.tutorUserId, participantRole: 'TUTOR' }];
      if (who.studentId) participants.push({ userId: who.studentId, participantRole: 'STUDENT' });
      const made = await tx.liveClass.create({
        data: {
          courseId: dto.courseId, tutorId: who.tutorId,
          title: dto.title?.trim() || `${course.title}${bookingType === 'GROUP' ? ' group class' : ' class'}`.slice(0, 200),
          description: dto.description?.trim() || null, startAt: new Date(start), endAt: new Date(start + dto.durationMinutes * MINUTE),
          timezone: timeZone, bookingType, deliveryFormat, maxCapacity, tutorServiceId: dto.tutorServiceId ?? null,
          venueName: venue.venueName, venueAddress: venue.venueAddress, venueInstructions: venue.venueInstructions,
          providerCode, meetingUrl, createdBy: scope.userId,
          participants: { create: participants },
        },
        include: withPeople,
      });
      const event = await tx.liveClassEvent.create({ data: { liveClassId: made.id, actorUserId: scope.userId, eventType: 'CREATED', newStartAt: made.startAt, newEndAt: made.endAt } });
      return { row: made, eventId: event.id };
    });

    await publishClassEvent(this.prisma, this.notifications, eventId);
    return this.detail(scope, row.id);
  }

  async groupSessions(scope: Scope, query: GroupSessionsQueryDto) {
    await this.assertReady();
    const enrolledCourseIds = scope.audience === 'admin'
      ? undefined
      : (await this.prisma.studentCourseEnrolment.findMany({
          where: { studentId: scope.userId, status: { in: ENROLLED } },
          select: { courseId: true },
        })).map((e) => e.courseId);

    if (enrolledCourseIds && enrolledCourseIds.length === 0) {
      return { items: [], total: 0, page: query.page ?? 1, limit: query.limit ?? 20 };
    }
    if (query.courseId && enrolledCourseIds && !enrolledCourseIds.includes(query.courseId)) {
      throw new ForbiddenException('You are not enrolled in this course');
    }

    const where: Prisma.LiveClassWhereInput = {
      bookingType: 'GROUP',
      status: 'SCHEDULED',
      startAt: {
        gte: query.from ? new Date(startOfDay(query.from, 'UTC')) : new Date(),
        ...(query.to ? { lt: new Date(startOfDay(addDays(query.to, 1), 'UTC')) } : {}),
      },
      ...(query.deliveryFormat ? { deliveryFormat: query.deliveryFormat } : {}),
      ...(query.courseId
        ? { courseId: query.courseId }
        : enrolledCourseIds
          ? { courseId: { in: enrolledCourseIds } }
          : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [rows, total] = await Promise.all([
      this.prisma.liveClass.findMany({
        where, include: withPeople, orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.liveClass.count({ where }),
    ]);

    const names = await this.names(rows.flatMap((r) => r.participants.map((p) => p.userId)));
    const courseIds = [...new Set(rows.map((r) => r.courseId).filter((v): v is string => !!v))];
    const courses = courseIds.length
      ? await this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } })
      : [];

    return {
      items: rows.map((r) => {
        const tutorUserId = r.participants.find((p) => p.participantRole === 'TUTOR')?.userId;
        const students = r.participants.filter((p) => p.participantRole === 'STUDENT');
        const seatsTaken = students.length;
        return {
          id: r.id,
          title: r.title,
          description: r.description,
          courseId: r.courseId,
          courseTitle: courses.find((c) => c.id === r.courseId)?.title ?? null,
          tutor: { id: r.tutorId, name: (tutorUserId && names.get(tutorUserId)) || 'Tutor' },
          startAt: r.startAt,
          endAt: r.endAt,
          timezone: r.timezone,
          bookingType: r.bookingType,
          deliveryFormat: r.deliveryFormat,
          maxCapacity: r.maxCapacity,
          seatsTaken,
          seatsAvailable: Math.max(0, r.maxCapacity - seatsTaken),
          alreadyJoined: students.some((s) => s.userId === scope.userId),
          venueName: r.venueName,
          venueAddress: r.venueAddress,
          venueInstructions: r.venueInstructions,
        };
      }),
      total,
      page,
      limit,
    };
  }

  async joinGroupSession(scope: Scope, id: string) {
    await this.assertReady();
    if (scope.audience !== 'student') throw new ForbiddenException('Only students take seats in group classes');
    const target = await this.prisma.liveClass.findUnique({ where: { id }, select: { bookingType: true, tutorId: true, courseId: true } });
    if (!target || target.bookingType !== 'GROUP' || !target.courseId) throw new NotFoundException('Group class not found');
    // The same rule as a private booking: enrolled and active student, approved tutor still teaching the course,
    // and never the class's own tutor. Asked before the lock, which holds a connection of its own.
    const { refused } = await classEligibility(this.prisma, target.tutorId, scope.userId, target.courseId);
    if (refused === 'student') throw new ForbiddenException('You must be enrolled in this course to join this group class');
    if (refused) throw new ForbiddenException('This group class cannot be booked');
    // Locked on the class (seats) and on the student (their timetable), in the same key order every booking uses, so
    // a private booking and a group seat for one student at one time cannot both get through.
    const eventId = await this.locked([id, scope.userId], async (tx) => {
      // Read again under the lock, so seats are counted one request at a time.
      const row = await tx.liveClass.findUnique({ where: { id }, include: withPeople });
      if (!row || row.bookingType !== 'GROUP') throw new NotFoundException('Group class not found');
      if (row.status !== 'SCHEDULED') throw new ConflictException('This group class is no longer open for booking');
      if (row.startAt.getTime() <= Date.now()) throw new ConflictException('This group class has already started');
      const students = row.participants.filter((p) => p.participantRole === 'STUDENT');
      if (students.some((s) => s.userId === scope.userId)) {
        throw new ConflictException('You have already joined this group class');
      }
      if (students.length >= row.maxCapacity) {
        throw new ConflictException('This group class is full');
      }
      // EDU-TUTOR-E2E-004: the same clash rule as a private booking. Any class the student is in (not cancelled) that
      // overlaps this one refuses the seat; classes that only touch end to start do not overlap.
      const clashes = await this.busy(tx, scope.userId, row.startAt.getTime(), row.endAt.getTime(), id);
      if (clashes.length > 0) {
        throw new ConflictException('You already have a class at this time');
      }
      await tx.liveClassParticipant.create({
        data: { liveClassId: id, userId: scope.userId, participantRole: 'STUDENT', status: 'INVITED' },
      });
      const ev = await tx.liveClassEvent.create({
        data: { liveClassId: id, actorUserId: scope.userId, eventType: 'STUDENT_JOINED_GROUP' },
      });
      return ev.id;
    });
    await publishClassEvent(this.prisma, this.notifications, eventId);
    return this.detail(scope, id);
  }

  async leaveGroupSession(scope: Scope, id: string) {
    await this.assertReady();
    if (scope.audience !== 'student') throw new ForbiddenException('Only students take seats in group classes');
    await this.locked([id], async (tx) => {
      const row = await tx.liveClass.findUnique({ where: { id }, include: withPeople });
      if (!row || row.bookingType !== 'GROUP') throw new NotFoundException('Group class not found');
      if (row.status !== 'SCHEDULED') throw new ConflictException('Cannot leave a non-scheduled class');
      if (row.startAt.getTime() <= Date.now()) throw new ConflictException('Cannot leave a class that has already started');
      const deleted = await tx.liveClassParticipant.deleteMany({
        where: { liveClassId: id, userId: scope.userId, participantRole: 'STUDENT' },
      });
      if (deleted.count === 0) throw new NotFoundException('You are not booked into this group class');
      await tx.liveClassEvent.create({
        data: { liveClassId: id, actorUserId: scope.userId, eventType: 'STUDENT_LEFT_GROUP' },
      });
    });
    return { left: true, id };
  }

  async update(scope: Scope, id: string, dto: UpdateClassDto) {
    const row = await this.find(scope, id);
    this.assertMayManage(scope, row);
    // The same rule as booking: the meeting link is the tutor's to set.
    if (scope.audience === 'student' && dto.meetingUrl !== undefined) throw new ForbiddenException('Only the tutor can set the meeting link');
    if (row.status !== 'SCHEDULED') {
      throw new ConflictException(`Cannot edit a ${row.status.toLowerCase()} class.`);
    }
    const meetingUrl = dto.meetingUrl !== undefined ? this.meetingUrl(dto.meetingUrl) : undefined;
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.liveClass.updateMany({
        where: { id, status: 'SCHEDULED' },
        data: {
          ...(dto.title !== undefined && dto.title.trim() ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
          ...(meetingUrl !== undefined ? { meetingUrl, providerCode: meetingUrl ? 'EXTERNAL_LINK' : 'NONE' } : {}),
        },
      });
      if (updated.count === 0) {
        throw new ConflictException('Class status changed concurrently.');
      }
      await tx.liveClassEvent.create({
        data: { liveClassId: id, actorUserId: scope.userId, eventType: 'UPDATED' },
      });
    });
    return this.detail(scope, id);
  }

  async reschedule(scope: Scope, id: string, dto: RescheduleClassDto) {
    const row = await this.find(scope, id);
    this.assertMayManage(scope, row);
    if (row.status !== 'SCHEDULED') throw new BadRequestException('Only a scheduled class can be rescheduled');
    if (row.startAt.getTime() <= Date.now()) throw new BadRequestException('A class that has started cannot be rescheduled');
    const who = await this.pairOf(scope, row);
    const reason = dto.reason?.trim() || null;
    if (scope.audience === 'admin' && !reason) throw new BadRequestException('Give a reason for changing someone else’s class');
    if (scope.audience === 'student') {
      const { minimumNoticeMinutes } = await this.preferences(who.tutorId);
      if (row.startAt.getTime() - Date.now() < minimumNoticeMinutes * MINUTE) throw new BadRequestException('It is too close to the class to move it. Message your tutor or cancel.');
    }
    const start = Date.parse(dto.startAt);
    const end = start + dto.durationMinutes * MINUTE;
    if (start === row.startAt.getTime() && end === row.endAt.getTime()) throw new BadRequestException('Choose a different time');

    const date = localDate(start, 'UTC');
    const rules = await this.rules(who.tutorId, row.courseId, date, date, dto.durationMinutes);

    const eventId = await this.locked([who.tutorUserId, who.studentId], async (tx) => {
      // Read again under the lock: someone may have cancelled or moved it meanwhile.
      const current = await tx.liveClass.findUniqueOrThrow({ where: { id } });
      if (current.status !== 'SCHEDULED' || current.startAt.getTime() !== row.startAt.getTime()) throw new ConflictException('This class changed while you were editing it. Reload and try again.');
      const timeZone = await this.assertOpen(tx, scope, who, rules, start, id);
      const next = await tx.liveClass.update({ where: { id }, data: { startAt: new Date(start), endAt: new Date(end), timezone: timeZone } });
      const event = await tx.liveClassEvent.create({
        data: { liveClassId: id, actorUserId: scope.userId, eventType: 'RESCHEDULED', previousStartAt: row.startAt, previousEndAt: row.endAt, newStartAt: next.startAt, newEndAt: next.endAt, reason },
      });
      return event.id;
    });

    await this.withdrawReminders(id);
    await publishClassEvent(this.prisma, this.notifications, eventId);
    return this.detail(scope, id);
  }

  async cancel(scope: Scope, id: string, dto: CancelClassDto) {
    const row = await this.find(scope, id);
    this.assertMayManage(scope, row);
    if (scope.audience === 'student' && row.startAt.getTime() <= Date.now()) throw new BadRequestException('A class that has started cannot be cancelled');
    const reason = dto.reason.trim();
    const eventId = await this.prisma.$transaction(async (tx) => {
      // Conditional, so a second request cannot cancel twice or cancel a completed class.
      const changed = await tx.liveClass.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'CANCELLED', cancellationReason: reason } });
      if (!changed.count) throw new BadRequestException('Only a scheduled class can be cancelled');
      return (await tx.liveClassEvent.create({ data: { liveClassId: id, actorUserId: scope.userId, eventType: 'CANCELLED', previousStartAt: row.startAt, previousEndAt: row.endAt, reason } })).id;
    });
    await this.withdrawReminders(id);
    await publishClassEvent(this.prisma, this.notifications, eventId);
    return this.detail(scope, id);
  }

  async complete(scope: Scope, id: string) {
    const row = await this.find(scope, id);
    if (row.startAt.getTime() > Date.now()) throw new BadRequestException('A class cannot be completed before it starts');
    const eventId = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.liveClass.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'COMPLETED' } });
      if (!changed.count) throw new BadRequestException('Only a scheduled class can be completed');
      return (await tx.liveClassEvent.create({ data: { liveClassId: id, actorUserId: scope.userId, eventType: 'COMPLETED' } })).id;
    });
    await this.withdrawReminders(id);
    await publishClassEvent(this.prisma, this.notifications, eventId);
    return this.detail(scope, id);
  }

  async setMeetingLink(scope: Scope, id: string, dto: MeetingLinkDto) {
    const row = await this.find(scope, id);
    if (row.status !== 'SCHEDULED' || row.endAt.getTime() <= Date.now()) throw new BadRequestException('The link can be changed only before a scheduled class ends');
    // One answer for every reason, so it says nothing about the other person's account or enrolment.
    if (!(await this.mayMeet(row))) throw new ForbiddenException('Joining is no longer available for this class');
    const meetingUrl = this.meetingUrl(dto.meetingUrl);
    if (meetingUrl === row.meetingUrl) return this.detail(scope, id);
    const event = await this.prisma.$transaction(async (tx) => {
      await tx.liveClass.update({ where: { id }, data: { meetingUrl, providerCode: meetingUrl ? 'EXTERNAL_LINK' : 'NONE' } });
      return tx.liveClassEvent.create({ data: { liveClassId: id, actorUserId: scope.userId, eventType: 'MEETING_LINK_UPDATED' } });
    });
    await publishClassEvent(this.prisma, this.notifications, event.id);
    return this.detail(scope, id);
  }

  private meetingUrl(value?: string): string | null {
    const text = value?.trim();
    if (!text) return null;
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      throw new BadRequestException('Enter a full meeting link starting with https://');
    }
    if (url.protocol !== 'https:' || url.username || url.password) throw new BadRequestException('Enter a full meeting link starting with https://');
    return url.toString();
  }

  // ---------------------------------------------------------------- notices

  private async withdrawReminders(id: string) {
    try {
      await this.notificationRows.updateNotificationsBySource('CLASS_REMINDERS', id, { archivedAt: new Date() });
    } catch (error) {
      this.logger.warn(`Reminder withdrawal failed: ${String(error).slice(0, 200)}`);
    }
  }

  // ---------------------------------------------------------------- shapes

  private async present(scope: Scope, rows: ClassRow[]) {
    const now = Date.now();
    const names = await this.names(rows.flatMap((r) => r.participants.map((p) => p.userId)));
    const courseIds = [...new Set(rows.map((r) => r.courseId).filter((v): v is string => !!v))];
    const courses = courseIds.length ? await this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } }) : [];
    const notice = new Map<string, number>();
    if (scope.audience === 'student') {
      for (const id of new Set(rows.map((r) => r.tutorId))) notice.set(id, (await this.preferences(id)).minimumNoticeMinutes * MINUTE);
    }
    // Whether each class that could still be joined may be, asked once for each tutor, student and course.
    const asked = new Map<string, Promise<boolean>>();
    const blocked = new Set<string>();
    if (scope.audience !== 'admin') {
      await Promise.all(rows.filter((r) => r.status === 'SCHEDULED' && r.endAt.getTime() > now).map(async (r) => {
        const key = r.bookingType === 'GROUP'
          ? `group:${r.tutorId}:${scope.audience === 'student' ? scope.userId : 'tutor'}:${r.courseId}`
          : `${r.tutorId}:${r.participants.find((p) => p.participantRole === 'STUDENT')?.userId}:${r.courseId}`;
        if (!asked.has(key)) asked.set(key, this.mayMeet(r, scope));
        if (!(await asked.get(key))) blocked.add(r.id);
      }));
    }
    return rows.map((r) => {
      const person = (role: string) => r.participants.find((p) => p.participantRole === role)?.userId;
      const tutorUserId = person('TUTOR');
      const studentId = person('STUDENT');
      const start = r.startAt.getTime();
      const end = r.endAt.getTime();
      const scheduled = r.status === 'SCHEDULED';
      const inWindow = scheduled && now >= start - JOIN_EARLY_MS && now < end;
      // The tutor manages the link until the class ends; the student gets it only while the class can be joined; an
      // administrator never needs it. Neither gets it once the relationship behind the class has ended.
      const open = scheduled && now < end && !blocked.has(r.id);
      const isOffline = r.deliveryFormat === 'OFFLINE';
      const link = !isOffline && open && (scope.audience === 'tutor' || (scope.audience === 'student' && inWindow)) ? r.meetingUrl : null;
      const studentParticipants = r.participants.filter((p) => p.participantRole === 'STUDENT');
      const groupSeat = scope.audience === 'student' && r.bookingType === 'GROUP';
      return {
        id: r.id, title: r.title, description: r.description, courseId: r.courseId,
        courseTitle: courses.find((c) => c.id === r.courseId)?.title ?? null,
        bookingType: r.bookingType,
        deliveryFormat: r.deliveryFormat,
        maxCapacity: r.maxCapacity,
        seatsTaken: studentParticipants.length,
        venueName: r.venueName,
        venueAddress: r.venueAddress,
        venueInstructions: r.venueInstructions,
        tutor: { id: r.tutorId, name: (tutorUserId && names.get(tutorUserId)) || 'Tutor' },
        // A group class names no seat holder: other students' identities are not shared.
        student: r.bookingType === 'GROUP'
          ? { id: null, name: `${studentParticipants.length}/${r.maxCapacity} seats` }
          : { id: studentId ?? null, name: (studentId && names.get(studentId)) || 'Student' },
        startAt: r.startAt, endAt: r.endAt, timezone: r.timezone, status: r.status, cancellationReason: r.cancellationReason,
        inProgress: scheduled && now >= start && now < end,
        awaitingReview: scheduled && now >= end,
        hasMeetingLink: !isOffline && !!r.meetingUrl && r.status !== 'CANCELLED' && !blocked.has(r.id),
        joinBlocked: blocked.has(r.id),
        meetingUrl: link,
        canJoin: !isOffline && inWindow && !!link,
        joinOpensAt: new Date(start - JOIN_EARLY_MS),
        canReschedule: scheduled && now < start && !(groupSeat) && (scope.audience !== 'student' || start - now >= (notice.get(r.tutorId) ?? 0)),
        canCancel: scheduled && !(groupSeat) && (scope.audience !== 'student' || now < start),
        canLeave: groupSeat && scheduled && now < start,
        canComplete: scope.audience === 'tutor' && scheduled && now >= start,
        canEditLink: !isOffline && scope.audience === 'tutor' && open,
      };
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

  private async search(q: string): Promise<Prisma.LiveClassWhereInput> {
    const words = q.split(/\s+/).slice(0, 4);
    const [people, courses] = await Promise.all([
      this.prisma.userProfile.findMany({
        where: { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' as const } }, { lastName: { contains: w, mode: 'insensitive' as const } }, { displayName: { contains: w, mode: 'insensitive' as const } }] })) },
        select: { userId: true }, take: 200,
      }),
      this.prisma.course.findMany({ where: { title: { contains: q, mode: 'insensitive' } }, select: { id: true }, take: 200 }),
    ]);
    return {
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { courseId: { in: courses.map((c) => c.id) } },
        { participants: { some: { userId: { in: people.map((p) => p.userId) } } } },
      ],
    };
  }

  private async names(userIds: string[]) {
    const rows = await this.prisma.userProfile.findMany({ where: { userId: { in: [...new Set(userIds)] } }, select: { userId: true, displayName: true, firstName: true, lastName: true } });
    return new Map(rows.map((p) => [p.userId, p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ')]));
  }
}
