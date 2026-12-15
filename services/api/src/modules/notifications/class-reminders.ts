import { Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { classEligibility } from '../classes/eligibility';
import { NotificationsService } from './notifications.service';
import { formatWhen, zonesFor } from './recipient-time';

/** How long before a class each reminder falls due, nearest first. */
export const REMINDER_MINUTES = [15, 60, 24 * 60];
const MINUTE = 60_000;
const logger = new Logger('ClassReminders');

/**
 * Creates the reminders that are due now. They are worked out from the classes as they stand, so there is nothing
 * queued to cancel or move: a cancelled class is not read, and a moved class is due at its new time.
 *
 * Only the nearest due reminder is made, so a late run never sends a stale one, and none is made for a time that had
 * already passed when the class was booked or moved. Safe to run any number of times.
 */
export async function sendDueClassReminders(
  prisma: PrismaService,
  notifications: NotificationsService,
  { userId, now = new Date() }: { userId?: string; now?: Date } = {},
): Promise<number> {
  const rows = await prisma.liveClass.findMany({
    where: {
      status: 'SCHEDULED',
      startAt: { gt: now, lte: new Date(now.getTime() + Math.max(...REMINDER_MINUTES) * MINUTE) },
      ...(userId ? { participants: { some: { userId } } } : {}),
    },
    include: { participants: true },
    orderBy: { startAt: 'asc' },
  });
  if (!rows.length) return 0;

  const events = await prisma.liveClassEvent.findMany({
    where: { liveClassId: { in: rows.map((r) => r.id) }, eventType: { in: ['CREATED', 'RESCHEDULED'] } },
    orderBy: { createdAt: 'asc' },
  });
  const scheduled = new Map(events.map((e) => [e.liveClassId, e]));
  const zone = await zonesFor(prisma, rows.flatMap((r) => r.participants.map((p) => p.userId)));

  let made = 0;
  const touched = new Map<string, number>();
  for (const row of rows) {
    const start = row.startAt.getTime();
    const minutes = REMINDER_MINUTES.find((m) => now.getTime() >= start - m * MINUTE);
    const booking = scheduled.get(row.id);
    if (!minutes || start - minutes * MINUTE < (booking?.createdAt ?? row.createdAt).getTime()) continue;

    const studentId = row.participants.find((p) => p.participantRole === 'STUDENT')?.userId;
    // The same rule as joining: nobody is reminded of a class that cannot be joined.
    if (!studentId || !row.courseId || (await classEligibility(prisma, row.tutorId, studentId, row.courseId)).refused) continue;

    for (const p of row.participants) {
      if (userId && p.userId !== userId) continue;
      try {
        const result = await notifications.dispatchNotification({
          recipientUserId: p.userId,
          // Tied to the booking or move that set this time, so moving a class back and forth reminds again.
          idempotencyKey: `class-reminder:${booking?.id ?? `${row.id}:${start}`}:${minutes}:${p.userId}`,
          notificationType: 'CLASS_REMINDER', category: 'LIVE_CLASS', preferenceCategory: 'CLASS_REMINDER',
          title: minutes === REMINDER_MINUTES[0] ? 'Class starting soon' : 'Class reminder',
          message: `"${row.title}" starts on ${formatWhen(row.startAt, zone(p.userId))}.`,
          sourceModule: 'CLASS_REMINDERS', sourceRecordId: row.id, deepLinkType: 'CLASS', deepLinkReference: row.id,
          expiresAt: row.endAt,
        });
        if (!result.deduplicated) {
          made += 1;
          touched.set(row.id, start);
        }
      } catch (error) {
        // Two runs at once can race for the same key; anything still missing is made by the next run.
        logger.warn(`Class reminder failed: ${String(error).slice(0, 200)}`);
      }
    }
  }

  // A class cancelled or moved while this ran must not keep the reminder just made.
  if (touched.size) {
    const current = await prisma.liveClass.findMany({ where: { id: { in: [...touched.keys()] } }, select: { id: true, status: true, startAt: true } });
    const stale = current.filter((c) => c.status !== 'SCHEDULED' || c.startAt.getTime() !== touched.get(c.id)).map((c) => c.id);
    if (stale.length) {
      await prisma.notification.updateMany({ where: { sourceModule: 'CLASS_REMINDERS', sourceRecordId: { in: stale } }, data: { archivedAt: new Date() } });
    }
  }
  return made;
}
