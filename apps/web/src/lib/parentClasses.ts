// A parent's read-only view of their children's classes (EDU-WEB-036). The API never sends a meeting link.

export interface ParentClass {
  id: string; studentId: string; studentName: string; title: string;
  courseId: string | null; courseTitle: string | null; tutorName: string;
  startAt: string; endAt: string; timezone: string; status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  inProgress: boolean; awaitingReview: boolean;
}
export interface ParentClassDetail extends ParentClass {
  attendance: null;
  history: { type: string; at: string; previousStartAt: string | null; newStartAt: string | null }[];
}
export interface ClassCounts { today: number; upcoming: number; completed: number; cancelled: number; total: number }
export interface ParentClassChild {
  studentId: string; studentName: string; shared: boolean;
  /** Null when this parent may not see the child's classes: never a zero. */
  counts: ClassCounts | null; next: ParentClass | null;
}
export interface ParentClassSummary {
  children: ParentClassChild[];
  courses: { id: string; title: string }[];
  recentCompleted: ParentClass[];
  recentCancelled: ParentClass[];
}
export interface ParentClassPage { items: ParentClass[]; total: number; page: number; limit: number }

export type ClassTab = 'today' | 'upcoming' | 'completed' | 'cancelled' | 'all';
export const CLASS_TAB_LABELS: [ClassTab, string][] = [
  ['today', 'Today'], ['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['all', 'All history'],
];

export const PAGE_SIZE = 10;
const BASE = '/parents/me/children/classes';

export const summaryPath = (timezone: string) => `${BASE}/summary?timezone=${encodeURIComponent(timezone)}`;

/** No child IDs means every child the parent may see; the server decides who that is. */
export function listPath({ tab, childIds, timezone, page }: { tab: ClassTab; childIds: string[]; timezone: string; page: number }): string {
  const query = new URLSearchParams({ timezone, page: String(page), limit: String(PAGE_SIZE) });
  if (tab !== 'all') query.set('tab', tab);
  if (childIds.length) query.set('studentId', childIds.join(','));
  return `${BASE}?${query}`;
}

export const detailPath = (c: Pick<ParentClass, 'studentId' | 'id'>) => `/parents/me/children/${c.studentId}/classes/${c.id}`;

/** Counts for the chosen children (none chosen means all), taken from shared children only. */
export function totalsFor(children: ParentClassChild[], chosen: string[]): ClassCounts {
  return children
    .filter((c) => !chosen.length || chosen.includes(c.studentId))
    .reduce<ClassCounts>(
      (sum, { counts }) => (counts ? {
        today: sum.today + counts.today, upcoming: sum.upcoming + counts.upcoming, completed: sum.completed + counts.completed,
        cancelled: sum.cancelled + counts.cancelled, total: sum.total + counts.total,
      } : sum),
      { today: 0, upcoming: 0, completed: 0, cancelled: 0, total: 0 },
    );
}

export const toggleChild = (chosen: string[], id: string) => (chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);

/** The platform cannot read classes at all, as opposed to a request that failed. */
export const isUnavailable = (error: unknown) => (error as { status?: number } | null)?.status === 503;
