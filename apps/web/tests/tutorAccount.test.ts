import { describe, expect, it } from 'vitest';
import { preferenceChanges } from '@/lib/account';
import {
  completionLabel, EMPTY_QUALIFICATION, isLocked, notificationHref, personalPatch, profilePatch, profileValues, qualificationBody, sameLanguages,
  TUTOR_CATEGORIES, validateLanguages, validatePersonal, validateProfile, validateQualification, type ProfileValues,
} from '@/lib/tutorAccount';
import type { TutorProfile } from '@/lib/tutor';

const profile = (over: Partial<TutorProfile> = {}): TutorProfile => ({
  id: 'p', professionalDisplayName: 'Asha Rao', headline: 'Maths tutor', professionalBio: 'Bio', experienceYears: 5, verificationStatus: 'APPROVED', profileStatus: 'PUBLISHED',
  currentDesignation: null, organisationName: null, city: 'Pune', timezone: 'Asia/Kolkata', profilePhotoReference: null, profileCompletionPercentage: 60, ...over,
});
const saved = profileValues(profile());

describe('professional profile', () => {
  it('turns the API record into form values without inventing any', () => {
    expect(saved).toMatchObject({ displayName: 'Asha Rao', city: 'Pune', experienceYears: '5', designation: '', organisation: '' });
    expect(profileValues(profile({ experienceYears: null })).experienceYears).toBe('');
  });
  it('requires a name and a number of years, and mirrors the API limits', () => {
    const bad = (over: Partial<ProfileValues>) => validateProfile({ ...saved, ...over });
    expect(bad({ displayName: '  ' }).displayName).toBeTruthy();
    expect(bad({ displayName: 'x'.repeat(161) }).displayName).toMatch(/160/);
    expect(bad({ displayName: 'x'.repeat(160) }).displayName).toBeUndefined();
    expect(bad({ headline: 'x'.repeat(256) }).headline).toMatch(/255/);
    expect(bad({ city: 'x'.repeat(121) }).city).toMatch(/120/);
    expect(bad({ designation: 'x'.repeat(161) }).designation).toMatch(/160/);
    expect(bad({ organisation: 'x'.repeat(201) }).organisation).toMatch(/200/);
    expect(bad({ experienceYears: '' }).experienceYears).toBeTruthy();
    expect(bad({ experienceYears: '81' }).experienceYears).toBeTruthy();
    expect(bad({ experienceYears: '-1' }).experienceYears).toBeTruthy();
    expect(bad({ experienceYears: '2.5' }).experienceYears).toBeTruthy();
    expect(bad({ experienceYears: '0' }).experienceYears).toBeUndefined();
    expect(bad({ timezone: 'Mars/Base' }).timezone).toBeTruthy();
    expect(bad({ timezone: '' }).timezone).toBeUndefined();
    expect(validateProfile(saved)).toEqual({});
  });
  it('sends only the fields that changed, under the API’s names', () => {
    expect(profilePatch(saved, saved)).toEqual({});
    expect(profilePatch({ ...saved, headline: ' New headline ', experienceYears: '7' }, saved)).toEqual({ headline: 'New headline', experienceYears: 7 });
    expect(profilePatch({ ...saved, designation: 'Lead', organisation: 'School' }, saved)).toEqual({ currentDesignation: 'Lead', organisationName: 'School' });
    expect(profilePatch({ ...saved, city: '' }, saved)).toEqual({ city: '' }); // clearing is a change
  });
  it('never includes an admin-controlled field in a patch', () => {
    const everything = profilePatch({ displayName: 'a', headline: 'b', bio: 'c', city: 'd', timezone: 'UTC', designation: 'e', organisation: 'f', experienceYears: '1' }, { ...saved, displayName: '', headline: '', bio: '', city: '', timezone: '', designation: 'z', organisation: 'z', experienceYears: '9' });
    expect(Object.keys(everything).sort()).toEqual(['city', 'currentDesignation', 'experienceYears', 'headline', 'organisationName', 'professionalBio', 'professionalDisplayName', 'timezone']);
    for (const k of ['verificationStatus', 'profileStatus', 'profileCompletionPercentage', 'verifiedAt']) expect(everything).not.toHaveProperty(k);
  });
});

