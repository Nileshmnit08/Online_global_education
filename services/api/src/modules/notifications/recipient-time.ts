import { PrismaService } from '../../database/prisma.service';

/** Used only when a person has set no time zone of their own. */
export const DEFAULT_ZONE = 'Asia/Kolkata';

const known = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/**
 * Each person's own time zone, from their profile. The general preferences table is not read: its column defaults to
 * UTC, so it cannot tell "not set" from a choice.
 */
export async function zonesFor(prisma: PrismaService, userIds: string[]): Promise<(userId: string) => string> {
  const rows = await prisma.userProfile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, timezone: true } });
  const zones = new Map(rows.filter((r) => r.timezone && known(r.timezone)).map((r) => [r.userId, r.timezone!]));
  return (userId) => zones.get(userId) ?? DEFAULT_ZONE;
}

export const formatWhen = (date: Date, timeZone: string) =>
  `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date)} (${timeZone})`;
