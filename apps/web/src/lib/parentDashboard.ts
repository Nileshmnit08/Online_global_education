// EDU-PAR-002: what the parent dashboard shows, worked out from the API's own answers.
// Nothing here invents a figure: a section the link does not share, or the platform does not hold, says so.

export const PARENT_DASHBOARD_PATH = '/parents/me/dashboard';
/** EDU-PAR-PERF-001: the dashboard page reads only these sections of the summary; the API skips the others. */
export const DASHBOARD_PAGE_SECTIONS = 'overview,upcoming';

export interface LinkedChild {
  studentId: string;
  studentName: string;
  accessStatus: string;
  enrolmentCount: number;
  /** Only an ACTIVE link has permissions; the API sends none for any other. */
  grantedPermissions?: string[];
}

/** A section the API marks as not shared (RESTRICTED) or as having no data source yet (NOT_INTEGRATED). */
export type Section = { status?: string; integrationStatus?: string; requiredPermission?: string } & Record<string, unknown>;

export interface Overview extends Section {
  studentProfile?: { displayName?: string; status?: string };
  selectedContext?: { pathwayName: string; status: string } | null;
  academicContexts?: { enrolmentId: string; pathwayName: string; pathwayType: string }[];
  activeCourses?: { id: string; courseId: string }[];
  groups?: { groupId: string; groupName: string; groupType: string }[];
}

export interface CalendarSection extends Section {
  events?: { id: string; title: string; eventType: string; startDatetime: string; endDatetime: string; timezone: string }[];
}

export interface ParentDashboardData {
  parentProfile?: { firstName?: string | null; lastName?: string | null; displayName?: string | null } | null;
  children: LinkedChild[];
  selectedChildId?: string | null;
  summary: { overview?: Overview; upcomingActivities?: CalendarSection } | null;
}

export const isRestricted = (s: Section | null | undefined) => s?.status === 'RESTRICTED';
export const isNotIntegrated = (s: Section | null | undefined) => s?.integrationStatus === 'NOT_INTEGRATED';

export const can = (child: LinkedChild | undefined, permission: string) => !!child?.grantedPermissions?.includes(permission);

/** Marks on the report card need both results and assignments shared, as the API applies it. */
export const canSeeMarks = (child: LinkedChild | undefined) => can(child, 'VIEW_RESULTS') && can(child, 'VIEW_ASSIGNMENTS');

export type LinkState = 'none' | 'pending' | 'ended' | 'active';

/** Which empty state the dashboard shows when no child can be monitored. */
export function linkState(children: LinkedChild[]): LinkState {
  if (children.some((c) => c.accessStatus === 'ACTIVE')) return 'active';
  if (!children.length) return 'none';
  // INVITED and PENDING_* links are on their way to ACTIVE (EDU-020); only SUSPENDED/REVOKED have ended.
  if (children.some((c) => c.accessStatus === 'INVITED' || c.accessStatus.startsWith('PENDING'))) return 'pending';
  return 'ended';
}

export const activeChildren = (children: LinkedChild[]) => children.filter((c) => c.accessStatus === 'ACTIVE');