describe('personal information', () => {
  it('validates names and country code', () => {
    expect(validatePersonal({ firstName: '', lastName: '', countryCode: '', preferredLanguage: '' }).firstName).toBeTruthy();
    expect(validatePersonal({ firstName: 'A', lastName: 'x'.repeat(101), countryCode: 'India', preferredLanguage: '' })).toMatchObject({ lastName: expect.any(String), countryCode: expect.any(String) });
    expect(validatePersonal({ firstName: 'A', lastName: 'B', countryCode: 'in', preferredLanguage: 'en' })).toEqual({});
  });
  it('patches changes only and upper-cases the country', () => {
    const s = { firstName: 'A', lastName: 'B', countryCode: 'IN', preferredLanguage: 'en' };
    expect(personalPatch(s, s)).toEqual({});
    expect(personalPatch({ ...s, countryCode: 'in', lastName: 'C' }, s)).toEqual({ lastName: 'C' });
    expect(personalPatch({ ...s, countryCode: 'gb' }, s)).toEqual({ countryCode: 'GB' });
  });
});

describe('qualifications', () => {
  it('locks approved qualifications and leaves pending ones editable', () => {
    expect(isLocked({ verificationStatus: 'APPROVED' })).toBe(true);
    expect(isLocked({ verificationStatus: 'PENDING' })).toBe(false);
    expect(isLocked({ verificationStatus: 'REJECTED' })).toBe(false);
  });
  it('validates a qualification and builds a body without blanks', () => {
    expect(validateQualification(EMPTY_QUALIFICATION)).toMatchObject({ qualificationName: expect.any(String), institutionName: expect.any(String) });
    expect(validateQualification({ qualificationName: 'B', institutionName: 'U', specialisation: '', completionYear: '1949' }).completionYear).toBeTruthy();
    expect(validateQualification({ qualificationName: 'B', institutionName: 'U', specialisation: '', completionYear: '2101' }).completionYear).toBeTruthy();
    expect(validateQualification({ qualificationName: 'B', institutionName: 'U', specialisation: '', completionYear: '2020' })).toEqual({});
    expect(qualificationBody({ qualificationName: ' B.Ed ', institutionName: ' Univ ', specialisation: '', completionYear: '2019' })).toEqual({ qualificationName: 'B.Ed', institutionName: 'Univ', completionYear: 2019 });
  });
});

describe('teaching languages', () => {
  const l = (code: string, primary = false) => ({ languageCode: code, proficiencyLevel: 'FLUENT', isPrimary: primary });
  it('needs one primary, no blanks and no duplicates', () => {
    expect(validateLanguages([])).toBe('');
    expect(validateLanguages([l('en', true), l('hi')])).toBe('');
    expect(validateLanguages([l('en'), l('hi')])).toMatch(/primary/);
    expect(validateLanguages([l('en', true), l('hi', true)])).toMatch(/primary/);
    expect(validateLanguages([l('en', true), l('EN')])).toMatch(/once/);
    expect(validateLanguages([l('', true)])).toMatch(/Choose a language/);
  });
  it('compares lists by value', () => {
    expect(sameLanguages([l('en', true)], [l('en', true)])).toBe(true);
    expect(sameLanguages([l('en', true)], [l('en')])).toBe(false);
  });
});

describe('notifications', () => {
  it('follows only in-portal tutor paths', () => {
    expect(notificationHref({ deepLinkReference: '/tutor/assignments/pending' })).toBe('/tutor/assignments/pending');
    for (const bad of [null, '', 'https://evil.example/tutor/x', '//evil.example', '/student/dashboard', '/tutor/../admin', 'javascript:alert(1)', '/tutor//x', '/tutor/x?next=//evil', '/tutor/a\\b']) {
      expect(notificationHref({ deepLinkReference: bad })).toBeNull();
    }
  });
  it('offers tutor categories only and never lets security be switched', () => {
    expect(TUTOR_CATEGORIES).not.toContain('SECURITY');
    const rows = [{ notificationCategory: 'ASSIGNMENT', channel: 'EMAIL', enabled: true, timezone: 'UTC' }];
    expect(preferenceChanges(rows, { ASSIGNMENT: false, STUDY_PLANNER: false, SECURITY: false }, 'EMAIL', 'UTC', TUTOR_CATEGORIES)).toEqual([{ notificationCategory: 'ASSIGNMENT', channel: 'EMAIL', enabled: false, timezone: 'UTC' }]);
  });
  it('labels completion items the platform reports', () => {
    expect(completionLabel('subject_expertise')).toBe('Subjects you teach');
    expect(completionLabel('some_new_item')).toBe('Some new item');
  });
});
