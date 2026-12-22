// Shapes of the student account endpoints, and the rules that validate and shape what is sent.
// Nothing here is invented: every field below exists in the API's profile, preference or notification
// models (see docs/frontend/EDU-WEB-007-report.md for the mapping).

export interface CommonProfile {
  firstName: string;
  middleName: string | null;
  lastName: string | null;
  displayName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  profilePhotoId: string | null;
  countryCode: string | null;
  state: string | null;
  city: string | null;
  preferredLanguage: string | null;
  timezone: string | null;
}

export interface StudentRecord {
  studentCode: string;
  institutionId: string | null;
  academicStatus: string;
  onboardingStatus: string;
  profileCompletionPercentage: number;
}

export interface AccountProfile {
  userId: string;
  email: string | null;
  mobileNumber: string | null;
  emailVerified: boolean;
  mobileVerified: boolean;
  commonProfile: CommonProfile | null;
  studentProfile: StudentRecord | null;
}

export interface AcademicContext {
  enrolmentId: string;
  pathwayName: string;
  pathwayType: string;
  educationLevelName: string;
  academicYearId: string | null;
  institutionId: string | null;
  status: string;
}

export interface StudentTutorCourseAssociation {
  courseId: string;
  courseTitle: string;
  subjectName: string | null;
  educationLevelName: string | null;
  institutionId: string | null;
  enrolmentStatus: string;
  associationStatus: 'ACTIVE';
  associatedAt: string;
}

export interface StudentAssignedTutor {
  tutorId: string;
  displayName: string;
  headline: string | null;
  isVerified: boolean;
  publicSlug: string | null;
  subjects: string[];
  courses: StudentTutorCourseAssociation[];
  associationStatus: 'ACTIVE';
  associatedAt: string;
}

export interface UserPreferences { language: string; timezone: string; dateFormat: string }
export interface LearningPreferences {
  preferredLanguage: string | null;
  preferredLearningFormat: string | null;
  preferredStudyTime: string | null;
}

// ---------------------------------------------------------------- profile form

export interface ProfileValues {
  firstName: string;
  lastName: string;
  dateOfBirth: string; // yyyy-mm-dd or ''
  countryCode: string;
  city: string;
  timezone: string;
  preferredLanguage: string;
}

export type ProfileErrors = Partial<Record<keyof ProfileValues, string>>;

/** The date part of a stored date. A date of birth has no time and must not shift with the time zone. */
export const dateOnly = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');

export function profileValues(account: AccountProfile): ProfileValues {
  const p = account.commonProfile;
  return {
    firstName: p?.firstName ?? '',
    lastName: p?.lastName ?? '',
    dateOfBirth: dateOnly(p?.dateOfBirth),
    countryCode: p?.countryCode ?? '',
    city: p?.city ?? '',
    timezone: p?.timezone ?? '',
    preferredLanguage: p?.preferredLanguage ?? '',
  };
}

const MAX = { firstName: 100, lastName: 100, city: 120, timezone: 64, preferredLanguage: 16 } as const;

/** The API accepts an empty name, a future birth date and any timezone text; the form must not. */
export function validateProfile(v: ProfileValues, now = new Date(), zones: string[] = []): ProfileErrors {
  const e: ProfileErrors = {};
  if (!v.firstName.trim()) e.firstName = 'Enter your first name.';
  else if (v.firstName.trim().length > MAX.firstName) e.firstName = `Use at most ${MAX.firstName} characters.`;
  if (v.lastName.trim().length > MAX.lastName) e.lastName = `Use at most ${MAX.lastName} characters.`;
  if (v.city.trim().length > MAX.city) e.city = `Use at most ${MAX.city} characters.`;
  if (v.dateOfBirth) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.dateOfBirth);
    const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    if (!m || !d || d.getMonth() !== Number(m[2]) - 1) e.dateOfBirth = 'Enter a valid date.';
    else if (d > now) e.dateOfBirth = 'Date of birth cannot be in the future.';
    else if (Number(m[1]) < 1900) e.dateOfBirth = 'Enter a valid date.';
  }
  if (v.countryCode && !/^[A-Za-z]{2}$/.test(v.countryCode.trim())) e.countryCode = 'Use a two-letter country code, such as IN.';
  if (v.timezone && zones.length && !zones.includes(v.timezone)) e.timezone = 'Choose a time zone from the list.';
  if (v.timezone.length > MAX.timezone) e.timezone = `Use at most ${MAX.timezone} characters.`;
  if (v.preferredLanguage.length > MAX.preferredLanguage) e.preferredLanguage = `Use at most ${MAX.preferredLanguage} characters.`;
  return e;
}

const norm = (k: keyof ProfileValues, v: string) => (k === 'countryCode' ? v.trim().toUpperCase() : v.trim());
export const sameProfile = (a: ProfileValues, b: ProfileValues) => (Object.keys(a) as (keyof ProfileValues)[]).every((k) => norm(k, a[k]) === norm(k, b[k]));

/**
 * Only the fields that changed, and only the fields the student endpoint accepts. An emptied optional
 * field is left out: the API cannot clear a value, so sending '' would store a blank instead.
 */
export function profilePatch(next: ProfileValues, saved: ProfileValues): Partial<Record<keyof ProfileValues, string>> {
  const out: Partial<Record<keyof ProfileValues, string>> = {};
  for (const k of Object.keys(next) as (keyof ProfileValues)[]) {
    const value = norm(k, next[k]);
    if (value !== norm(k, saved[k]) && value !== '') out[k] = value;
  }
  return out;
}

