import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { addDays, localDate, startOfDay } from './slots';

/** One definition of the class tabs, shared by everyone who reads classes. */
export function tabWhere(tab: string, zone: string, now: Date): Prisma.LiveClassWhereInput {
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

/** False while migration 0033 has not been applied. */
export async function hasClassTables(prisma: PrismaService): Promise<boolean> {
  const [row] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public.live_class_events') IS NOT NULL AS ok`;
  return !!row?.ok;
}
