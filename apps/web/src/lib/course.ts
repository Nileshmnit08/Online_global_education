// Response shapes of the course and lesson endpoints, and the rules the course pages apply to them.
import type { LearningCourse, Tone } from './student';

export interface CourseMeta {
  courseName: string;
  subjectName: string | null;
  educationLevelName: string | null;
  estimatedHours: number;
}
export interface LessonProgress { lessonStatus: string }
export interface OutlineLesson {
  id: string;
  title: string;
  lessonType: string;
  durationMinutes: number;
  isMandatory: boolean;
  progress?: LessonProgress | null;
}
export interface OutlineModule { id: string; title: string; lessons: OutlineLesson[] }
export interface Outline { course: { courseName: string }; modules: OutlineModule[] }

export interface Resource {
  resourceType: string;
  title: string;
  mimeType: string | null;
  fileSizeBytes: number | null;
  externalUrl: string | null;
  accessLevel: string;
  status: string;
}
export interface ResourceLink {
  id: string;
  resourceId: string;
  isDownloadable: boolean;
  resource?: Resource | null;
}
export interface ContentTree { modules: { id: string; lessons: { id: string; resources?: ResourceLink[] }[] }[] }

export interface LessonPayload {
  lesson: { id: string; title: string; description?: string | null; lessonType: string; durationMinutes: number; learningObjectives?: unknown };
  courseId: string;
  contentBlocks: { id: string; title: string | null; contentPayload: Record<string, unknown> }[];
  resources: (ResourceLink & { signedUrl: string | null; videoPlayback?: { playbackUrl: string; resumePositionSeconds?: number } | null })[];
  progress: LessonProgress | null;
}

// ---------------------------------------------------------------------------
// Course list
// ---------------------------------------------------------------------------

export type CourseState = 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED';

export const STATE_LABEL: Record<CourseState, { label: string; tone: Tone }> = {
  COMPLETED: { label: 'Completed', tone: 'good' },
  IN_PROGRESS: { label: 'In Progress', tone: 'info' },
  NOT_STARTED: { label: 'Not Started', tone: 'neutral' },
};

/** A course with every required lesson done is completed, whatever stale status it carries. */
export function courseState(c: LearningCourse): CourseState {
  if (c.courseStatus === 'COMPLETED' || (c.totalRequiredLessons > 0 && c.completedLessons >= c.totalRequiredLessons)) return 'COMPLETED';
  return c.courseStatus === 'IN_PROGRESS' || c.completedLessons > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
}

export type CourseFilter = 'ALL' | CourseState;
export type CourseSort = 'recent' | 'name' | 'progress';

export function selectCourses(
  courses: LearningCourse[],
  { search, filter, sort, subjectOf }: { search: string; filter: CourseFilter; sort: CourseSort; subjectOf: (courseId: string) => string | null | undefined },
) {
  const term = search.trim().toLowerCase();
  const byName = (a: LearningCourse, b: LearningCourse) => a.courseName.localeCompare(b.courseName);
  // Courses never opened have no timestamp and go after the ones that do.
  const compare: Record<CourseSort, (a: LearningCourse, b: LearningCourse) => number> = {
    recent: (a, b) => (b.lastAccessedAt ?? '').localeCompare(a.lastAccessedAt ?? '') || byName(a, b),
    name: byName,
    progress: (a, b) => b.progressPercentage - a.progressPercentage || byName(a, b),
  };
  return courses
    .filter((c) => (filter === 'ALL' || courseState(c) === filter)
      && (!term || `${c.courseName} ${subjectOf(c.courseId) ?? ''}`.toLowerCase().includes(term)))
    .sort(compare[sort]);
}

// ---------------------------------------------------------------------------
// Curriculum and navigation
// ---------------------------------------------------------------------------

/** The API returns modules and lessons already in curriculum order. */
export function lessonPosition(modules: OutlineModule[], lessonId: string) {
  const flat = modules.flatMap((module) => module.lessons.map((lesson) => ({ module, lesson })));
  const index = flat.findIndex((entry) => entry.lesson.id === lessonId);
  if (index < 0) return { module: null, previous: null, next: null };
  return { module: flat[index].module, previous: flat[index - 1]?.lesson ?? null, next: flat[index + 1]?.lesson ?? null };
}

