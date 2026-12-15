import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { missingClassNotices, publishClassEvent } from '../classes/class-notices';
import { sendDueClassReminders } from './class-reminders';
import { EMAIL_NOTIFICATION_PROVIDER, EmailNotificationProviderInterface } from './interfaces/notifications.interfaces';
import { NotificationsService } from './notifications.service';

const DAY = 86_400_000;
/** After this many tries a message is left as failed for good. */
export const MAX_ATTEMPTS = 3;

/** The scheduled run, and what administrators see of notification delivery. No message text or address leaves here. */
@Injectable()
export class NotificationMonitorService {
  private readonly logger = new Logger(NotificationMonitorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(EMAIL_NOTIFICATION_PROVIDER) private readonly email: EmailNotificationProviderInterface,
  ) {}

  /** Due reminders, class notices that did not get saved, and failed email worth another try. Safe to repeat. */
  async run(now = new Date()) {
    const step = async (name: string, work: () => Promise<number>) => {
      try {
        return await work();
      } catch (error) {
        this.logger.warn(`Notification job step ${name} failed: ${String(error).slice(0, 200)}`);
        return null;
      }
    };
    return {
      reminders: await step('reminders', () => sendDueClassReminders(this.prisma, this.notifications, { now })),
      recovered: await step('recovery', async () => {
        let made = 0;
        for (const e of await missingClassNotices(this.prisma, now)) made += await publishClassEvent(this.prisma, this.notifications, e.eventId);
        return made;
      }),
      retried: await step('retry', () => this.retryEmail(now)),
    };
  }

  /** Only when a provider that really sends is configured. */
  async retryEmail(now = new Date()): Promise<number> {
    if (this.email.available === false) return 0;
    const attempts = await this.prisma.notificationDeliveryAttempt.findMany({
      where: { deliveryChannel: 'EMAIL', attemptedAt: { gt: new Date(now.getTime() - DAY) } },
      orderBy: { attemptNumber: 'asc' },
      include: { notification: { select: { title: true, message: true, recipient: { select: { email: true, accountStatus: true } } } } },
    });
    const latest = new Map(attempts.map((a) => [a.notificationId, a]));
    let tried = 0;
    for (const last of latest.values()) {
      const { recipient, title, message } = last.notification;
      if (last.deliveryStatus !== 'FAILED' || last.attemptNumber >= MAX_ATTEMPTS || !recipient.email || recipient.accountStatus !== 'ACTIVE') continue;
      const result = await this.email.sendEmail({ toEmail: recipient.email, subject: title, bodyText: message })
        .catch((error) => ({ success: false as const, error: String(error).slice(0, 200), providerMessageId: undefined }));
      const attemptNumber = last.attemptNumber + 1;
      await this.prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: last.notificationId, deliveryChannel: 'EMAIL', providerName: this.email.providerName,
          deliveryStatus: result.success ? 'SENT' : attemptNumber >= MAX_ATTEMPTS ? 'DEAD_LETTER' : 'FAILED',
          providerMessageId: result.providerMessageId ?? null, attemptNumber,
          deliveredAt: result.success ? new Date() : null, failureReason: result.error ?? null,
        },
      });
      tried += 1;
    }
    return tried;
  }

  async stats(now = new Date()) {
    const since = new Date(now.getTime() - 30 * DAY);
    const [delivery, types, total, read] = await Promise.all([
      this.prisma.notificationDeliveryAttempt.groupBy({ by: ['deliveryChannel', 'deliveryStatus'], where: { attemptedAt: { gt: since } }, _count: { _all: true } }),
      this.prisma.notification.groupBy({ by: ['notificationType'], where: { createdAt: { gt: since } }, _count: { _all: true } }),
      this.prisma.notification.count({ where: { createdAt: { gt: since } } }),
      this.prisma.notification.count({ where: { createdAt: { gt: since }, readAt: { not: null } } }),
    ]);
    return {
      days: 30, total, read,
      emailAvailable: this.email.available !== false,
      delivery: delivery.map((d) => ({ channel: d.deliveryChannel, status: d.deliveryStatus, count: d._count._all })),
      types: types.map((t) => ({ type: t.notificationType, count: t._count._all })).sort((a, b) => b.count - a.count),
    };
  }

  /** Failed delivery attempts, and class changes someone has not been told about yet. */
  async failures(now = new Date()) {
    const attempts = await this.prisma.notificationDeliveryAttempt.findMany({
      where: { deliveryStatus: { in: ['FAILED', 'DEAD_LETTER'] } },
      orderBy: { attemptedAt: 'desc' }, take: 100,
      include: { notification: { select: { notificationType: true, deliveryAttempts: { select: { deliveryChannel: true, deliveryStatus: true, attemptNumber: true } } } } },
    });
    return {
      attempts: attempts.map((a) => {
        const same = a.notification.deliveryAttempts.filter((o) => o.deliveryChannel === a.deliveryChannel);
        const retry = same.some((o) => o.deliveryStatus === 'SENT' || o.deliveryStatus === 'DELIVERED') ? 'SENT_LATER'
          : same.some((o) => o.deliveryStatus === 'DEAD_LETTER' || o.attemptNumber >= MAX_ATTEMPTS) ? 'GAVE_UP'
          : a.deliveryChannel === 'EMAIL' && this.email.available !== false ? 'WILL_RETRY' : 'NOT_RETRIED';
        return {
          id: a.id, notificationType: a.notification.notificationType, channel: a.deliveryChannel, provider: a.providerName,
          status: a.deliveryStatus, attempt: a.attemptNumber, at: a.attemptedAt, reason: a.failureReason?.slice(0, 200) ?? null, retry,
        };
      }),
      unsent: await missingClassNotices(this.prisma, now),
    };
  }

  /** The latest class changes, with how many people were told. */
  async events() {
    const events = await this.prisma.liveClassEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { liveClass: { select: { id: true, title: true } } } });
    const notices = await this.prisma.notification.findMany({
      where: { sourceModule: 'CLASSES', sourceRecordId: { in: events.map((e) => e.liveClass.id) } },
      select: { idempotencyKey: true },
    });
    const fixed: Record<string, string> = { CREATED: 'created', CANCELLED: 'cancelled', COMPLETED: 'completed' };
    return {
      events: events.map((e) => {
        const prefix = `class:${e.liveClass.id}:${fixed[e.eventType] ?? e.id}:`;
        return { id: e.id, type: e.eventType, classTitle: e.liveClass.title, at: e.createdAt, notices: notices.filter((n) => n.idempotencyKey?.startsWith(prefix)).length };
      }),
    };
  }
}
