// Pure rules for the tutor profile, account settings and notification pages (EDU-WEB-014). Limits mirror the API's DTOs
// exactly (services/api/src/modules/tutors/dto/tutors.dto.ts and users/dto/users.dto.ts); the server stays the authority,
// these only tell the tutor early. Nothing here invents data or a completion figure: the percentage comes from the API.
import type { Experience, Qualification, TeachingLanguage, TutorProfile } from '@/lib/tutor';

// ------------------------------------------------------------------ who controls what

/** Fields the API lets a tutor change on their professional profile (PUT /tutors/me/profile). Everything else is admin-controlled. */
export const TUTOR_EDITABLE = ['professionalDisplayName', 'headline', 'professionalBio', 'city', 'timezone', 'currentDesignation', 'organisationName', 'experienceYears'] as const;
export const ADMIN_CONTROLLED = ['Verification status', 'Qualification verification', 'Profile status', 'Roles and permissions'] as const;

/** A qualification an administrator has approved is theirs to change, so the page offers no edit or delete for it. */
export const isLocked = (q: Pick<Qualification, 'verificationStatus'>) => q.verificationStatus === 'APPROVED' || q.verificationStatus === 'VERIFIED';

export const COMPLETION_LABEL: Record<string, string> = {
  professionalDisplayName_and_headline: 'Display name and headline',
  tutor_categories: 'Tutor category',
  qualifications: 'At least one qualification',
  subject_expertise: 'Subjects you teach',
  teaching_languages: 'Teaching languages',
  verification_documents: 'Verification documents',
};
export const completionLabel = (code: string) => COMPLETION_LABEL[code] ?? code.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase());

// ------------------------------------------------------------------ professional profile

export interface ProfileValues { displayName: string; headline: string; bio: string; city: string; timezone: string; designation: string; organisation: string; experienceYears: string }
export type ProfileErrors = Partial<Record<keyof ProfileValues, string>>;
export const BIO_LIMIT = 3000; // the API sets no limit; this one only keeps the page usable

export const profileValues = (p: TutorProfile): ProfileValues => ({
  displayName: p.professionalDisplayName ?? '', headline: p.headline ?? '', bio: p.professionalBio ?? '', city: p.city ?? '', timezone: p.timezone ?? '',
  designation: p.currentDesignation ?? '', organisation: p.organisationName ?? '', experienceYears: p.experienceYears === null || p.experienceYears === undefined ? '' : String(p.experienceYears),
});

export const validZone = (z: string) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };

export function validateProfile(v: ProfileValues): ProfileErrors {
  const e: ProfileErrors = {};
  const name = v.displayName.trim();
  if (!name) e.displayName = 'Enter the name students will see.';
  else if (name.length > 160) e.displayName = 'Use at most 160 characters.';
  if (v.headline.trim().length > 255) e.headline = 'Use at most 255 characters.';
  if (v.bio.length > BIO_LIMIT) e.bio = `Use at most ${BIO_LIMIT} characters.`;
  if (v.city.trim().length > 120) e.city = 'Use at most 120 characters.';
  if (v.timezone.trim() && (v.timezone.trim().length > 64 || !validZone(v.timezone.trim()))) e.timezone = 'Choose a valid time zone, for example Asia/Kolkata.';
  if (v.designation.trim().length > 160) e.designation = 'Use at most 160 characters.';
  if (v.organisation.trim().length > 200) e.organisation = 'Use at most 200 characters.';
  const years = v.experienceYears.trim();
  if (!years) e.experienceYears = 'Enter your years of teaching experience, or 0.';
  else if (!/^\d+$/.test(years) || Number(years) > 80) e.experienceYears = 'Enter a whole number from 0 to 80.';
  return e;
}

/** Only what changed is sent, so nothing the tutor did not touch is rewritten. */
export function profilePatch(next: ProfileValues, saved: ProfileValues): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const map: [keyof ProfileValues, string][] = [['displayName', 'professionalDisplayName'], ['headline', 'headline'], ['bio', 'professionalBio'], ['city', 'city'], ['timezone', 'timezone'], ['designation', 'currentDesignation'], ['organisation', 'organisationName']];
  for (const [k, api] of map) if (next[k].trim() !== saved[k].trim()) out[api] = next[k].trim();
  if (next.experienceYears.trim() !== saved.experienceYears.trim()) out.experienceYears = Number(next.experienceYears);
  return out;
}

