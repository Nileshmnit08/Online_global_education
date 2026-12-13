// Response shapes of the course discovery endpoints, and the rules the Explore Courses pages apply to them.
import type { CourseEnrolment } from './student';

export interface CatalogueCourse {
  id: string;
  courseCode: string;
  courseName: string;
  /** The course's only description; the API calls it "short" but sends the full text. */
  shortDescription: string | null;
  difficultyLevel: string;
  languageCode: string;
  estimatedHours: number;
  status: string;
  subjectId: string;
  subjectName: string | null;
  educationLevelName: string | null;
  publishedVersionId: string | null;
  moduleCount: number;
  lessonCount: number;
}
export interface Catalogue { items: CatalogueCourse[]; total: number; page: number; limit: number }

export interface Subject { id: string; name: string; subjectCategory: string | null; isActive: boolean }

/** Public fields of a published, verified tutor. */
export interface CourseTutor {
  tutorId: string;
  displayName: string;
  headline: string | null;
  biography: string | null;
  experienceYears: number;
  verified: boolean;
  languages: string[];
  courseIds: string[];
}

export interface ContentLesson {
  id: string;
  title: string;
  lessonType: string;
  durationMinutes: number;
  learningObjectives?: string[];
}
export interface ContentModule { id: string; title: string; description?: string | null; lessons: ContentLesson[] }
export interface CourseContent { modules: ContentModule[] }

export const PAGE_SIZE = 12;
export const SEARCH_MAX = 120;
export const DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;

export interface Filters { search: string; subjectId: string; difficulty: string; page: number }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const words = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

/** Reads filters from the address bar. Anything the API would reject is dropped, not sent. */
export function parseFilters(params: { get(name: string): string | null }): Filters {
  const subjectId = params.get('subject') ?? '';
  const difficulty = params.get('level') ?? '';
  const page = Number(params.get('page'));
  return {
    search: (params.get('q') ?? '').trim().slice(0, SEARCH_MAX),
    subjectId: UUID.test(subjectId) ? subjectId : '',
    difficulty: (DIFFICULTIES as readonly string[]).includes(difficulty) ? difficulty : '',
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** The address-bar form of the filters, with defaults left out. */
export function filterQuery({ search, subjectId, difficulty, page }: Filters): string {
  const params = new URLSearchParams();
  if (search) params.set('q', search);
  if (subjectId) params.set('subject', subjectId);
  if (difficulty) params.set('level', difficulty);
  if (page > 1) params.set('page', String(page));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/**
 * The catalogue request. PUBLISHED is always sent: the API lists drafts to administrators who omit it,
 * and this is the learner view. The API accepts no other parameter used here as a way to widen results.
 */
export function cataloguePath({ search, subjectId, difficulty, page }: Filters): string {
  const params = new URLSearchParams({ status: 'PUBLISHED', page: String(page), limit: String(PAGE_SIZE) });
  if (search) params.set('search', search);
  if (subjectId) params.set('subjectId', subjectId);
  if (difficulty) params.set('difficultyLevel', difficulty);
  return `/courses/catalogue?${params}`;
}

export const hasFilters = (f: Filters) => !!(f.search || f.subjectId || f.difficulty);

/** Active subjects under their category, for the subject picker. */
export function subjectGroups(subjects: Subject[]): [string, Subject[]][] {
  const groups = new Map<string, Subject[]>();
  for (const s of subjects.filter((x) => x.isActive)) {
    const key = s.subjectCategory?.trim() || 'Other';
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups].sort(([a], [b]) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)));
}

export const tutorsOf = (tutors: CourseTutor[], courseId: string) => tutors.filter((t) => t.courseIds.includes(courseId));

/** Every learning objective written on the course's lessons, once each, in curriculum order. */
export function outcomesOf(modules: ContentModule[]): string[] {
  const all = modules.flatMap((m) => m.lessons).flatMap((l) => (Array.isArray(l.learningObjectives) ? l.learningObjectives : []));
  return [...new Set(all.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean))];
}

export type Enrolment = 'ENROLLED' | 'PENDING' | 'OPEN' | 'CLOSED';

/**
 * A course is open only when it is published and has a published version: the API would also accept
 * one without a version, but it would then never appear among the student's courses.
 */
export function enrolmentFor(course: CatalogueCourse, mine: CourseEnrolment[]): Enrolment {
  const statuses = mine.filter((e) => e.courseId === course.id).map((e) => e.status);
  if (statuses.some((s) => s === 'ACTIVE' || s === 'COMPLETED' || s === 'IN_PROGRESS' || s === 'ENROLLED')) return 'ENROLLED';
  if (statuses.includes('PENDING')) return 'PENDING';
  return course.status === 'PUBLISHED' && course.publishedVersionId ? 'OPEN' : 'CLOSED';
}

/** The API names a missing prerequisite by id; show a sentence and link to it instead. */
export function enrolProblem(message: string): { message: string; prerequisiteId: string | null } {
  const match = message.match(/^Missing required prerequisite course: ([0-9a-f-]{36})$/i);
  return match
    ? { message: 'You need to take a prerequisite course before this one.', prerequisiteId: match[1] }
    : { message, prerequisiteId: null };
}
