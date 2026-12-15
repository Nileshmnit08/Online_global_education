// Pure helpers for tutor course content. The platform's curriculum is Course -> Version -> Module ->
// Lesson (-> resources). There are no chapters in this hierarchy; chapters exist only in the admin
// academic structure, which tutors cannot use.

export interface CourseVersion { id: string; courseId: string; versionNumber: number; changeSummary: string | null; status: string; publishedAt: string | null; createdAt: string }
export interface Resource {
  id: string; resourceType: string; title: string; description: string | null; storageKey: string | null; externalUrl: string | null;
  mimeType: string | null; fileSizeBytes: number | null; scanStatus: string; accessLevel: string; status: string; createdAt: string; updatedAt?: string;
}
export interface ResourceLink { id: string; lessonId: string; resourceId: string; displayOrder: number; isDownloadable: boolean; resource?: Resource | null }
export interface Lesson {
  id: string; moduleId: string; title: string; description: string | null; lessonType: string; sequenceNumber: number; durationMinutes: number;
  isPreview: boolean; isMandatory: boolean; learningObjectives: string[]; status: string; resources?: ResourceLink[]; contentBlocks?: unknown[];
}
export interface CourseModule { id: string; courseVersionId: string; title: string; description: string | null; sequenceNumber: number; estimatedDurationMinutes: number; status: string; lessons: Lesson[] }
export interface ContentTree { version: CourseVersion; modules: CourseModule[] }

export const LESSON_TYPES: [string, string][] = [['TEXT', 'Text'], ['VIDEO', 'Video'], ['DOCUMENT', 'Document'], ['AUDIO', 'Audio'], ['INTERACTIVE', 'Interactive'], ['PRACTICE', 'Practice'], ['MIXED', 'Mixed']];
export const ACCESS_LEVELS: [string, string][] = [['ENROLLED', 'Enrolled students'], ['PUBLIC_PREVIEW', 'Public preview'], ['TUTOR_ONLY', 'Tutors only'], ['INSTITUTION_ONLY', 'Institution only'], ['ADMIN_ONLY', 'Administrators only']];
export const RESOURCE_LABEL: Record<string, string> = { VIDEO: 'Video', AUDIO: 'Audio', PDF: 'PDF', SLIDES: 'Slides', WORKSHEET: 'Worksheet', IMAGE: 'Image', REFERENCE_LINK: 'Link', CODE_ARCHIVE: 'Code archive', DATASET: 'Dataset' };
export const accessLabel = (a: string) => ACCESS_LEVELS.find(([c]) => c === a)?.[1] ?? a;

// ------------------------------------------------------------------ versions

export type EditState = 'DRAFT' | 'IN_REVIEW' | 'READ_ONLY' | 'EMPTY';
/** What a tutor can do with the course: edit the one draft, wait for review, or read the published version. */
export function editState(versions: CourseVersion[]): { state: EditState; draft: CourseVersion | null; published: CourseVersion | null; inReview: CourseVersion | null } {
  const byNumber = [...versions].sort((a, b) => b.versionNumber - a.versionNumber);
  const draft = byNumber.find((v) => v.status === 'DRAFT') ?? null;
  const inReview = byNumber.find((v) => v.status === 'IN_REVIEW') ?? null;
  const published = byNumber.find((v) => v.status === 'PUBLISHED') ?? null;
  const state: EditState = draft ? 'DRAFT' : inReview ? 'IN_REVIEW' : published ? 'READ_ONLY' : 'EMPTY';
  return { state, draft, published, inReview };
}

// ------------------------------------------------------------------ validation (mirrors the API's limits)

export interface ModuleValues { title: string; description: string; minutes: string }
export interface LessonValues { title: string; description: string; lessonType: string; minutes: string; objectives: string; isPreview: boolean; isMandatory: boolean }
export const emptyModule = (): ModuleValues => ({ title: '', description: '', minutes: '' });
export const emptyLesson = (): LessonValues => ({ title: '', description: '', lessonType: 'TEXT', minutes: '', objectives: '', isPreview: false, isMandatory: true });

const wholeNumber = (v: string, max: number): string | undefined => {
  if (!v.trim()) return undefined;
  const n = Number(v);
  return !Number.isInteger(n) || n < 0 || n > max ? `Enter a whole number from 0 to ${max}.` : undefined;
};
export function validateModule(v: ModuleValues): Partial<Record<keyof ModuleValues, string>> {
  const e: Partial<Record<keyof ModuleValues, string>> = {};
  if (!v.title.trim()) e.title = 'Enter a module title.';
  else if (v.title.trim().length > 255) e.title = 'Keep the title to 255 characters.';
  if (v.description.length > 4000) e.description = 'Keep the description to 4000 characters.';
  const m = wholeNumber(v.minutes, 10000); if (m) e.minutes = m;
  return e;
}
export const objectiveList = (text: string) => text.split('\n').map((s) => s.trim()).filter(Boolean);
export function validateLesson(v: LessonValues): Partial<Record<keyof LessonValues, string>> {
  const e: Partial<Record<keyof LessonValues, string>> = {};
  if (!v.title.trim()) e.title = 'Enter a lesson title.';
  else if (v.title.trim().length > 255) e.title = 'Keep the title to 255 characters.';
  if (v.description.length > 4000) e.description = 'Keep the description to 4000 characters.';
  if (!LESSON_TYPES.some(([c]) => c === v.lessonType)) e.lessonType = 'Choose a lesson type.';
  const m = wholeNumber(v.minutes, 1440); if (m) e.minutes = m;
  if (objectiveList(v.objectives).length > 30) e.objectives = 'Use at most 30 learning objectives.';
  return e;
}
export const moduleValues = (m: CourseModule): ModuleValues => ({ title: m.title, description: m.description ?? '', minutes: m.estimatedDurationMinutes ? String(m.estimatedDurationMinutes) : '' });
export const lessonValues = (l: Lesson): LessonValues => ({ title: l.title, description: l.description ?? '', lessonType: l.lessonType, minutes: l.durationMinutes ? String(l.durationMinutes) : '', objectives: l.learningObjectives.join('\n'), isPreview: l.isPreview, isMandatory: l.isMandatory });

