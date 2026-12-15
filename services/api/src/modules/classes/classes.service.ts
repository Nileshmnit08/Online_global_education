import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { INotificationsRepository, NOTIFICATIONS_REPOSITORY } from '../notifications/interfaces/notifications.interfaces';
import { NotificationsService } from '../notifications/notifications.service';
import { TutorAvailabilityService } from '../tutors/availability/tutor-availability.service';
import { CancelClassDto, ClassListQueryDto, CreateClassDto, MeetingLinkDto, RescheduleClassDto, SlotQueryDto, SlotRangeQueryDto } from './classes.dto';
import { addDays, DAY, DEFAULT_DURATIONS, freeStarts, localDate, MINUTE, SlotLimits, Span, startOfDay } from './slots';

export type Audience = 'student' | 'tutor' | 'admin';
export interface Scope { audience: Audience; userId: string; tutorId?: string }

/** A class can be joined from this long before it starts until it ends. */
export const JOIN_EARLY_MS = 15 * MINUTE;
const ENROLLED = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'];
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
    const [row] = await this.prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public.live_class_events') IS NOT NULL AS ok`;
    if (!row?.ok) throw new ServiceUnavailableException('Class scheduling is not available until the database update has been applied');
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
    if (query.tab) where.push(this.tabWhere(query.tab, zone, new Date()));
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
    const [today, upcoming, completed, cancelled, review, scheduled, total, next, recent] = await Promise.all([
      count(this.tabWhere('today', zone, now)),
      count(this.tabWhere('upcoming', zone, now)),
      count(this.tabWhere('completed', zone, now)),
      count(this.tabWhere('cancelled', zone, now)),
      count(this.tabWhere('review', zone, now)),
      count({ status: 'SCHEDULED' }),
      count({}),
      this.prisma.liveClass.findMany({ where: { AND: [mine, { status: 'SCHEDULED', endAt: { gt: now } }] }, include: withPeople, orderBy: { startAt: 'asc' }, take: 1 }),
      this.prisma.liveClass.findMany({ where: { AND: [mine, { status: 'COMPLETED' }] }, include: withPeople, orderBy: { startAt: 'desc' }, take: 3 }),
    ]);
    return {
      today, upcoming, completed, cancelled, review, scheduled, total,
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

    const { refused, tutorUserId } = await this.eligibility(tutorId, studentId, courseId);
    if (refused === 'tutor') {
      throw new ForbiddenException(scope.audience === 'tutor' ? 'You are not assigned to this course' : 'This tutor cannot be booked for this course');
    }
    if (refused === 'student') {
      throw new ForbiddenException(scope.audience === 'student' ? 'You are not enrolled in this course' : 'This student is not enrolled in the course');
    }
    return { tutorId, tutorUserId: tutorUserId!, studentId };
  }

  /**
   * Whether a tutor and a student may meet on a course today, and if not, which side rules it out.
   * Booking and joining both ask this, so access to a class ends when the relationship behind it ends.
   */
  private async eligibility(tutorId: string, studentId: string, courseId: string): Promise<{ refused: 'tutor' | 'student' | null; tutorUserId?: string }> {
    const active = async (id: string) => (await this.prisma.user.findUnique({ where: { id }, select: { accountStatus: true } }))?.accountStatus === 'ACTIVE';
    const tutor = await this.prisma.tutorProfile.findUnique({ where: { id: tutorId }, select: { userId: true, verificationStatus: true } });
    if (!tutor || tutor.verificationStatus !== 'APPROVED' || tutor.userId === studentId || !(await active(tutor.userId)) || !(await tutorCourseIds(this.prisma, tutor.userId, courseId)).length) {
      return { refused: 'tutor' };
    }
    const enrolled = await this.prisma.studentCourseEnrolment.findFirst({
      where: { studentId, courseId, status: { in: ENROLLED } }, select: { id: true },
    });
    if (!enrolled || !(await active(studentId))) return { refused: 'student' };
    return { refused: null, tutorUserId: tutor.userId };
  }

  /** Fails closed: a class without a course or a student cannot be joined. */
  private async mayMeet(row: ClassRow): Promise<boolean> {
    const studentId = row.participants.find((p) => p.participantRole === 'STUDENT')?.userId;
    if (!studentId || !row.courseId) return false;
    return !(await this.eligibility(row.tutorId, studentId, row.courseId)).refused;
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
  private async open(db: Db, scope: Scope, who: { tutorUserId: string; studentId: string }, rules: Awaited<ReturnType<ClassesService['rules']>>, excludeId?: string) {
    const { prefs, spans, timeZone, from, to, durationMinutes } = rules;
    const rangeStart = startOfDay(addDays(from, -2), timeZone);
    const rangeEnd = startOfDay(addDays(to, 3), timeZone);
    // One after the other: a transaction has a single connection.
    const tutorBusy = await this.busy(db, who.tutorUserId, rangeStart, rangeEnd, excludeId);
    const studentBusy = await this.busy(db, who.studentId, rangeStart, rangeEnd, excludeId);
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

  private async assertOpen(tx: Db, scope: Scope, who: { tutorUserId: string; studentId: string }, rules: Awaited<ReturnType<ClassesService['rules']>>, start: number, excludeId?: string) {
    const { starts, timeZone } = await this.open(tx, scope, who, rules, excludeId);
    if (!starts.includes(start)) throw new ConflictException('That time is no longer available. Choose another slot.');
    return timeZone;
  }

  async create(scope: Scope, dto: CreateClassDto) {
    const who = await this.pair(scope, dto.courseId, dto);
    if (scope.audience === 'student') {
      await this.assertPublished(who.tutorId);
      if (dto.meetingUrl) throw new ForbiddenException('Only the tutor can set the meeting link');
    }
    const meetingUrl = this.meetingUrl(dto.meetingUrl);
    const start = Date.parse(dto.startAt);
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: dto.courseId }, select: { title: true } });

    const date = localDate(start, 'UTC');
    const rules = await this.rules(who.tutorId, dto.courseId, date, date, dto.durationMinutes);

    const row = await this.locked([who.tutorUserId, who.studentId], async (tx) => {
      const timeZone = await this.assertOpen(tx, scope, who, rules, start);
      const made = await tx.liveClass.create({
        data: {
          courseId: dto.courseId, tutorId: who.tutorId, title: dto.title?.trim() || `${course.title} class`.slice(0, 200),
          description: dto.description?.trim() || null, startAt: new Date(start), endAt: new Date(start + dto.durationMinutes * MINUTE),
          timezone: timeZone, providerCode: meetingUrl ? 'EXTERNAL_LINK' : 'NONE', meetingUrl, createdBy: scope.userId,
          participants: { create: [{ userId: who.tutorUserId, participantRole: 'TUTOR' }, { userId: who.studentId, participantRole: 'STUDENT' }] },
        },
        include: withPeople,
      });
      await tx.liveClassEvent.create({ data: { liveClassId: made.id, actorUserId: scope.userId, eventType: 'CREATED', newStartAt: made.startAt, newEndAt: made.endAt } });
      return made;
    });

    const booked = scope.audience === 'student';
    await this.tell(row, `created`, booked ? 'CLASS_BOOKED' : 'CLASS_SCHEDULED', booked ? 'Class booking confirmed' : 'New class scheduled',
      `"${row.title}" is on ${this.when(row.startAt, row.timezone)}.`);
    return this.detail(scope, row.id);
  }

  async reschedule(scope: Scope, id: string, dto: RescheduleClassDto) {
    const row = await this.find(scope, id);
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

    const { updated, eventId } = await this.locked([who.tutorUserId, who.studentId], async (tx) => {
      // Read again under the lock: someone may have cancelled or moved it meanwhile.
      const current = await tx.liveClass.findUniqueOrThrow({ where: { id } });
      if (current.status !== 'SCHEDULED' || current.startAt.getTime() !== row.startAt.getTime()) throw new ConflictException('This class changed while you were editing it. Reload and try again.');
      const timeZone = await this.assertOpen(tx, scope, who, rules, start, id);
      const next = await tx.liveClass.update({ where: { id }, data: { startAt: new Date(start), endAt: new Date(end), timezone: timeZone }, include: withPeople });
      const event = await tx.liveClassEvent.create({
        data: { liveClassId: id, actorUserId: scope.userId, eventType: 'RESCHEDULED', previousStartAt: row.startAt, previousEndAt: row.endAt, newStartAt: next.startAt, newEndAt: next.endAt, reason },
      });
      return { updated: next, eventId: event.id };
    });

    await this.withdrawReminders(id);
    await this.tell(updated, eventId, 'CLASS_RESCHEDULED', 'Class rescheduled', `"${updated.title}" moved to ${this.when(updated.startAt, updated.timezone)}.`);
    return this.detail(scope, id);
  }

  async cancel(scope: Scope, id: string, dto: CancelClassDto) {
    const row = await this.find(scope, id);
    if (scope.audience === 'student' && row.startAt.getTime() <= Date.now()) throw new BadRequestException('A class that has started cannot be cancelled');
    const reason = dto.reason.trim();
    await this.prisma.$transaction(async (tx) => {
      // Conditional, so a second request cannot cancel twice or cancel a completed class.
      const changed = await tx.liveClass.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'CANCELLED', cancellationReason: reason } });
      if (!changed.count) throw new BadRequestException('Only a scheduled class can be cancelled');
      await tx.liveClassEvent.create({ data: { liveClassId: id, actorUserId: scope.userId, eventType: 'CANCELLED', previousStartAt: row.startAt, previousEndAt: row.endAt, reason } });
    });
    await this.withdrawReminders(id);
    await this.tell(row, 'cancelled', 'CLASS_CANCELLED', 'Class cancelled', `"${row.title}" on ${this.when(row.startAt, row.timezone)} was cancelled.`);
    return this.detail(scope, id);
  }

  async complete(scope: Scope, id: string) {
    const row = await this.find(scope, id);
    if (row.startAt.getTime() > Date.now()) throw new BadRequestException('A class cannot be completed before it starts');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.liveClass.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'COMPLETED' } });
      if (!changed.count) throw new BadRequestException('Only a scheduled class can be completed');
      await tx.liveClassEvent.create({ data: { liveClassId: id, actorUserId: scope.userId, eventType: 'COMPLETED' } });
    });
    await this.withdrawReminders(id);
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
    // The link itself is never put in a notification.
    await this.tell(row, event.id, 'CLASS_MEETING_UPDATED', 'Meeting details updated',
      `Meeting details for "${row.title}" on ${this.when(row.startAt, row.timezone)} changed.`, scope.userId);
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

  private when(date: Date, timeZone: string) {
    return `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date)} (${timeZone})`;
  }

  /** One inbox entry per person per event. A failure to notify never undoes the class change that already happened. */
  private async tell(row: ClassRow, event: string, type: string, title: string, message: string, skipUserId?: string) {
    for (const p of row.participants) {
      if (p.userId === skipUserId) continue;
      try {
        await this.notifications.dispatchNotification({
          recipientUserId: p.userId, idempotencyKey: `class:${row.id}:${event}:${p.userId}`, notificationType: type, category: 'LIVE_CLASS',
          title, message, sourceModule: 'CLASSES', sourceRecordId: row.id, deepLinkType: 'CLASS', deepLinkReference: row.id,
        });
      } catch (error) {
        this.logger.warn(`Class notification failed: ${String(error).slice(0, 200)}`);
      }
    }
  }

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
        const key = `${r.tutorId}:${r.participants.find((p) => p.participantRole === 'STUDENT')?.userId}:${r.courseId}`;
        if (!asked.has(key)) asked.set(key, this.mayMeet(r));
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
      const link = open && (scope.audience === 'tutor' || (scope.audience === 'student' && inWindow)) ? r.meetingUrl : null;
      return {
        id: r.id, title: r.title, description: r.description, courseId: r.courseId,
        courseTitle: courses.find((c) => c.id === r.courseId)?.title ?? null,
        tutor: { id: r.tutorId, name: (tutorUserId && names.get(tutorUserId)) || 'Tutor' },
        student: { id: studentId ?? null, name: (studentId && names.get(studentId)) || 'Student' },
        startAt: r.startAt, endAt: r.endAt, timezone: r.timezone, status: r.status, cancellationReason: r.cancellationReason,
        inProgress: scheduled && now >= start && now < end,
        awaitingReview: scheduled && now >= end,
        hasMeetingLink: !!r.meetingUrl && r.status !== 'CANCELLED' && !blocked.has(r.id),
        joinBlocked: blocked.has(r.id),
        meetingUrl: link,
        canJoin: inWindow && !!link,
        joinOpensAt: new Date(start - JOIN_EARLY_MS),
        canReschedule: scheduled && now < start && (scope.audience !== 'student' || start - now >= (notice.get(r.tutorId) ?? 0)),
        canCancel: scheduled && (scope.audience !== 'student' || now < start),
        canComplete: scope.audience === 'tutor' && scheduled && now >= start,
        canEditLink: scope.audience === 'tutor' && open,
      };
    });
  }

  private tabWhere(tab: string, zone: string, now: Date): Prisma.LiveClassWhereInput {
    const today = localDate(now.getTime(), zone);
    const from = new Date(startOfDay(today, zone));
    const until = new Date(startOfDay(addDays(today, 1), zone));
    if (tab === 'today') return { status: { not: 'CANCELLED' }, startAt: { gte: from, lt: until } };
    // Upcoming, completed, cancelled and review never overlap and together make up every class.
    if (tab === 'upcoming') return { status: 'SCHEDULED', endAt: { gt: now } };
    if (tab === 'completed') return { status: 'COMPLETED' };
    if (tab === 'cancelled') return { status: 'CANCELLED' };
    // Ended and never confirmed: not counted as completed until the tutor says so.
    return { status: 'SCHEDULED', endAt: { lte: now } };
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
