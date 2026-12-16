import { describe, expect, it } from 'vitest';
import { PHASE, phaseOf, requirementHref, requirementLabel, showSubmit, submitFailure, unmetMandatory, type VerificationStatus } from '@/lib/tutorVerification';
import { verificationLabel } from '@/lib/tutor';

const status = (over: Partial<VerificationStatus> = {}): VerificationStatus => ({
  tutorId: 't', verificationStatus: 'DRAFT', profileCompletionPercentage: 50, submittedAt: null, verifiedAt: null, feedback: null, canSubmit: true,
  requirements: { mandatory: [{ code: 'qualifications', met: true }, { code: 'verification_documents', met: false }], optional: [{ code: 'profile_photo', met: false }] },
  ...over,
});

describe('phaseOf', () => {
  it('names every status the API can hold, and nothing else', () => {
    expect(phaseOf('DRAFT')).toBe('NOT_SUBMITTED');
    expect(phaseOf('SUBMITTED')).toBe('PENDING');
    expect(phaseOf('UNDER_REVIEW')).toBe('UNDER_REVIEW');
    expect(phaseOf('ADDITIONAL_INFORMATION_REQUIRED')).toBe('CHANGES_REQUIRED');
    expect(phaseOf('APPROVED')).toBe('VERIFIED');
    expect(phaseOf('VERIFIED')).toBe('VERIFIED');
    expect(phaseOf('REJECTED')).toBe('REJECTED');
    expect(phaseOf('SUSPENDED')).toBe('SUSPENDED');
    expect(phaseOf('SOMETHING_NEW')).toBe('UNKNOWN');
    expect(phaseOf(null)).toBe('UNKNOWN');
  });
  it('uses the wording the profile page promises', () => {
    expect(PHASE.NOT_SUBMITTED.title).toBe('Not submitted for verification');
    expect(PHASE.PENDING.title).toBe('Verification pending');
    expect(PHASE.UNDER_REVIEW.title).toBe('Under review');
    expect(PHASE.CHANGES_REQUIRED.title).toBe('Changes required');
    expect(PHASE.VERIFIED.title).toBe('Verified');
  });
  it('words the API\'s real "more information" status the same way everywhere', () => {
    expect(verificationLabel('ADDITIONAL_INFORMATION_REQUIRED')).toBe('Changes required');
  });
});

describe('showSubmit', () => {
  it('offers a submission only when the API says it would be accepted and the status allows one', () => {
    expect(showSubmit(status())).toBe(true);
    expect(showSubmit(status({ verificationStatus: 'ADDITIONAL_INFORMATION_REQUIRED' }))).toBe(true);
    expect(showSubmit(status({ verificationStatus: 'REJECTED' }))).toBe(true);
    expect(showSubmit(status({ canSubmit: false }))).toBe(false);
  });
  it('never offers one while pending, under review, verified or suspended, even if canSubmit were true', () => {
    for (const s of ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SUSPENDED', 'SOMETHING_NEW']) expect(showSubmit(status({ verificationStatus: s }))).toBe(false);
  });
});

describe('requirements', () => {
  it('lists the mandatory items still missing', () => {
    expect(unmetMandatory(status()).map((r) => r.code)).toEqual(['verification_documents']);
  });
  it('copes with an older API that sends no checklist: nothing missing is claimed and no submission is offered', () => {
    const old = status({ requirements: undefined, canSubmit: undefined });
    expect(unmetMandatory(old)).toEqual([]);
    expect(showSubmit(old)).toBe(false);
  });
  it('labels every code the API sends, and falls back readably for a new one', () => {
    for (const c of ['professionalDisplayName_and_headline', 'tutor_categories', 'qualifications', 'subject_expertise', 'teaching_languages', 'verification_documents', 'teaching_experience', 'professional_biography', 'profile_photo']) {
      expect(requirementLabel(c)).not.toMatch(/_/);
    }
    expect(requirementLabel('new_thing')).toBe('New thing');
  });
  it('links a requirement to the editor only when the editor can fix it', () => {
    expect(requirementHref('qualifications')).toBe('/tutor/profile/edit');
    expect(requirementHref('verification_documents')).toBeNull();
    expect(requirementHref('profile_photo')).toBeNull();
  });
});

describe('submitFailure', () => {
  it('keeps the API message, and words the incomplete case and the empty case', () => {
    expect(submitFailure('Your verification status changed. Reload the page and try again.')).toBe('Your verification status changed. Reload the page and try again.');
    expect(submitFailure('Profile incomplete before submission: verification_documents')).toMatch(/missing required items/);
    expect(submitFailure(undefined)).toMatch(/could not be submitted/);
  });
});
