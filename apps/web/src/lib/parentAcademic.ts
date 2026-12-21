// EDU-PAR-004: a parent's month of attendance, published results and released tutor feedback for one linked child.

export type AttendanceMark = 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT';

export interface MonthSummary {
  month: string;
  present: number;
  late: number;
  excused: number;
  absent: number;
  totalSessions: number;
  attendanceRate: number | null;
  teachingDays: number;
  holidays: number;
  unmarkedTeachingDays: number;
}

export interface AttendanceDay {
  date: string;
  weekday: number;
  teachingDay: boolean;
  holiday: string | null;
  status: AttendanceMark | null;
  countedInTotals: boolean;
  classes: { classId: string; title: string; courseTitle: string | null; startAt: string; endAt: string; status: AttendanceMark; isTest: boolean }[];
}

export interface ParentMonthlyAttendance {
  studentId: string;
  studentName: string;
  month: string;
  timezone: string;
  days: AttendanceDay[];
  summary: MonthSummary;
  previous: MonthSummary;
  rateChange: number | null;
  containsTestData: boolean;
}

export interface ExamResult {
  id: string;
  examinationId: string;
  examinationTitle: string;
  subjectId: string | null;
  subjectName: string | null;
  courseTitle: string | null;
  maximumMarks: number;
  marksObtained: number;
  percentage: number;
  grade: string;
  passStatus: string;
  heldAt: string;
  publishedAt: string;
  isTest: boolean;
}

export interface TutorFeedback {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  subjectId: string | null;
  subjectName: string | null;
  courseTitle: string | null;
  tutorName: string;
  marksObtained: number;
  maximumMarks: number;
  percentage: number;
  feedback: string;
  releasedAt: string;
  isTest: boolean;
}

export interface ParentAcademicRecord {
  studentId: string;
  studentName: string;
  results: ExamResult[] | null;
  resultsRestriction: string | null;
  feedback: TutorFeedback[] | null;
  feedbackRestriction: string | null;
  containsTestData: boolean;
}

export const monthlyAttendancePath = (studentId: string, month: string, timezone: string) =>
  `/parents/me/children/${encodeURIComponent(studentId)}/attendance/monthly?month=${month}&timezone=${encodeURIComponent(timezone)}`;
export const academicRecordPath = (studentId: string) => `/parents/me/children/${encodeURIComponent(studentId)}/academic-record`;

export const TEST_PREFIX = '[TEST]';
export const isTestText = (text: string | null | undefined) => !!text && text.trimStart().startsWith(TEST_PREFIX);

/** `YYYY-MM` of a date, in the viewer's own calendar. */
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const monthLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

/** The month's days as Monday-first weeks, blank before the 1st and after the last day. */
export function weeksOf<T extends { weekday: number }>(days: T[]): (T | null)[][] {
  if (!days.length) return [];
  const lead = (days[0].weekday + 6) % 7;
  const flat: (T | null)[] = [...Array.from({ length: lead }, () => null), ...days];
  while (flat.length % 7) flat.push(null);
  return Array.from({ length: flat.length / 7 }, (_, w) => flat.slice(w * 7, w * 7 + 7));
}

/** Each subject's results in date order, oldest first, so the last two give the trend. */
export function resultsBySubject(results: ExamResult[]) {
  const by = new Map<string, ExamResult[]>();
  for (const r of results) {
    const key = r.subjectName ?? 'Other';
    (by.get(key) ?? by.set(key, []).get(key)!).push(r);
  }
  return [...by.entries()]
    .map(([subject, list]) => {
      const sorted = [...list].sort((a, b) => a.heldAt.localeCompare(b.heldAt));
      const last = sorted.at(-1)!;
      const before = sorted.at(-2) ?? null;
      return { subject, results: sorted, latest: last, change: before ? Math.round((last.percentage - before.percentage) * 10) / 10 : null };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject));
}

/**
 * The feedback's advice, for "areas for improvement": the sentences after the first. Tutor feedback is one free
 * text; nothing is invented when there is only one sentence.
 */
export function improvementOf(feedback: string): string | null {
  const text = feedback.replace(/^\s*\[TEST\]\s*/, '');
  const sentences = text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text.trim()];
  return sentences.length > 1 ? sentences.slice(1).join(' ') : null;
}

export const MARK_LABEL: Record<AttendanceMark, string> = { PRESENT: 'Present', LATE: 'Late', EXCUSED: 'Excused (leave)', ABSENT: 'Absent' };
export const MARK_TONE: Record<AttendanceMark, string> = {
  PRESENT: 'bg-emerald-500 text-white',
  LATE: 'bg-amber-400 text-slate-900',
  EXCUSED: 'bg-sky-500 text-white',
  ABSENT: 'bg-rose-600 text-white',
};