/** The name the API holds for this parent, then the session's; never the sign-in email as a greeting. */
export function greetingName(profile: ParentDashboardData['parentProfile'], sessionName: string): string | null {
  const fromProfile = profile?.displayName?.trim() || [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim();
  const name = fromProfile || (sessionName.includes('@') ? '' : sessionName.trim());
  return name ? name.split(/\s+/)[0] : null;
}

/** "Parent of Asha", "Parent of Asha and Rohan", "Parent of Asha, Rohan and Mira". */
export function parentOfLine(names: string[]): string {
  if (!names.length) return '';
  if (names.length === 1) return `Parent of ${names[0]}`;
  return `Parent of ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** A percentage for display: null stays a dash, never 0%. */
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);

/** Tutors named on this child's classes in the class summary the dashboard already loads. */
export function tutorsFor(studentId: string, summary: { children: { studentId: string; next: { tutorName: string } | null }[]; recentCompleted: { studentId: string; tutorName: string }[]; recentCancelled: { studentId: string; tutorName: string }[] } | undefined): string[] {
  if (!summary) return [];
  const names = [
    ...summary.children.filter((c) => c.studentId === studentId).flatMap((c) => (c.next ? [c.next.tutorName] : [])),
    ...summary.recentCompleted.filter((c) => c.studentId === studentId).map((c) => c.tutorName),
    ...summary.recentCancelled.filter((c) => c.studentId === studentId).map((c) => c.tutorName),
  ];
  return [...new Set(names.filter(Boolean))];
}

/** Shares of a marked-class bar; empty when nothing is marked, so no bar is drawn from zeros. */
export function attendanceShares(a: { totalSessions: number; present: number; late: number; excused: number; absent: number } | null) {
  if (!a || !a.totalSessions) return [];
  return (
    [
      ['Present', a.present, 'bg-emerald-500'],
      ['Late', a.late, 'bg-amber-400'],
      ['Excused', a.excused, 'bg-sky-400'],
      ['Absent', a.absent, 'bg-rose-500'],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([label, n, tone]) => ({ label, count: n, tone, width: (n / a.totalSessions) * 100 }));
}

/** The month around `today` as Monday-first weeks; blank cells before the 1st and after the last day. */
export function monthGrid(today: Date) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const flat: ({ n: number; today: boolean } | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => ({ n: i + 1, today: i + 1 === today.getDate() })),
  ];
  while (flat.length % 7) flat.push(null);
  const cells = Array.from({ length: flat.length / 7 }, (_, w) => flat.slice(w * 7, w * 7 + 7));
  return { label: today.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), cells };
}

// ---------------------------------------------------------------- EDU-PAR-005: collapsed panel summaries

export type PanelId = 'progress' | 'info' | 'notes' | 'attend' | 'fees' | 'messages';

type ReportLike = { examinationAverage?: number | null; subjects?: unknown[]; attendance?: { totalSessions: number; attendanceRate: number | null } | null };

/**
 * The one-line summary of a collapsed panel. Only what is already known without asking for more: a figure that needs the
 * panel's own request says what opening will show, and is replaced by the real value once that request has been answered.
 * Nothing here is a placeholder number.
 */
export function progressSummary(child: LinkedChild | null, report?: ReportLike): string {
  if (!child) return 'Needs a linked child';
  if (!can(child, 'VIEW_PROGRESS')) return 'Not shared with you';
  if (!report) return 'Open to see subject progress';
  const n = report.subjects?.length ?? 0;
  const parts = [report.examinationAverage != null ? `Exam average ${pct(report.examinationAverage)}` : '', n ? `${n} subject${n === 1 ? '' : 's'}` : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No subject progress yet';
}

export function attendanceSummary(child: LinkedChild | null, report?: ReportLike): string {
  if (!child) return 'Needs a linked child';
  if (!can(child, 'VIEW_ATTENDANCE')) return 'Not shared with you';
  if (!can(child, 'VIEW_PROGRESS')) return 'Needs progress sharing too';
  if (!report) return 'Open to see attendance';
  const a = report.attendance;
  if (!a) return 'Not shared with you';
  return a.totalSessions && a.attendanceRate != null ? `${pct(a.attendanceRate)} of marked classes attended` : 'No classes marked yet';
}

export function learningSummary(child: LinkedChild | null, overview: Overview | undefined): string {
  if (!child) return 'Needs a linked child';
  if (!overview || isRestricted(overview) || !overview.activeCourses) return 'Not shared with you';
  const n = overview.activeCourses.length;
  return `${n} active course${n === 1 ? '' : 's'}`;
}

export function notificationsSummary(unread: number | null | undefined, failed = false): string {
  if (failed) return 'Could not load the count';
  if (unread === null || unread === undefined) return 'Checking…';
  return unread ? `${unread} unread` : 'No unread notifications';
}
