// Shapes and date handling for classes (EDU-WEB-025). The API stores instants; everything is shown in the viewer's zone.

export type Audience = 'student' | 'tutor' | 'admin';

export const API_BASE: Record<Audience, string> = {
  student: '/students/me/classes',
  tutor: '/tutors/me/classes',
  admin: '/admin/classes',
};

export interface ClassItem {
  id: string; title: string; description: string | null; courseId: string | null; courseTitle: string | null;
  bookingType?: 'PRIVATE' | 'GROUP'; deliveryFormat?: 'ONLINE' | 'OFFLINE'; maxCapacity?: number; seatsTaken?: number;
  venueName?: string | null; venueAddress?: string | null; venueInstructions?: string | null;
  tutor: { id: string; name: string }; student: { id: string | null; name: string };
  startAt: string; endAt: string; timezone: string; status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED'; cancellationReason: string | null;
  inProgress: boolean; awaitingReview: boolean; hasMeetingLink: boolean; meetingUrl: string | null; canJoin: boolean; joinOpensAt: string; joinBlocked?: boolean;
  canReschedule: boolean; canCancel: boolean; canComplete: boolean; canEditLink: boolean;
  /** A student's seat in a group class: leave it rather than cancel the class for everyone. */
  canLeave?: boolean;
}
export interface GroupSessionItem {
  id: string; title: string; description: string | null; courseId: string | null; courseTitle: string | null;
  tutor: { id: string; name: string }; startAt: string; endAt: string; timezone: string;
  bookingType: 'GROUP'; deliveryFormat: 'ONLINE' | 'OFFLINE'; maxCapacity: number; seatsTaken: number; seatsAvailable: number;
  alreadyJoined: boolean; venueName: string | null; venueAddress: string | null; venueInstructions: string | null;
}
export interface ClassDetailItem extends ClassItem {
  history: { type: string; at: string; by: string; previousStartAt: string | null; newStartAt: string | null; reason: string | null }[];
}
export interface ClassPage { items: ClassItem[]; total: number; page: number; limit: number }
export interface ClassSummary {
  today: number; upcoming: number; completed: number; cancelled: number; review: number; scheduled: number; total: number;
  next: ClassItem | null; recentCompleted: ClassItem[];
}
export interface Slot { startAt: string; endAt: string }
export interface SlotList { timezone: string; slots: Slot[] }
export interface StudentOptions { courses: { courseId: string; title: string; tutors: { tutorId: string; name: string; durations: number[] }[] }[] }
export interface TutorOptions { durations: number[]; courses: { courseId: string; title: string; students: { studentId: string; name: string }[] }[] }
export interface AdminFilters { tutors: { id: string; name: string }[]; students: { id: string; name: string }[]; courses: { id: string; title: string }[] }

export const viewerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** YYYY-MM-DD of an instant on the viewer's calendar. */
export function dayKey(value: string | number | Date, timeZone = viewerZone()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** A calendar date as text, without shifting it between zones. */
export const dayLabel = (date: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

export const timeLabel = (value: string, timeZone = viewerZone()) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(value));

export function dateTimeRange(startAt: string, endAt: string, timeZone = viewerZone()): string {
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(new Date(startAt));
  const zone = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short', timeZone }).formatToParts(new Date(startAt)).find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  return `${date}, ${timeLabel(startAt, timeZone)} – ${timeLabel(endAt, timeZone)} (${zone})`;
}

export function statusLabel(c: Pick<ClassItem, 'status' | 'inProgress' | 'awaitingReview'>): string {
  if (c.status === 'CANCELLED') return 'Cancelled';
  if (c.status === 'COMPLETED') return 'Completed';
  if (c.inProgress) return 'In progress';
  return c.awaitingReview ? 'Not yet marked' : 'Scheduled';
}

export const durationOf = (c: Pick<ClassItem, 'startAt' | 'endAt'>) => Math.round((Date.parse(c.endAt) - Date.parse(c.startAt)) / 60_000);

const UNAVAILABLE = 503;

/** What to say when the class records cannot be read. Never an empty list. */
export const historyError = (error: unknown) =>
  (error as { status?: number } | null)?.status === UNAVAILABLE ? 'Class history is temporarily unavailable.' : 'Unable to load class history. Please try again.';

/** A calendar file for one class. The meeting link is left out: a student is only given it near the start. */
export function calendarFile(c: Pick<ClassItem, 'id' | 'title' | 'courseTitle' | 'startAt' | 'endAt'>, now = new Date()): string {
  const stamp = (value: string | Date) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const text = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Online Global Education//Classes//EN', 'BEGIN:VEVENT',
    `UID:class-${c.id}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(c.startAt)}`, `DTEND:${stamp(c.endAt)}`,
    `SUMMARY:${text(c.title)}`, ...(c.courseTitle ? [`DESCRIPTION:${text(c.courseTitle)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

/** The weeks of a month, Sunday first; null pads the days that belong to the neighbouring months. */
export function monthGrid(month: string): (string | null)[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}
export const addMonths = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

/** Resolves the base classes route for Student vs Tutor Learn Mode vs Tutor Teaching vs Admin. */
export function classBasePath(audience: Audience, pathname: string | null | undefined): string {
  if (audience === 'student' && pathname?.startsWith('/tutor/learn')) {
    return '/tutor/learn/classes';
  }
  return `/${audience}/classes`;
}