export function lessonStatus(lesson: OutlineLesson): { label: string; tone: Tone } {
  if (lesson.progress?.lessonStatus === 'COMPLETED') return STATE_LABEL.COMPLETED;
  return lesson.progress?.lessonStatus === 'IN_PROGRESS' ? STATE_LABEL.IN_PROGRESS : STATE_LABEL.NOT_STARTED;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

const STAFF_ONLY = new Set(['TUTOR_ONLY', 'ADMIN_ONLY']);

/**
 * Keeps staff material off the student's screen. This is NOT access control: the API still sends
 * these records to enrolled students, and only the backend can stop that.
 */
export const studentResources = <T extends ResourceLink>(links: T[] = []) =>
  links.filter((l) => l.resource && !STAFF_ONLY.has(l.resource.accessLevel) && l.resource.status !== 'DELETED' && l.resource.status !== 'ARCHIVED');

export function fileKind({ resourceType, mimeType, externalUrl }: Resource): string {
  const mime = mimeType ?? '';
  if (resourceType === 'VIDEO' || mime.startsWith('video/')) return 'Video';
  if (mime === 'application/pdf') return 'PDF';
  if (/msword|wordprocessingml/.test(mime)) return 'Word document';
  if (/powerpoint|presentationml/.test(mime)) return 'Presentation';
  if (mime.startsWith('image/')) return 'Image';
  if (mime.startsWith('audio/')) return 'Audio';
  if (resourceType === 'REFERENCE_LINK' || externalUrl) return 'Link';
  return 'File';
}

export function formatBytes(bytes: number | null | undefined): string | null {
  if (!bytes) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Only web addresses are ever opened or embedded. */
/** Where to restart a video. A position at the very end starts again from the beginning. */
export const resumeAt = (saved: number | undefined, duration: number) =>
  saved && saved > 0 && (!Number.isFinite(duration) || saved < duration - 5) ? saved : 0;

export const safeUrl = (url: unknown): string | null => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null);

export const isPlayableVideo = (url: string, signed: boolean) => signed || /\.(mp4|webm|ogg)(\?|$)/i.test(url);

/**
 * Seconds of real playback between two timeupdate events. Seeking, rewinding and long gaps
 * count as nothing, so skipping ahead cannot complete a video lesson.
 */
export const watchedDelta = (previous: number | null, current: number) => {
  const delta = previous === null ? 0 : current - previous;
  return delta > 0 && delta <= 2 ? delta : 0;
};

/** Context-aware route builder shared between Student and Tutor Learn Mode. */
export function learningPaths(pathname: string | null | undefined) {
  const tutorLearn = Boolean(pathname?.startsWith('/tutor/learn'));
  return {
    tutorLearn,
    coursesBase: tutorLearn ? '/tutor/learn/courses' : '/student/courses',
    exploreBase: tutorLearn ? '/tutor/learn/explore' : '/student/explore',
    assignmentsBase: tutorLearn ? '/tutor/learn/assignments' : '/student/assignments',
    progressHref: tutorLearn ? '/tutor/learn/progress' : '/student/analytics',
    certificatesHref: tutorLearn ? '/tutor/learn/certificates' : '/student/certificates',
    /** The progress view opened on one course: the analytics filters read `courseId` from the address. */
    courseProgressHref: (courseId: string) =>
      `${tutorLearn ? '/tutor/learn/progress' : '/student/analytics'}?courseId=${encodeURIComponent(courseId)}`,
    courseHref: (courseId: string) =>
      tutorLearn ? `/tutor/learn/courses/${courseId}` : `/student/courses/${courseId}`,
    curriculumHref: (courseId: string) =>
      tutorLearn ? `/tutor/learn/courses/${courseId}` : `/student/courses/${courseId}/curriculum`,
    lessonHref: (courseId: string, lessonId: string) =>
      tutorLearn ? `/tutor/learn/courses/${courseId}/lessons/${lessonId}` : `/student/learning/${lessonId}`,
  };
}
