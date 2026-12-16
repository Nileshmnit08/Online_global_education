import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PrismaAssessmentsRepository } from '../assessments/assessments.repository';
import { PrismaAssignmentsRepository } from '../assignments/assignments.repository';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { sendDueClassReminders } from './class-reminders';
import { NotificationsService } from './notifications.service';

const DAY = 86_400_000;
const WINDOW_DAYS = 30;
const DUE_SOON_MS = 2 * DAY;
/** How old the last look may be before the unread badge looks again. */
const BADGE_SYNC_MS = 60_000;
/** The same for the inbox page, which is opened on purpose and so looks more often. */
const INBOX_SYNC_MS = 15_000;
export interface EventNotice {
  key: string;
  type: string;
  category: 'ACADEMIC' | 'ASSIGNMENT' | 'EXAMINATION' | 'INSTITUTION' | 'LIVE_CLASS';
  title: string;
  message: string;
  at: Date;
  sourceModule: string;
  sourceRecordId: string;
  priority?: string;
  link?: [string, string];
  expiresAt?: Date | null;
}

const when = (d: Date) => `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(d)} UTC`;

/**
 * Turns stored records into inbox entries when their owner looks, instead of from a job runner. Each event has one
 * key per person, so it appears once. Only what the student can already see is used, and nothing about marks.
 */
@Injectable()
export class NotificationSyncService {
  private readonly logger = new Logger(NotificationSyncService.name);
  /** When each person's records were last turned into notices, by this instance. */
  private readonly lastSync = new Map<string, number>();
  /** A look already under way for a person, so two requests at once (badge and inbox) share it. `first` marks a person's first look here. */
  private readonly running = new Map<string, { promise: Promise<void>; first: boolean }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * The first look by this instance is waited for, so what the person opens already includes everything due. Later
   * looks that have gone stale run behind the response instead: about twenty reads must not delay every page, and what
   * they find is there on the next request. A look that is only a refresh is never waited for.
   */
  async syncIfStale(user: AuthenticatedUser, maxAgeMs = BADGE_SYNC_MS): Promise<void> {
    const last = this.lastSync.get(user.userId);
    if (last === undefined) return this.sync(user);
    if (Date.now() - last >= maxAgeMs) void this.sync(user);
    const under = this.running.get(user.userId);
    if (under?.first) await under.promise;
  }

  /** For the inbox page: fresh enough to show what changed a moment ago, without repeating the whole look on every open. */
  syncForInbox(user: AuthenticatedUser): Promise<void> {
    return this.syncIfStale(user, INBOX_SYNC_MS);
  }

  /** Looks now and waits for it. */
  sync(user: AuthenticatedUser): Promise<void> {
    const current = this.running.get(user.userId);
    if (current) return current.promise;
    const first = !this.lastSync.has(user.userId);
    const promise = this.look(user).finally(() => this.running.delete(user.userId));
    this.running.set(user.userId, { promise, first });
    return promise;
  }
  private async look(user: AuthenticatedUser): Promise<void> {
    // Bounded: forgetting only means one extra sync.
    if (this.lastSync.size > 5000) this.lastSync.clear();
    this.lastSync.set(user.userId, Date.now());
    try {
      const account = await this.prisma.user.findUnique({ where: { id: user.userId }, select: { createdAt: true } });
      if (!account) return;
      const now = new Date();
      const since = new Date(Math.max(account.createdAt.getTime(), now.getTime() - WINDOW_DAYS * DAY));
      const sources: Promise<EventNotice[]>[] = [this.announcements(user, account.createdAt, now)];
      // The scheduled job sends reminders; this also makes any that are due when someone looks, so none wait for it.
      await sendDueClassReminders(this.prisma, this.notifications, { userId: user.userId, now })
        .catch((error) => this.logger.warn(`Class reminders failed: ${String(error).slice(0, 200)}`));
      if (user.roles.includes('STUDENT')) {
        sources.push(this.enrolments(user.userId, since), this.assignments(user.userId, since, now), this.examinations(user.userId, since, now), this.results(user.userId, since), this.certificates(user.userId, since));
      }
      // One failing source (a table not yet migrated, say) must not empty the inbox.
      const settled = await Promise.allSettled(sources);
      const notices = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));
      for (const s of settled) if (s.status === 'rejected') this.logger.warn(`Notification source failed: ${String(s.reason).slice(0, 200)}`);
      if (!notices.length) return;
      // Most looks find nothing new: one read of the keys already filed costs less than the write and the preferences read.
      const known = new Set((await this.prisma.notification.findMany({ where: { idempotencyKey: { in: notices.map((n) => `${n.key}:${user.userId}`) } }, select: { idempotencyKey: true } })).map((r) => r.idempotencyKey));
      const added = notices.filter((n) => !known.has(`${n.key}:${user.userId}`));
      if (!added.length) return;