// ------------------------------------------------------------------ personal information (common user profile)

export interface OwnAccount {
  userId: string; email: string | null; mobileNumber: string | null; emailVerified: boolean; mobileVerified: boolean; accountStatus: string; createdAt?: string;
  profile: { firstName: string | null; lastName: string | null; displayName: string | null; countryCode: string | null; preferredLanguage: string | null; timezone: string | null; profilePhotoId: string | null; updatedAt?: string } | null;
}
export interface PersonalValues { firstName: string; lastName: string; countryCode: string; preferredLanguage: string }
export type PersonalErrors = Partial<Record<keyof PersonalValues, string>>;
export const personalValues = (a: OwnAccount): PersonalValues => ({ firstName: a.profile?.firstName ?? '', lastName: a.profile?.lastName ?? '', countryCode: a.profile?.countryCode ?? '', preferredLanguage: a.profile?.preferredLanguage ?? '' });

export function validatePersonal(v: PersonalValues): PersonalErrors {
  const e: PersonalErrors = {};
  if (!v.firstName.trim()) e.firstName = 'Enter your first name.';
  else if (v.firstName.trim().length > 100) e.firstName = 'Use at most 100 characters.';
  if (v.lastName.trim().length > 100) e.lastName = 'Use at most 100 characters.';
  if (v.countryCode.trim() && !/^[A-Za-z]{2,3}$/.test(v.countryCode.trim())) e.countryCode = 'Use a 2-letter country code, for example IN.';
  if (v.preferredLanguage.trim().length > 16) e.preferredLanguage = 'Use at most 16 characters.';
  return e;
}
export function personalPatch(next: PersonalValues, saved: PersonalValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['firstName', 'lastName', 'preferredLanguage'] as const) if (next[k].trim() !== saved[k].trim()) out[k] = next[k].trim();
  if (next.countryCode.trim().toUpperCase() !== saved.countryCode.trim().toUpperCase()) out.countryCode = next.countryCode.trim().toUpperCase();
  return out;
}

// ------------------------------------------------------------------ qualifications

export interface QualificationValues { qualificationName: string; institutionName: string; specialisation: string; completionYear: string }
export type QualificationErrors = Partial<Record<keyof QualificationValues, string>>;
export const EMPTY_QUALIFICATION: QualificationValues = { qualificationName: '', institutionName: '', specialisation: '', completionYear: '' };
export const qualificationValues = (q: Qualification): QualificationValues => ({ qualificationName: q.qualificationName, institutionName: q.institutionName, specialisation: q.specialisation ?? '', completionYear: q.completionYear ? String(q.completionYear) : '' });

export function validateQualification(v: QualificationValues): QualificationErrors {
  const e: QualificationErrors = {};
  if (!v.qualificationName.trim()) e.qualificationName = 'Enter the qualification or certificate name.';
  else if (v.qualificationName.trim().length > 160) e.qualificationName = 'Use at most 160 characters.';
  if (!v.institutionName.trim()) e.institutionName = 'Enter the institution.';
  else if (v.institutionName.trim().length > 200) e.institutionName = 'Use at most 200 characters.';
  if (v.specialisation.trim().length > 160) e.specialisation = 'Use at most 160 characters.';
  const y = v.completionYear.trim();
  if (y && (!/^\d{4}$/.test(y) || Number(y) < 1950 || Number(y) > 2100)) e.completionYear = 'Enter a four-digit year from 1950 to 2100.';
  return e;
}
export function qualificationBody(v: QualificationValues) {
  const body: Record<string, string | number> = { qualificationName: v.qualificationName.trim(), institutionName: v.institutionName.trim() };
  if (v.specialisation.trim()) body.specialisation = v.specialisation.trim();
  if (v.completionYear.trim()) body.completionYear = Number(v.completionYear);
  return body;
}

// ------------------------------------------------------------------ teaching experience

export interface ExperienceValues { organisationName: string; designation: string; startDate: string; endDate: string; currentlyWorking: boolean }
export type ExperienceErrors = Partial<Record<keyof ExperienceValues, string>>;
export const EMPTY_EXPERIENCE: ExperienceValues = { organisationName: '', designation: '', startDate: '', endDate: '', currentlyWorking: false };
const day = (iso: string | null) => iso?.slice(0, 10) ?? '';
export const experienceValues = (e: Experience): ExperienceValues => ({ organisationName: e.organisationName, designation: e.designation, startDate: day(e.startDate), endDate: day(e.endDate), currentlyWorking: e.currentlyWorking });

