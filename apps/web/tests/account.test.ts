import { describe, expect, it } from 'vitest';
import {
  categoryLabel, channelEnabled, dateOnly, filterNotifications, initials, preferenceChanges, profilePatch, profileValues, sameProfile,
  SWITCHABLE, unclearable, unreadCount, validatePhotoFile, validateProfile, type AccountProfile, type AppNotification, type PreferenceRow, type ProfileValues,
} from '@/lib/account';

const NOW = new Date('2026-06-15T12:00:00Z');
const base: ProfileValues = { firstName: 'Ananya', lastName: 'Rao', dateOfBirth: '2009-04-12', countryCode: 'IN', city: 'Pune', timezone: 'Asia/Kolkata', preferredLanguage: 'en' };

describe('profile validation', () => {
  it('accepts a complete, valid profile', () => {
    expect(validateProfile(base, NOW, ['Asia/Kolkata', 'UTC'])).toEqual({});
  });
  it('requires a first name even though the API would accept an empty one', () => {
    expect(validateProfile({ ...base, firstName: '   ' }, NOW).firstName).toMatch(/first name/);
  });
  it('rejects over-long values using the API’s own limits', () => {
    const e = validateProfile({ ...base, firstName: 'a'.repeat(101), lastName: 'b'.repeat(101), city: 'c'.repeat(121) }, NOW);
    expect([!!e.firstName, !!e.lastName, !!e.city]).toEqual([true, true, true]);
  });
  it('rejects a birth date that is in the future, does not exist, or is implausible', () => {
    expect(validateProfile({ ...base, dateOfBirth: '2026-06-16' }, NOW).dateOfBirth).toMatch(/future/);
    expect(validateProfile({ ...base, dateOfBirth: '2026-06-15' }, NOW).dateOfBirth).toBeUndefined(); // today is allowed
    expect(validateProfile({ ...base, dateOfBirth: '2009-02-31' }, NOW).dateOfBirth).toMatch(/valid/);
    expect(validateProfile({ ...base, dateOfBirth: 'yesterday' }, NOW).dateOfBirth).toMatch(/valid/);
    expect(validateProfile({ ...base, dateOfBirth: '1850-01-01' }, NOW).dateOfBirth).toMatch(/valid/);
  });
  it('checks the country code format and that the time zone is a real one', () => {
    expect(validateProfile({ ...base, countryCode: 'India' }, NOW).countryCode).toMatch(/two-letter/);
    expect(validateProfile({ ...base, countryCode: 'in' }, NOW).countryCode).toBeUndefined();
    expect(validateProfile({ ...base, timezone: 'Not/AZone' }, NOW, ['Asia/Kolkata']).timezone).toMatch(/list/);
  });
  it('allows optional fields to be empty', () => {
    expect(validateProfile({ ...base, lastName: '', dateOfBirth: '', countryCode: '', city: '', timezone: '', preferredLanguage: '' }, NOW)).toEqual({});
  });
});

describe('what is sent to the API', () => {
  it('sends only changed fields, trimmed, with the country code in capitals', () => {
    expect(profilePatch({ ...base, city: '  Mumbai ', countryCode: 'in', firstName: 'Ananya' }, base)).toEqual({ city: 'Mumbai' });
    expect(profilePatch({ ...base, countryCode: 'gb' }, base)).toEqual({ countryCode: 'GB' });
    expect(profilePatch(base, base)).toEqual({});
  });
  it('never sends a blank for a field the student cleared, because the API cannot clear a value', () => {
    const next = { ...base, city: '', lastName: '' };
    expect(profilePatch(next, base)).toEqual({});
    expect(unclearable(next, base).sort()).toEqual(['city', 'lastName']);
  });
  it('only ever contains the fields of the student profile endpoint', () => {
    const allowed = ['firstName', 'lastName', 'dateOfBirth', 'countryCode', 'city', 'timezone', 'preferredLanguage'];
    expect(Object.keys(profilePatch({ firstName: 'X', lastName: 'Y', dateOfBirth: '2000-01-01', countryCode: 'US', city: 'Z', timezone: 'UTC', preferredLanguage: 'hi' }, { ...base, firstName: '', lastName: '', dateOfBirth: '', countryCode: '', city: '', timezone: '', preferredLanguage: '' })).every((k) => allowed.includes(k))).toBe(true);
  });
  it('compares forms ignoring surrounding spaces', () => {
    expect(sameProfile({ ...base, city: ' Pune ' }, base)).toBe(true);
    expect(sameProfile({ ...base, city: 'Pune 2' }, base)).toBe(false);
  });
  it('prefills from the account and keeps a birth date on its own day', () => {
    const account = { commonProfile: { firstName: 'A', lastName: null, dateOfBirth: '2009-04-12T00:00:00.000Z', countryCode: null, city: null, timezone: null, preferredLanguage: null } } as unknown as AccountProfile;
    expect(profileValues(account)).toEqual({ firstName: 'A', lastName: '', dateOfBirth: '2009-04-12', countryCode: '', city: '', timezone: '', preferredLanguage: '' });
    expect(dateOnly('2009-04-12T00:00:00.000Z')).toBe('2009-04-12');
    expect(dateOnly(null)).toBe('');
  });
  it('builds initials', () => {
    expect([initials('Demo Student'), initials('  single '), initials('')]).toEqual(['DS', 'S', '?']);
  });
});