      const muted = await this.notifications.mutedCategories(user.userId);
      await this.prisma.notification.createMany({
        skipDuplicates: true,
        data: added.map((n) => ({
          recipientUserId: user.userId,
          idempotencyKey: `${n.key}:${user.userId}`,
          notificationType: n.type,
          category: n.category,
          title: n.title.slice(0, 200),
          message: n.message,
          sourceModule: n.sourceModule,
          sourceRecordId: n.sourceRecordId,
          priority: n.priority ?? 'MEDIUM',
          deepLinkType: n.link?.[0] ?? null,
          deepLinkReference: n.link?.[1] ?? null,
          createdAt: n.at,
          expiresAt: n.expiresAt ?? null,
          // A muted category is recorded as already filed away, so turning it on later does not flood the inbox.
          archivedAt: muted.has(n.category) && n.priority !== 'CRITICAL' ? now : null,
        })),
      });
    } catch (error) {
      this.logger.warn(`Notification sync failed: ${String(error).slice(0, 200)}`);
    }
  }

  private async announcements(user: AuthenticatedUser, joined: Date, now: Date): Promise<EventNotice[]> {
    const list = await this.notifications.announcementsFor(user.userId, user.roles);
    const courseIds = [...new Set(list.map((a) => a.courseId).filter((id): id is string => !!id))];
    const courses = courseIds.length ? await this.prisma.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } }) : [];
    return list
      .filter((a) => (a.publishAt ?? a.createdAt) >= joined && a.createdBy !== user.userId)
      .map((a) => {
        const course = courses.find((c) => c.id === a.courseId);
        return {
          key: `ann:${a.id}`, type: 'ANNOUNCEMENT', category: 'INSTITUTION' as const,
          title: a.title, message: course ? `${course.title}: ${a.message}` : a.message,
          at: a.publishAt ?? now, sourceModule: 'ANNOUNCEMENTS', sourceRecordId: a.id, priority: a.priority,
          link: a.courseId ? (['COURSE', a.courseId] as [string, string]) : undefined, expiresAt: a.expiresAt,
        };
      });
  }

  private async enrolments(studentId: string, since: Date): Promise<EventNotice[]> {
    const rows = await this.prisma.studentCourseEnrolment.findMany({ where: { studentId, status: 'ACTIVE', createdAt: { gte: since } } });
    const courses = await this.prisma.course.findMany({ where: { id: { in: rows.map((r) => r.courseId) } }, select: { id: true, title: true } });
    return rows.map((r) => ({
      key: `enrol:${r.id}`, type: 'COURSE_ENROLMENT', category: 'ACADEMIC', title: 'Course enrolment confirmed',
      message: `You are enrolled in ${courses.find((c) => c.id === r.courseId)?.title ?? 'a course'}.`,
      at: r.createdAt, sourceModule: 'ENROLMENTS', sourceRecordId: r.id, link: ['COURSE', r.courseId],
    }));
  }

  private async assignments(studentId: string, since: Date, now: Date): Promise<EventNotice[]> {
    const list = await new PrismaAssignmentsRepository(this.prisma).listAssignmentsForStudent(studentId);
    const open = list.filter((a) => a.dueAt > now);
    const handedIn = new Set(
      (await this.prisma.assignmentSubmission.findMany({ where: { studentId, assignmentId: { in: open.map((a) => a.id) }, submittedAt: { not: null } }, select: { assignmentId: true } })).map((s) => s.assignmentId),
    );
    const posted: EventNotice[] = open
      .filter((a) => a.createdAt >= since)
      .map((a) => ({
        key: `asg:${a.id}`, type: 'ASSIGNMENT_PUBLISHED', category: 'ASSIGNMENT', title: 'New assignment',
        message: `"${a.title}" is due ${when(a.dueAt)}.`, at: a.createdAt, sourceModule: 'ASSIGNMENTS', sourceRecordId: a.id, link: ['ASSIGNMENT', a.id],
      }));
    const due: EventNotice[] = open
      .filter((a) => a.dueAt.getTime() - now.getTime() <= DUE_SOON_MS && !handedIn.has(a.id))
      .map((a) => ({
        key: `asg-due:${a.id}`, type: 'ASSIGNMENT_DUE_SOON', category: 'ASSIGNMENT', title: 'Assignment due soon',
        message: `"${a.title}" is due ${when(a.dueAt)} and has not been submitted.`, at: now, sourceModule: 'ASSIGNMENTS', sourceRecordId: a.id,
        priority: 'HIGH', link: ['ASSIGNMENT', a.id], expiresAt: a.dueAt,
      }));
    return [...posted, ...due];
  }

  private async examinations(studentId: string, since: Date, now: Date): Promise<EventNotice[]> {
    const list = await new PrismaAssessmentsRepository(this.prisma).listExaminationsForStudent(studentId);
    return list
      .filter((e) => e.endAt > now && e.createdAt >= since)
      .map((e) => ({
        key: `exam:${e.id}`, type: 'EXAMINATION_SCHEDULED', category: 'EXAMINATION', title: 'Examination scheduled',
        message: `"${e.title}" opens ${when(e.startAt)}.`, at: e.createdAt, sourceModule: 'EXAMINATIONS', sourceRecordId: e.id, link: ['EXAMINATION', e.id],
      }));
  }

  /** Only released results: a published timestamp on the result, and for examinations a published attempt. */
  private async results(studentId: string, since: Date): Promise<EventNotice[]> {
    const [exams, work] = await Promise.all([
      this.prisma.examinationResult.findMany({
        where: { studentId, publishedAt: { gte: since }, attempt: { resultStatus: 'PUBLISHED' } },
        include: { attempt: { include: { examination: { select: { id: true, title: true } } } } },
      }),
      this.prisma.assignmentEvaluation.findMany({
        where: { evaluationStatus: 'PUBLISHED', publishedAt: { gte: since }, submission: { studentId } },
        include: { submission: { include: { assignment: { select: { id: true, title: true } } } } },
      }),
    ]);
    return [
      ...exams.map((r): EventNotice => ({
        key: `exam-result:${r.attemptId}`, type: 'EXAMINATION_RESULT', category: 'EXAMINATION', title: 'Examination result released',
        message: `Your result for "${r.attempt.examination.title}" is available.`, at: r.publishedAt!, sourceModule: 'EXAMINATIONS',
        sourceRecordId: r.attemptId, link: ['RESULT', r.attemptId],
      })),
      ...work.map((e): EventNotice => ({
        key: `asg-result:${e.submissionId}`, type: 'ASSIGNMENT_RESULT', category: 'ASSIGNMENT', title: 'Assignment feedback released',
        message: `Feedback on "${e.submission.assignment.title}" is available.`, at: e.publishedAt!, sourceModule: 'ASSIGNMENTS',
        sourceRecordId: e.submissionId, link: ['ASSIGNMENT', e.submission.assignment.id],
      })),
    ];
  }

  private async certificates(studentId: string, since: Date): Promise<EventNotice[]> {
    const rows = await this.prisma.certificate.findMany({ where: { studentId, status: 'ISSUED', issuedAt: { gte: since } } });
    return rows.map((c) => ({
      key: `cert:${c.id}`, type: 'CERTIFICATE_ISSUED', category: 'ACADEMIC', title: 'Certificate issued',
      message: `Your certificate for "${c.courseTitle}" is available.`, at: c.issuedAt, sourceModule: 'CERTIFICATES', sourceRecordId: c.id, link: ['CERTIFICATE', c.id],
    }));
  }
}