export function validateExperience(v: ExperienceValues): ExperienceErrors {
  const e: ExperienceErrors = {};
  if (!v.designation.trim()) e.designation = 'Enter your role.';
  else if (v.designation.trim().length > 160) e.designation = 'Use at most 160 characters.';
  if (!v.organisationName.trim()) e.organisationName = 'Enter the organisation.';
  else if (v.organisationName.trim().length > 200) e.organisationName = 'Use at most 200 characters.';
  if (!v.startDate) e.startDate = 'Enter the date you started.';
  if (!v.currentlyWorking && !v.endDate) e.endDate = 'Enter the date you left, or tick that you still work there.';
  else if (!v.currentlyWorking && v.startDate && v.endDate < v.startDate) e.endDate = 'This is before the start date.';
  return e;
}
export function experienceBody(v: ExperienceValues) {
  return {
    organisationName: v.organisationName.trim(), designation: v.designation.trim(), startDate: v.startDate, currentlyWorking: v.currentlyWorking,
    ...(v.currentlyWorking ? {} : { endDate: v.endDate }),
  };
}

// ------------------------------------------------------------------ teaching languages

export const PROFICIENCY = [['NATIVE', 'Native'], ['FLUENT', 'Fluent'], ['INTERMEDIATE', 'Intermediate'], ['BASIC', 'Basic']] as const;
export function validateLanguages(list: TeachingLanguage[]): string {
  if (list.some((l) => !l.languageCode.trim())) return 'Choose a language for every row.';
  const codes = list.map((l) => l.languageCode.trim().toLowerCase());
  if (new Set(codes).size !== codes.length) return 'Each language can be listed once.';
  if (list.length && list.filter((l) => l.isPrimary).length !== 1) return 'Choose exactly one primary language.';
  return '';
}
export const sameLanguages = (a: TeachingLanguage[], b: TeachingLanguage[]) =>
  a.length === b.length && a.every((l, i) => l.languageCode === b[i].languageCode && l.proficiencyLevel === b[i].proficiencyLevel && l.isPrimary === b[i].isPrimary);

// ------------------------------------------------------------------ password

export const MIN_PASSWORD = 12; // the API's rule; it also refuses common passwords and the current one

export interface PasswordValues { currentPassword: string; newPassword: string; confirmPassword: string }
export function validatePasswordChange(v: PasswordValues): Partial<PasswordValues> {
  const e: Partial<PasswordValues> = {};
  if (!v.currentPassword) e.currentPassword = 'Enter your current password.';
  if (v.newPassword.length < MIN_PASSWORD) e.newPassword = `Use at least ${MIN_PASSWORD} characters.`;
  else if (v.newPassword.length > 128) e.newPassword = 'Use at most 128 characters.';
  else if (v.newPassword === v.currentPassword) e.newPassword = 'Choose a password different from your current one.';
  if (v.confirmPassword !== v.newPassword) e.confirmPassword = 'This does not match the new password.';
  return e;
}

// ------------------------------------------------------------------ notifications

/**
 * Categories a tutor may switch for email. The API stores one row per category and channel; security is mandatory.
 * The names follow the platform's categories, not the wording of a wish list: no producer exists for an event such as
 * "new enrolment", so none is promised.
 */
export const TUTOR_CATEGORIES = ['CLASS_REMINDER', 'LIVE_CLASS', 'ASSIGNMENT', 'TUTOR', 'ACADEMIC', 'INSTITUTION', 'PLATFORM'] as const;
export const TUTOR_CATEGORY_LABEL: Record<string, string> = {
  CLASS_REMINDER: 'Class reminders', LIVE_CLASS: 'Class schedule changes', ASSIGNMENT: 'Assignments and submissions', TUTOR: 'Tutor and student messages', ACADEMIC: 'Academic updates',
  INSTITUTION: 'Announcements', PLATFORM: 'Platform and account updates',
};

/** A notification links onward only when the API gave an in-portal tutor path. Anything else (another host, another portal, a script) is ignored. */
export function notificationHref(n: { deepLinkReference: string | null }): string | null {
  const r = n.deepLinkReference?.trim();
  if (!r || !/^\/tutor\/[A-Za-z0-9/_\-.]*$/.test(r) || r.includes('//') || r.includes('..')) return null;
  return r;
}

