import { Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { formatWhen, zonesFor } from '../notifications/recipient-time';

/**
 * Turns one row of a class's history into inbox notices. The history row is written in the same transaction as the
 * change, so it is the record of what has to be told: a notice that could not be saved is made again from it later.
 * Keys are fixed per event and person, so telling twice changes nothing.
 */
const logger = new Logger('ClassNotices');
const HOUR = 3_600_000;
/** The changes that are worth recovering. Only a class's latest one is: an older one would be out of date. */
const STATE_EVENTS = ['CREATED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED'];

async function load(prisma: PrismaService, eventId: string) {
  const event = await prisma.liveClassEvent.findUnique({ where: { id: eventId }, include: { liveClass: { include: { participants: true } } } });
  return event ? { event, row: event.liveClass } : null;
}
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

/** Who is told about this event, and under which key. */
function recipients({ event, row }: Loaded) {
  const fixed: Record<string, string> = { CREATED: 'created', CANCELLED: 'cancelled', COMPLETED: 'completed' };
  return row.participants
    // Someone who changed the link themselves does not need to be told.
    .filter((p) => event.eventType !== 'MEETING_LINK_UPDATED' || p.userId !== event.actorUserId)
    .map((p) => ({ userId: p.userId, key: `class:${row.id}:${fixed[event.eventType] ?? event.id}:${p.userId}` }));
}

function wording({ event, row }: Loaded, when: (date: Date) => string): { type: string; title: string; message: string } | null {
  const name = `"${row.title}"`;
  switch (event.eventType) {
    case 'CREATED': {
      const booked = row.participants.some((p) => p.participantRole === 'STUDENT' && p.userId === event.actorUserId);
      return { type: booked ? 'CLASS_BOOKED' : 'CLASS_SCHEDULED', title: booked ? 'Class booking confirmed' : 'New class scheduled', message: `${name} is on ${when(event.newStartAt ?? row.startAt)}.` };
    }
    case 'RESCHEDULED':
      return { type: 'CLASS_RESCHEDULED', title: 'Class rescheduled', message: `${name} moved to ${when(event.newStartAt ?? row.startAt)}.` };
    case 'CANCELLED':
      return { type: 'CLASS_CANCELLED', title: 'Class cancelled', message: `${name} on ${when(event.previousStartAt ?? row.startAt)} was cancelled.` };
    case 'COMPLETED':
      return { type: 'CLASS_COMPLETED', title: 'Class completed', message: `${name} on ${when(row.startAt)} was marked completed.` };
    case 'MEETING_LINK_UPDATED':
      // The link itself is never put in a notification.
      return { type: 'CLASS_MEETING_UPDATED', title: 'Meeting details updated', message: `Meeting details for ${name} on ${when(row.startAt)} changed.` };
    default:
      return null;
  }
}

/** Never throws: a failure here must not undo or fail the class change that already happened. Returns notices made. */
export async function publishClassEvent(prisma: PrismaService, notifications: NotificationsService, eventId: string): Promise<number> {
  let made = 0;
  try {
    const found = await load(prisma, eventId);
    if (!found) return 0;
    const to = recipients(found);
    const zone = await zonesFor(prisma, to.map((r) => r.userId));
    for (const { userId, key } of to) {
      const text = wording(found, (date) => formatWhen(date, zone(userId)));
      if (!text) continue;
      try {
        const result = await notifications.dispatchNotification({
          recipientUserId: userId, idempotencyKey: key, notificationType: text.type, category: 'LIVE_CLASS',
          title: text.title, message: text.message, sourceModule: 'CLASSES', sourceRecordId: found.row.id,
          deepLinkType: 'CLASS', deepLinkReference: found.row.id,
        });
        if (!result.deduplicated) made += 1;
      } catch (error) {
        logger.warn(`Class notification failed: ${String(error).slice(0, 200)}`);
      }
    }
  } catch (error) {
    logger.warn(`Class notification failed: ${String(error).slice(0, 200)}`);
  }
  return made;
}

/**
 * Class changes of the last day that someone has not been told about. A change under a minute old is left alone: the
 * request that made it may still be telling people.
 */
export async function missingClassNotices(prisma: PrismaService, now = new Date()) {
  const events = await prisma.liveClassEvent.findMany({
    where: { eventType: { in: STATE_EVENTS }, createdAt: { gt: new Date(now.getTime() - 24 * HOUR), lte: new Date(now.getTime() - 60_000) } },
    orderBy: { createdAt: 'desc' }, include: { liveClass: { include: { participants: true } } },
  });
  const latest = new Map<string, (typeof events)[number]>();
  for (const e of events) if (!latest.has(e.liveClassId)) latest.set(e.liveClassId, e);
  const expected = [...latest.values()].map((event) => ({ event, to: recipients({ event, row: event.liveClass }) }));
  const keys = expected.flatMap((e) => e.to.map((r) => r.key));
  const found = new Set(
    (await prisma.notification.findMany({ where: { idempotencyKey: { in: keys } }, select: { idempotencyKey: true } })).map((n) => n.idempotencyKey),
  );
  return expected
    .map(({ event, to }) => ({ eventId: event.id, eventType: event.eventType, classTitle: event.liveClass.title, at: event.createdAt, missing: to.filter((r) => !found.has(r.key)).length }))
    .filter((e) => e.missing > 0);
}
