/** Pure scheduling rules (EDU-WEB-025). All instants are epoch milliseconds; only day boundaries need a time zone. */

export const MINUTE = 60_000;
export const DAY = 86_400_000;
export const STEP_MINUTES = 30;
/** Offered when a tutor has chosen no session lengths of their own. */
export const DEFAULT_DURATIONS = [30, 45, 60, 90];

export interface Span { start: number; end: number }

export interface SlotLimits {
  bufferMinutes: number;
  maximumSessionsPerDay: number;
  maximumDailyTeachingMinutes: number;
  maximumConsecutiveSessions: number;
}

/** The calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function localDate(instant: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

/** The instant a calendar date begins in a time zone. */
export function startOfDay(date: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const naive = Date.UTC(y, m - 1, d);
  const offset = (at: number) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute')) - at;
  };
  // Twice, because the offset at the first guess can differ from the offset at the answer around a clock change.
  const guess = naive - offset(naive);
  return naive - offset(guess);
}

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

const overlaps = (a: Span, b: Span, gap = 0) => a.start < b.end + gap && a.end > b.start - gap;

/** Whether adding a session to the tutor's day would break one of their own limits. */
export function breaksDayLimits(candidate: Span, tutorBusy: Span[], timeZone: string, limits: SlotLimits): boolean {
  const day = localDate(candidate.start, timeZone);
  const sameDay = tutorBusy.filter((b) => localDate(b.start, timeZone) === day);
  if (sameDay.length + 1 > limits.maximumSessionsPerDay) return true;
  const minutes = [...sameDay, candidate].reduce((sum, s) => sum + (s.end - s.start) / MINUTE, 0);
  if (minutes > limits.maximumDailyTeachingMinutes) return true;
  // Sessions separated by no more than the buffer count as one unbroken run.
  const ordered = [...sameDay, candidate].sort((a, b) => a.start - b.start);
  let run = 1;
  let runHasCandidate = ordered[0] === candidate;
  for (let i = 1; i < ordered.length; i++) {
    const joined = ordered[i].start - ordered[i - 1].end <= limits.bufferMinutes * MINUTE;
    run = joined ? run + 1 : 1;
    runHasCandidate = (joined && runHasCandidate) || ordered[i] === candidate;
    if (runHasCandidate && run > limits.maximumConsecutiveSessions) return true;
  }
  return false;
}

/** The start times that can be booked. The same function lists slots and checks a chosen one, so they cannot disagree. */
export function freeStarts(input: {
  windows: Span[];
  tutorBusy: Span[];
  studentBusy: Span[];
  durationMinutes: number;
  earliest: number;
  latest: number;
  timeZone: string;
  limits: SlotLimits;
}): number[] {
  const length = input.durationMinutes * MINUTE;
  const found = new Set<number>();
  for (const window of input.windows) {
    for (let start = window.start; start + length <= window.end; start += STEP_MINUTES * MINUTE) {
      const candidate = { start, end: start + length };
      if (start < input.earliest || start > input.latest) continue;
      if (input.tutorBusy.some((b) => overlaps(candidate, b, input.limits.bufferMinutes * MINUTE))) continue;
      if (input.studentBusy.some((b) => overlaps(candidate, b))) continue;
      if (breaksDayLimits(candidate, input.tutorBusy, input.timeZone, input.limits)) continue;
      found.add(start);
    }
  }
  return [...found].sort((a, b) => a - b);
}
