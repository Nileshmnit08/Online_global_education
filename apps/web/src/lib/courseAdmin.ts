// Response shapes of /admin/courses and the rules the Course Management pages apply to them.

export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | (string & {});
export type Named = { id: string; name: string };

export interface AdminCourseRow {
  id: string;
  courseCode: string | null;
  title: string;
  status: CourseStatus;
  underReview?: boolean;
  subjectName: string | null;
  category: string | null;
  levelName: string | null;
  difficultyLevel: string;
  estimatedDurationHours: number;
  tutors: Named[];
  enrolled: number;
  moduleCount: number;
  lessonCount: number;
  createdAt: string;
}
export interface AdminCourseList { items: AdminCourseRow[]; total: number; page: number; limit: number }

export interface ContentBlock {
  blockType: string;
  title: string | null;
  contentPayload: Record<string, unknown>;
  sequenceNumber: number;
  isRequired: boolean;
}
export interface AdminLesson {
  id: string;
  title: string;
  description: string | null;
  lessonType: string;
  durationMinutes: number;
  isPreview: boolean;
  isMandatory?: boolean;
  learningObjectives: string[];
  contentBlocks: ContentBlock[];
  resources?: { resourceId: string; title: string; url: string | null; scanStatus: string }[];
}
export interface AdminModule { id: string; title: string; description: string | null; lessons: AdminLesson[] }

export interface AdminCourse {
  id: string;
  courseCode: string | null;
  title: string;
  description: string | null;
  status: CourseStatus;
  subjectId: string | null;
  subjectName: string | null;
  category: string | null;
  educationLevelId: string | null;
  levelName: string | null;
  difficultyLevel: string;
  estimatedDurationHours: number;
  languageCode: string;
  tutors: Named[];
  enrolled: number;
  prerequisiteCourseIds: string[];
  version: { id: string; number: number; status: string } | null;
  modules: AdminModule[];
  issues: string[];
}

export interface CourseOptions {
  subjects: (Named & { category: string | null })[];
  levels: (Named & { pathwayId: string | null; pathwayName: string | null })[];
  pathways: Named[];
  tutors: Named[];
}

export interface CourseSummary {
  courses: { total: number; published: number; draft: number; archived: number; underReview?: number };
  enrolments?: number;
  pendingReview: number;
  students: number;
  tutors: number;
  recent: { id: string; title: string; status: CourseStatus; updatedAt: string }[];
}

/** A tutor who may be assigned, as /admin/courses/tutors describes them. */
export interface AssignableTutor {
  id: string;
  name: string;
  headline: string | null;
  experienceYears: number;
  expertise: string[];
  services: string[];
  courses: { id: string; title: string; status: CourseStatus }[];
  availability: { weekday: number; startTime: string; endTime: string; timezone: string }[];
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Weekly windows as short text, for example "Mon 09:00–11:00". */
export const availabilityText = (windows: AssignableTutor['availability']) =>
  windows.map((w) => `${DAYS[w.weekday % 7]} ${w.startTime.slice(0, 5)}–${w.endTime.slice(0, 5)}`).join(', ');

/** A link a learner can safely be sent to. */
export const isWebLink = (value: string) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export const PAGE_SIZE = 10;

export interface ListFilters {
  search: string; status: string; category: string; page: number;
  subjectId?: string; educationLevelId?: string; tutorId?: string;
}

export function listPath({ search, status, category, page, subjectId, educationLevelId, tutorId }: ListFilters): string {
  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  if (subjectId) params.set('subjectId', subjectId);
  if (educationLevelId) params.set('educationLevelId', educationLevelId);
  if (tutorId) params.set('tutorId', tutorId);
  return `/admin/courses?${params}`;
}

export interface CourseForm {
  title: string;
  description: string;
  subjectId: string;
  educationLevelId: string;
  difficultyLevel: string;
  estimatedDurationHours: string;
  languageCode: string;
  tutorId: string;
  prerequisiteCourseIds: string[];
}

export const EMPTY_FORM: CourseForm = {
  title: '', description: '', subjectId: '', educationLevelId: '', difficultyLevel: 'BEGINNER',
  estimatedDurationHours: '0', languageCode: 'en', tutorId: '', prerequisiteCourseIds: [],
};

export const formOf = (c: AdminCourse): CourseForm => ({
  title: c.title,
  description: c.description ?? '',
  subjectId: c.subjectId ?? '',
  educationLevelId: c.educationLevelId ?? '',
  difficultyLevel: c.difficultyLevel,
  estimatedDurationHours: String(c.estimatedDurationHours),
  languageCode: c.languageCode,
  tutorId: c.tutors[0]?.id ?? '',
  prerequisiteCourseIds: c.prerequisiteCourseIds,
});

export type FormErrors = Partial<Record<keyof CourseForm, string>>;

/** The same limits the server applies, so mistakes are shown beside the field. */
export function formErrors(form: CourseForm): FormErrors {
  const errors: FormErrors = {};
  const title = form.title.trim();
  if (title.length < 3 || title.length > 200) errors.title = 'Enter a title of 3 to 200 characters.';
  if (!form.subjectId) errors.subjectId = 'Choose a subject.';
  if (!form.educationLevelId) errors.educationLevelId = 'Choose an education level.';
  if (form.description.length > 4000) errors.description = 'Keep the description under 4000 characters.';
  const hours = Number(form.estimatedDurationHours);
  if (form.estimatedDurationHours.trim() === '' || !Number.isFinite(hours) || hours < 0 || hours > 9999 || !/^\d+(\.\d{1,2})?$/.test(form.estimatedDurationHours.trim())) {
    errors.estimatedDurationHours = 'Enter hours between 0 and 9999.';
  }
  if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(form.languageCode)) errors.languageCode = 'Use a code such as en or en-IN.';
  return errors;
}

/**
 * The request body. The tutor is sent only when it was changed: saving other fields must not
 * remove tutors who are linked to the course but not shown in the single picker.
 */
export function payloadOf(form: CourseForm, previous?: CourseForm) {
  const { tutorId, estimatedDurationHours, ...rest } = form;
  return {
    ...rest,
    title: form.title.trim(),
    description: form.description.trim(),
    estimatedDurationHours: Number(estimatedDurationHours),
    ...(tutorId !== (previous?.tutorId ?? '') ? { tutorId: tutorId || null } : {}),
  };
}

export const linesOf = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30);

/** The written text of a lesson: its first text block. */
export const lessonText = (lesson?: AdminLesson) => {
  const block = lesson?.contentBlocks.find((b) => b.blockType === 'TEXT');
  return typeof block?.contentPayload.text === 'string' ? block.contentPayload.text : '';
};

/** Replaces the first text block and keeps every other block, so editing never drops other content. */
export function blocksWithText(blocks: ContentBlock[], text: string): ContentBlock[] {
  const index = blocks.findIndex((b) => b.blockType === 'TEXT');
  const next = [...blocks];
  const value = text.trim();
  if (index >= 0) {
    if (value) next[index] = { ...next[index], contentPayload: { ...next[index].contentPayload, text: value } };
    else next.splice(index, 1);
  } else if (value) {
    next.unshift({ blockType: 'TEXT', title: null, contentPayload: { text: value }, sequenceNumber: 0, isRequired: true });
  }
  return next.map((b, i) => ({ ...b, sequenceNumber: i + 1 }));
}

/** A block as the lesson routes accept it: no null title. */
export const blockInput = ({ title, ...block }: ContentBlock) => ({ ...block, ...(title ? { title } : {}) });
