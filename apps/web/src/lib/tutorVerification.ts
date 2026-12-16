// Pure rules for the verification card on the tutor profile (EDU-TUTOR-VERIFY-001). The API decides every fact here:
// the status, which requirements are met, and whether a submission would be accepted. This file only words them.

export interface Requirement { code: string; met: boolean }
export interface VerificationFeedback { decision: 'ADDITIONAL_INFORMATION_REQUIRED' | 'REJECTED'; message: string | null; decidedAt: string }
/** GET /tutors/me/verification-status: the tutor's own status, the reviewer's message to them, and the requirement checklist. */
export interface VerificationStatus {
  tutorId: string;
  verificationStatus: string;
  profileCompletionPercentage: number;
  submittedAt: string | null;
  verifiedAt: string | null;
  feedback?: VerificationFeedback | null;
  /** Absent when the API is an older version that does not send the checklist yet; the card then shows the status only. */
  requirements?: { mandatory: Requirement[]; optional: Requirement[] };
  canSubmit?: boolean;
}

export type Phase = 'NOT_SUBMITTED' | 'PENDING' | 'UNDER_REVIEW' | 'CHANGES_REQUIRED' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED' | 'UNKNOWN';

export function phaseOf(status: string | null | undefined): Phase {
  switch (status) {
    case 'DRAFT': return 'NOT_SUBMITTED';
    case 'SUBMITTED': return 'PENDING';
    case 'UNDER_REVIEW': return 'UNDER_REVIEW';
    case 'ADDITIONAL_INFORMATION_REQUIRED': return 'CHANGES_REQUIRED';
    case 'APPROVED': case 'VERIFIED': return 'VERIFIED';
    case 'REJECTED': return 'REJECTED';
    case 'SUSPENDED': return 'SUSPENDED';
    default: return 'UNKNOWN';
  }
}

export type Tone = 'neutral' | 'wait' | 'good' | 'bad';
export const PHASE: Record<Phase, { title: string; tone: Tone; summary: string }> = {
  NOT_SUBMITTED: { title: 'Not submitted for verification', tone: 'neutral', summary: 'Verification confirms your qualifications and documents so that students can trust your profile. Your profile is reviewed by the platform team only after you submit it.' },
  PENDING: { title: 'Verification pending', tone: 'wait', summary: 'Your profile is waiting for a platform reviewer. You do not need to do anything else, and you cannot submit it again while it is waiting.' },
  UNDER_REVIEW: { title: 'Under review', tone: 'wait', summary: 'A platform reviewer is looking at your profile. You will see the outcome here.' },
  CHANGES_REQUIRED: { title: 'Changes required', tone: 'bad', summary: 'The reviewer needs something from you before your profile can be verified. Update your profile, then submit it again.' },
  VERIFIED: { title: 'Verified', tone: 'good', summary: 'The platform has verified your profile.' },
  REJECTED: { title: 'Not approved', tone: 'bad', summary: 'The reviewer did not approve this submission. You can correct your profile and submit it again.' },
  SUSPENDED: { title: 'Suspended', tone: 'bad', summary: 'Your tutor account is suspended, so your profile cannot be changed or submitted. Contact the platform team.' },
  UNKNOWN: { title: 'Verification status unavailable', tone: 'neutral', summary: 'The status could not be understood. Reload the page.' },
};

export const REQUIREMENT_LABEL: Record<string, string> = {
  professionalDisplayName_and_headline: 'Display name and headline',
  tutor_categories: 'Tutor category',
  qualifications: 'At least one qualification',
  subject_expertise: 'Subjects you teach',
  teaching_languages: 'Teaching languages',
  verification_documents: 'At least one verification document',
  teaching_experience: 'Teaching experience',
  professional_biography: 'Professional biography',
  profile_photo: 'Profile photograph',
};
export const requirementLabel = (code: string) => REQUIREMENT_LABEL[code] ?? code.replaceAll('_', ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Things a tutor cannot yet do from this portal: they are shown as requirements, with the reason, not hidden. */
export const REQUIREMENT_NOTE: Record<string, string> = {
  verification_documents: 'Adding a verification document is not available in this portal yet, so this cannot be completed here.',
  profile_photo: 'Profile photo changes are not available for tutors yet. This is optional.',
};

export const unmetMandatory = (s: Pick<VerificationStatus, 'requirements'>) => (s.requirements?.mandatory ?? []).filter((r) => !r.met);

/** Where the tutor can fix a requirement in this portal; null when nothing here can. */
export const requirementHref = (code: string): string | null => (code in REQUIREMENT_NOTE ? null : '/tutor/profile/edit');

/** The phases from which the API accepts a submission. The server still decides; this only keeps a pointless button away. */
export const SUBMIT_PHASES: readonly Phase[] = ['NOT_SUBMITTED', 'CHANGES_REQUIRED', 'REJECTED'];
export const showSubmit = (s: Pick<VerificationStatus, 'verificationStatus' | 'canSubmit'>) => s.canSubmit === true && SUBMIT_PHASES.includes(phaseOf(s.verificationStatus));

/** Words for a submission the API refused, kept short and actionable. */
export function submitFailure(message: string | undefined): string {
  if (!message) return 'Your profile could not be submitted. Try again.';
  if (/incomplete/i.test(message)) return 'Your profile is missing required items. Complete them, then submit again.';
  return message;
}
