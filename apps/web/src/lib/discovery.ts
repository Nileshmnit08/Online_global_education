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
  /** Sent with one course only. The title is null when the required course is not published. */
  prerequisites?: { id: string; title: string | null }[];
}
export interface Catalogue { items: CatalogueCourse[]; total: number; page: number; limit: number; languages?: string[] }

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
  seoSlug?: string;
  subjectIds?: string[];
  teachingFormats?: string[];
  serviceTypes?: string[];
}

export interface ContentLesson {
  id: string;
  title: string;
  lessonType: string;
  durationMinutes: number;
  learningObjectives?: string[];
  description?: string | null;
  isPreview?: boolean;
  contentBlocks?: { contentPayload: Record<string, unknown> }[];
}
export interface ContentModule { id: string; title: string; description?: string | null; lessons: ContentLesson[] }
export interface CourseContent { modules: ContentModule[] }

export const PAGE_SIZE = 12;
export const SEARCH_MAX = 120;
export const DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;

export const SORTS = [['newest', 'Newest'], ['title', 'Title A–Z'], ['shortest', 'Shortest first']] as const;

/** The optional ones are left out when not set. */
export interface Filters {
  search: string; subjectId: string; difficulty: string; page: number;
  levelId?: string; language?: string; tutorId?: string; sort?: string;
}

const LANGUAGE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;

/** "es" → "Spanish". An unknown code is shown as it is. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const words = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

/** Reads filters from the address bar. Anything the API would reject is dropped, not sent. */
export function parseFilters(params: { get(name: string): string | null }): Filters {
  const subjectId = params.get('subject') ?? '';
  const difficulty = params.get('level') ?? '';
  const page = Number(params.get('page'));
  const levelId = params.get('grade') ?? '';
  const language = params.get('lang') ?? '';
  const tutorId = params.get('tutor') ?? '';
  const sort = params.get('sort') ?? '';
  return {
    search: (params.get('q') ?? '').trim().slice(0, SEARCH_MAX),
    subjectId: UUID.test(subjectId) ? subjectId : '',
    difficulty: (DIFFICULTIES as readonly string[]).includes(difficulty) ? difficulty : '',
    page: Number.isInteger(page) && page > 1 ? page : 1,
    ...(UUID.test(levelId) ? { levelId } : {}),
    ...(LANGUAGE.test(language) ? { language } : {}),
    ...(UUID.test(tutorId) ? { tutorId } : {}),
    ...(SORTS.some(([value]) => value === sort && value !== 'newest') ? { sort } : {}),
  };
}

/** The address-bar form of the filters, with defaults left out. */
export function filterQuery({ search, subjectId, difficulty, page, levelId, language, tutorId, sort }: Filters): string {
  const params = new URLSearchParams();
  if (search) params.set('q', search);
  if (subjectId) params.set('subject', subjectId);
  if (difficulty) params.set('level', difficulty);
  if (levelId) params.set('grade', levelId);
  if (language) params.set('lang', language);
  if (tutorId) params.set('tutor', tutorId);
  if (sort && sort !== 'newest') params.set('sort', sort);
  if (page > 1) params.set('page', String(page));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/**
 * The catalogue request. PUBLISHED is always sent: the API lists drafts to administrators who omit it,
 * and this is the learner view. The API accepts no other parameter used here as a way to widen results.
 */
export function cataloguePath({ search, subjectId, difficulty, page, levelId, language, tutorId, sort }: Filters): string {
  const params = new URLSearchParams({ status: 'PUBLISHED', page: String(page), limit: String(PAGE_SIZE) });
  if (search) params.set('search', search);
  if (subjectId) params.set('subjectId', subjectId);
  if (difficulty) params.set('difficultyLevel', difficulty);
  if (levelId) params.set('educationLevelId', levelId);
  if (language) params.set('languageCode', language);
  if (tutorId) params.set('tutorId', tutorId);
  if (sort && sort !== 'newest') params.set('sort', sort);
  return `/courses/catalogue?${params}`;
}

export const hasFilters = (f: Filters) => !!(f.search || f.subjectId || f.difficulty || f.levelId || f.language || f.tutorId);

/** What "clear" resets. The sort order is not a filter and stays. */
export const NO_FILTERS = { search: '', subjectId: '', difficulty: '', levelId: undefined, language: undefined, tutorId: undefined };

/** The readable text of a preview lesson. */
export const previewText = (lesson: ContentLesson) =>
  (lesson.contentBlocks ?? []).map((b) => String(b.contentPayload?.text ?? '')).filter((t) => t.trim()).join('\n\n');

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