describe('profile photo file checks', () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });
  it('accepts JPEG, PNG and WebP whose extension matches', () => {
    expect(validatePhotoFile(file('a.jpg', 'image/jpeg'))).toBeNull();
    expect(validatePhotoFile(file('a.JPEG', 'image/jpeg'))).toBeNull();
    expect(validatePhotoFile(file('a.png', 'image/png'))).toBeNull();
    expect(validatePhotoFile(file('a.webp', 'image/webp'))).toBeNull();
  });
  it('rejects other types, a mismatching extension, empty files and files over 5 MB', () => {
    expect(validatePhotoFile(file('a.gif', 'image/gif'))).toMatch(/JPEG, PNG or WebP/);
    expect(validatePhotoFile(file('a.pdf', 'application/pdf'))).toMatch(/JPEG, PNG or WebP/);
    expect(validatePhotoFile(file('a.png', 'image/jpeg'))).toMatch(/ends in \.png/);
    expect(validatePhotoFile(file('noextension', 'image/png'))).toMatch(/matching/);
    expect(validatePhotoFile(file('a.png', 'image/png', 0))).toMatch(/empty/);
    expect(validatePhotoFile(file('a.png', 'image/png', 5 * 1024 * 1024 + 1))).toMatch(/5 MB/);
    expect(validatePhotoFile(file('a.png', 'image/png', 5 * 1024 * 1024))).toBeNull();
  });
});

describe('notification list rules', () => {
  const n = (id: string, category: string, readAt: string | null): AppNotification => ({ id, category, title: id, message: '', priority: 'MEDIUM', readAt, createdAt: '2026-06-01T00:00:00Z', deepLinkType: null, deepLinkReference: null });
  const list = [n('1', 'ASSIGNMENT', null), n('2', 'TUTOR', '2026-06-02T00:00:00Z'), n('3', 'ASSIGNMENT', '2026-06-03T00:00:00Z'), n('4', 'SYSTEM', null)];
  it('counts unread', () => expect(unreadCount(list)).toBe(2));
  it('filters by category and by read state, separately and together', () => {
    expect(filterNotifications(list, 'ASSIGNMENT', 'all').map((x) => x.id)).toEqual(['1', '3']);
    expect(filterNotifications(list, '', 'unread').map((x) => x.id)).toEqual(['1', '4']);
    expect(filterNotifications(list, '', 'read').map((x) => x.id)).toEqual(['2', '3']);
    expect(filterNotifications(list, 'ASSIGNMENT', 'unread').map((x) => x.id)).toEqual(['1']);
    expect(filterNotifications(list, 'LIVE_CLASS', 'all')).toEqual([]);
  });
  it('keeps a category the API sent that this list does not know, and labels it readably', () => {
    expect(filterNotifications(list, 'SYSTEM', 'all').map((x) => x.id)).toEqual(['4']);
    expect(categoryLabel('SYSTEM')).toBe('System');
    expect(categoryLabel('LIVE_CLASS')).toBe('Live classes');
    expect(categoryLabel('NEW_THING')).toBe('New thing');
  });
});

describe('notification preferences', () => {
  const rows: PreferenceRow[] = [{ notificationCategory: 'ASSIGNMENT', channel: 'EMAIL', enabled: false, timezone: 'UTC' }];
  it('treats a missing row as enabled, as the API does when it sends', () => {
    expect(channelEnabled(rows, 'ASSIGNMENT', 'EMAIL')).toBe(false);
    expect(channelEnabled(rows, 'EXAMINATION', 'EMAIL')).toBe(true);
    expect(channelEnabled([], 'ASSIGNMENT', 'PUSH')).toBe(true);
  });
  it('never offers the mandatory security category', () => {
    expect(SWITCHABLE).not.toContain('SECURITY');
    expect(preferenceChanges([], { SECURITY: false } as Record<string, boolean>, 'EMAIL', 'UTC')).toEqual([]);
  });
  it('sends only what changed', () => {
    const wanted = Object.fromEntries(SWITCHABLE.map((c) => [c, channelEnabled(rows, c, 'EMAIL')]));
    expect(preferenceChanges(rows, wanted, 'EMAIL', 'Asia/Kolkata')).toEqual([]);
    expect(preferenceChanges(rows, { ...wanted, ASSIGNMENT: true, EXAMINATION: false }, 'EMAIL', 'Asia/Kolkata')).toEqual([
      { notificationCategory: 'ASSIGNMENT', channel: 'EMAIL', enabled: true, timezone: 'Asia/Kolkata' },
      { notificationCategory: 'EXAMINATION', channel: 'EMAIL', enabled: false, timezone: 'Asia/Kolkata' },
    ]);
  });
});
