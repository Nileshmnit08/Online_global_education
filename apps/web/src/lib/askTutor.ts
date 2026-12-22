/** EDU-STUDENT-ASK-TUTOR-001: types, paths and small pure helpers for "Ask My Tutor". */

export const ASK_BASE = '/students/me/ask-tutor';
export const ASK_OPTIONS = `${ASK_BASE}/options`;
export const ASK_QUESTIONS = `${ASK_BASE}/questions`;
export const TUTOR_QUERIES = '/tutors/me/student-queries';
export const chaptersPath = (courseId: string) => `${ASK_BASE}/chapters?courseId=${encodeURIComponent(courseId)}`;

export const QUESTION_MAX = 2000;
export const REPLY_MAX = 4000;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
/** Dictation stops by itself after this long, so a forgotten microphone is not left open. */
export const DICTATION_MAX_SECONDS = 180;

export type QueryStatus = 'NEW' | 'IN_PROGRESS' | 'RESPONDED' | 'RESOLVED';
export const STATUS_LABEL: Record<QueryStatus, string> = { NEW: 'New', IN_PROGRESS: 'In progress', RESPONDED: 'Answered', RESOLVED: 'Resolved' };
export const STATUS_TONE: Record<QueryStatus, string> = {
  NEW: 'bg-rose-50 text-rose-700 ring-rose-200', IN_PROGRESS: 'bg-blue-50 text-blue-700 ring-blue-200',
  RESPONDED: 'bg-emerald-50 text-emerald-700 ring-emerald-200', RESOLVED: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export interface AskOptions {
  subjects: { subjectId: string | null; subjectName: string; courses: { courseId: string; courseTitle: string; tutors: { tutorId: string; name: string; headline: string | null }[] }[] }[];
  attachments: { enabled: boolean; maxBytes: number; mimeTypes: string[]; maxFiles: number };
}
export interface Chapters { chapters: { id: string; title: string; topics: { id: string; title: string }[] }[] }
export interface AttachmentRef { storageReference: string; fileName: string; mimeType: string; fileSize: number }
export interface AttachmentInit { storageReference: string; upload: { uploadUrl: string; method: 'PUT'; requiredHeaders: Record<string, string> } }

export interface QuestionItem {
  id: string; status: QueryStatus; question: string; preview: string; inputMethod: 'TEXT' | 'VOICE'; inputLanguage: string | null;
  subject: { id: string; name: string | null } | null; course: { id: string; title: string | null } | null;
  chapter: { id: string; title: string | null } | null; topic: { id: string; title: string | null } | null;
  tutor: { id: string; name: string }; student: { id: string; name: string };
  createdAt: string; lastMessageAt: string; replyCount: number; hasUnread: boolean;
}
export interface QuestionPage { items: QuestionItem[]; total: number; page: number; pageSize: number }
export interface TutorQueryPage extends QuestionPage {
  counts: Record<QueryStatus, number>;
  facets: { subjects: { id: string; name: string }[]; students: { id: string; name: string }[] };
}
export interface ThreadMessage {
  id: string; from: 'STUDENT' | 'TUTOR'; senderName: string; text: string; sentAt: string;
  attachments: { id: string; fileName: string; mimeType: string; fileSize: number }[];
}
export interface QuestionDetail { question: QuestionItem; messages: ThreadMessage[] }
export interface CreatedQuestion { question: QuestionItem; deduplicated: boolean }

export const listPath = (base: string, p: { status?: string; page?: number; subjectId?: string; studentId?: string }) => {
  const q = new URLSearchParams({ page: String(p.page ?? 1), pageSize: '10' });
  if (p.status) q.set('status', p.status);
  if (p.subjectId) q.set('subjectId', p.subjectId);
  if (p.studentId) q.set('studentId', p.studentId);
  return `${base}?${q.toString()}`;
};

/** Where in the course a question was asked, as one line. */
export const contextLine = (q: Pick<QuestionItem, 'subject' | 'course' | 'chapter' | 'topic'>) =>
  [q.subject?.name ?? q.course?.title, q.chapter?.title, q.topic?.title].filter(Boolean).join(' › ');

/** What to tell a student about a file before anything is uploaded. Null means it is acceptable. */
export function attachmentProblem(file: { name: string; type: string; size: number }, maxBytes = ATTACHMENT_MAX_BYTES, types: readonly string[] = ATTACHMENT_TYPES): string | null {
  if (!types.includes(file.type)) return `${file.name}: only PDF, JPG, PNG or WebP files can be attached.`;
  if (file.size <= 0) return `${file.name} is empty.`;
  if (file.size > maxBytes) return `${file.name} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  return null;
}

export const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
export const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Languages offered for dictation. The one chosen is stored with the question; the text is never translated. */
export const VOICE_LANGUAGES: [string, string][] = [
  ['en-IN', 'English (India)'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['hi-IN', 'हिन्दी'], ['bn-IN', 'বাংলা'], ['ta-IN', 'தமிழ்'],
  ['ur-PK', 'اردو'], ['ar-SA', 'العربية'], ['es-ES', 'Español'], ['fr-FR', 'Français'],
];

// ---- draft kept for the tab session only (text, never audio) ------------------------------------------------------

export interface Draft { tutorId?: string; courseId?: string; moduleId?: string; lessonId?: string; text: string; voice: boolean; language?: string }
const draftKey = (userId: string) => `ask-tutor:draft:${userId}`;
export function readDraft(userId: string | undefined, storage: Pick<Storage, 'getItem'> | null): Draft | null {
  if (!userId || !storage) return null;
  try {
    const v = JSON.parse(storage.getItem(draftKey(userId)) ?? 'null') as Partial<Draft> | null;
    return v && typeof v.text === 'string' ? { ...v, text: v.text.slice(0, QUESTION_MAX), voice: v.voice === true } : null;
  } catch { return null; }
}
export function writeDraft(userId: string | undefined, storage: Pick<Storage, 'setItem' | 'removeItem'> | null, draft: Draft | null) {
  if (!userId || !storage) return;
  try {
    if (draft && draft.text.trim()) storage.setItem(draftKey(userId), JSON.stringify(draft));
    else storage.removeItem(draftKey(userId));
  } catch { /* storage full or blocked: the draft is simply not kept */ }
}