export function modulePayload(v: ModuleValues) {
  return { title: v.title.trim(), ...(v.description.trim() && { description: v.description.trim() }), ...(v.minutes.trim() && { estimatedDurationMinutes: Number(v.minutes) }) };
}
export function lessonPayload(v: LessonValues) {
  const objectives = objectiveList(v.objectives);
  return {
    title: v.title.trim(), lessonType: v.lessonType, isPreview: v.isPreview, isMandatory: v.isMandatory,
    ...(v.description.trim() && { description: v.description.trim() }), ...(v.minutes.trim() && { durationMinutes: Number(v.minutes) }),
    ...(objectives.length && { learningObjectives: objectives }),
  };
}
/** Only what changed, so an edit never overwrites a field the tutor did not touch. */
export function changedFields<T extends Record<string, unknown>>(next: T, before: T): Partial<T> {
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k]))) as Partial<T>;
}

// ------------------------------------------------------------------ ordering

export const bySequence = <T extends { sequenceNumber: number }>(items: T[]) => [...items].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
/** The 1-based position to send to the API when moving an item up (-1) or down (+1); null at the ends. */
export function moveTarget(index: number, count: number, delta: -1 | 1): number | null {
  const to = index + delta;
  return to < 0 || to >= count ? null : to + 1;
}

// ------------------------------------------------------------------ counts and materials

export function treeCounts(tree: ContentTree | null) {
  const modules = tree?.modules ?? [];
  const lessons = modules.flatMap((m) => m.lessons);
  const links = lessons.flatMap((l) => l.resources ?? []);
  return { modules: modules.length, lessons: lessons.length, materials: new Set(links.map((l) => l.resourceId)).size };
}
export const isRestricted = (r: Resource) => r.accessLevel === 'TUTOR_ONLY' || r.accessLevel === 'ADMIN_ONLY';
/** What an enrolled student would be shown: scanned-clean, student-visible resources only. */
export const studentVisible = (r: Resource | null | undefined): r is Resource => !!r && r.scanStatus === 'CLEAN' && !isRestricted(r) && r.accessLevel !== 'INSTITUTION_ONLY';
export function fileSize(bytes: number | null | undefined) {
  if (!bytes) return 'Not recorded';
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
export const lessonsUsing = (tree: ContentTree | null, resourceId: string) =>
  (tree?.modules ?? []).flatMap((m) => m.lessons.filter((l) => (l.resources ?? []).some((r) => r.resourceId === resourceId)).map((l) => ({ module: m.title, lesson: l })));
export const availability = (r: Resource) => (r.scanStatus === 'INFECTED' || r.scanStatus === 'FAILED' ? 'Blocked (failed scan)' : r.scanStatus === 'PENDING' ? 'Awaiting scan' : r.status === 'ARCHIVED' ? 'Archived' : 'Available');

// ------------------------------------------------------------------ lesson content blocks

export interface LessonBlock { blockType: string; title: string | null; contentPayload: Record<string, unknown>; sequenceNumber: number; isRequired: boolean }
const renumber = (blocks: LessonBlock[]) => blocks.map((b, i) => ({ ...b, sequenceNumber: i + 1 }));

/** The written text of a lesson: its first TEXT block. */
export const blocksText = (blocks: LessonBlock[]) => {
  const b = blocks.find((x) => x.blockType === 'TEXT');
  return typeof b?.contentPayload.text === 'string' ? b.contentPayload.text : '';
};
/** The first external link block's address. */
export const blocksLink = (blocks: LessonBlock[]) => {
  const b = blocks.find((x) => x.blockType === 'EXTERNAL_LINK');
  return typeof b?.contentPayload.url === 'string' ? b.contentPayload.url : '';
};
/** True for an http(s) address only, so a script or data URL is never stored as a link. */
export const isWebUrl = (value: string) => { try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; } };

/** Sets or clears one block of a type and keeps every other block, since saving replaces all blocks. */
export function setBlock(blocks: LessonBlock[], blockType: 'TEXT' | 'EXTERNAL_LINK', payload: Record<string, unknown> | null): LessonBlock[] {
  const index = blocks.findIndex((b) => b.blockType === blockType);
  const next = [...blocks];
  if (index >= 0) { if (payload) next[index] = { ...next[index], contentPayload: { ...next[index].contentPayload, ...payload } }; else next.splice(index, 1); }
  else if (payload) next.push({ blockType, title: null, contentPayload: payload, sequenceNumber: 0, isRequired: blockType === 'TEXT' });
  const ordered = blockType === 'TEXT' ? [...next.filter((b) => b.blockType === 'TEXT'), ...next.filter((b) => b.blockType !== 'TEXT')] : next;
  return renumber(ordered);
}
/** A block as the lesson routes accept it: no null title and no ids. */
export const blockForSave = ({ title, blockType, contentPayload, sequenceNumber, isRequired }: LessonBlock) => ({ blockType, ...(title ? { title } : {}), contentPayload, sequenceNumber, isRequired });