/** Fields that were emptied but cannot be cleared through the API. */
export const unclearable = (next: ProfileValues, saved: ProfileValues) =>
  (Object.keys(next) as (keyof ProfileValues)[]).filter((k) => next[k].trim() === '' && saved[k].trim() !== '' && k !== 'firstName');

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export function timeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    const all = intl.supportedValuesOf?.('timeZone');
    if (all?.length) return all.includes('UTC') ? all : ['UTC', ...all];
  } catch {
    /* fall through */
  }
  return ['UTC'];
}

export const LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' }, { code: 'hi', label: 'Hindi' }, { code: 'bn', label: 'Bengali' }, { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' }, { code: 'mr', label: 'Marathi' }, { code: 'gu', label: 'Gujarati' }, { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' }, { code: 'pa', label: 'Punjabi' }, { code: 'ur', label: 'Urdu' },
];
export const DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'];
export const STUDY_TIMES = [['MORNING', 'Morning'], ['AFTERNOON', 'Afternoon'], ['EVENING', 'Evening'], ['WEEKEND', 'Weekend']] as const;
export const LEARNING_FORMATS = [['VIDEO', 'Video lessons'], ['LIVE', 'Live classes (coming soon)'], ['READING', 'Reading'], ['HYBRID', 'A mix']] as const;

// ---------------------------------------------------------------- profile photo

export const PHOTO_TYPES: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};
/** The API documents 5 MB, but its request body limit is about 100 KB (see the report), so photos are reduced first. */
export const PHOTO_PICK_LIMIT = 5 * 1024 * 1024;
export const PHOTO_SEND_LIMIT = 60 * 1024;

export function validatePhotoFile(file: { name: string; type: string; size: number }): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowed = PHOTO_TYPES[file.type];
  if (!allowed) return 'Choose a JPEG, PNG or WebP image.';
  if (!allowed.includes(ext)) return `The file name ends in .${ext || '(none)'} but the file is ${file.type.replace('image/', '').toUpperCase()}. Choose a matching image.`;
  if (file.size === 0) return 'That file is empty.';
  if (file.size > PHOTO_PICK_LIMIT) return 'Choose an image under 5 MB.';
  return null;
}

// ---------------------------------------------------------------- notifications

export interface AppNotification {
  id: string;
  category: string;
  title: string;
  message: string;
  priority: string;
  readAt: string | null;
  createdAt: string;
  deepLinkType: string | null;
  deepLinkReference: string | null;
}

export const CATEGORIES = ['ACADEMIC', 'ASSIGNMENT', 'EXAMINATION', 'LIVE_CLASS', 'TUTOR', 'STUDY_PLANNER', 'INSTITUTION', 'PLATFORM', 'SECURITY'] as const;
export const CATEGORY_LABEL: Record<string, string> = {
  ACADEMIC: 'Academic', ASSIGNMENT: 'Assignments', EXAMINATION: 'Examinations', LIVE_CLASS: 'Classes', TUTOR: 'Tutor messages',
  STUDY_PLANNER: 'Study planner', INSTITUTION: 'Announcements', PLATFORM: 'Platform', SECURITY: 'Security',
};
/** An unknown category is shown as the API sent it, never hidden. */
export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? c.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (x) => x.toUpperCase());

export type ReadFilter = 'all' | 'unread' | 'read';

/** Filtering is done here on the full list: the API's unread filter treats the text "false" as true. */
export function filterNotifications(list: AppNotification[], category: string, read: ReadFilter) {
  return list.filter((n) => (!category || n.category === category) && (read === 'all' || (read === 'unread' ? !n.readAt : !!n.readAt)));
}

export const unreadCount = (list: AppNotification[]) => list.filter((n) => !n.readAt).length;

export interface PreferenceRow { notificationCategory: string; channel: string; enabled: boolean; timezone: string }

/** No stored row means enabled: that is how the API decides when it sends. Unset, reminders follow the class switch. */
export const channelEnabled = (rows: PreferenceRow[], category: string, channel: string): boolean =>
  rows.find((r) => r.notificationCategory === category && r.channel === channel)?.enabled
    ?? (category === 'CLASS_REMINDER' ? channelEnabled(rows, 'LIVE_CLASS', channel) : true);

/** Only categories a student can switch (security is mandatory). */
export const SWITCHABLE: readonly string[] = ['CLASS_REMINDER', ...CATEGORIES.filter((c) => c !== 'SECURITY')];
/** What each switch is called. Class reminders and class schedule changes are switched separately. */
export const PREFERENCE_LABEL: Record<string, string> = {
  ...CATEGORY_LABEL, CLASS_REMINDER: 'Class reminders', LIVE_CLASS: 'Class schedule changes', ASSIGNMENT: 'Assignment updates',
};

export function preferenceChanges(rows: PreferenceRow[], wanted: Record<string, boolean>, channel: string, timezone: string, categories: readonly string[] = SWITCHABLE): PreferenceRow[] {
  // While reminders still follow the class switch, changing that switch must store the reminder choice on screen too.
  const following = !rows.some((r) => r.notificationCategory === 'CLASS_REMINDER' && r.channel === channel)
    && 'LIVE_CLASS' in wanted && wanted.LIVE_CLASS !== channelEnabled(rows, 'LIVE_CLASS', channel);
  return categories.flatMap((category) =>
    category in wanted && (wanted[category] !== channelEnabled(rows, category, channel) || (following && category === 'CLASS_REMINDER'))
      ? [{ notificationCategory: category, channel, enabled: wanted[category], timezone }]
      : [],
  );
}

// ---------------------------------------------------------------- security

export interface SecurityEvent { id: string; eventType: string; ipAddress: string | null; userAgent: string | null; createdAt: string }

