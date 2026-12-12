import { describe, expect, it } from 'vitest';
import { canAccess, homeFor, safeNext } from '@/lib/access';
import { NAV } from '@/lib/nav';
import { loginSchema, registerSchema, splitName } from '@/lib/validation';

const valid = {
  role: 'STUDENT',
  fullName: 'Test Person',
  email: 'person@example.com',
  mobileNumber: '',
  password: 'longenough1',
  confirmPassword: 'longenough1',
  consent: true,
};
const failedFields = (value: object) => {
  const result = registerSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.path[0]);
};

describe('login form', () => {
  it('accepts an email or a mobile number', () => {
    expect(loginSchema.safeParse({ identifier: 'a@b.co', password: 'x' }).success).toBe(true);
    expect(loginSchema.safeParse({ identifier: '+91 98765 43210', password: 'x' }).success).toBe(true);
  });
  it('requires both fields', () => {
    expect(loginSchema.safeParse({ identifier: '', password: '' }).success).toBe(false);
  });
});

describe('registration form', () => {
  it('accepts a complete form', () => expect(failedFields(valid)).toEqual([]));
  it.each([
    ['fullName', { fullName: ' ' }],
    ['email', { email: 'nope' }],
    ['mobileNumber', { mobileNumber: 'abc' }],
    ['password', { password: 'short', confirmPassword: 'short' }],
    ['confirmPassword', { confirmPassword: 'different1' }],
    ['consent', { consent: false }],
    ['role', { role: 'SUPER_ADMIN' }],
  ])('rejects a bad %s', (field, patch) => {
    expect(failedFields({ ...valid, ...patch })).toContain(field);
  });
  it('splits a full name for the profile endpoint', () => {
    expect(splitName(' Ada Byron King ')).toEqual({ firstName: 'Ada', lastName: 'Byron King', displayName: 'Ada Byron King' });
    expect(splitName('Ada').lastName).toBeUndefined();
  });
});

describe('role access', () => {
  it('allows only matching portals', () => {
    expect(canAccess('student', ['STUDENT'])).toBe(true);
    expect(canAccess('admin', ['STUDENT'])).toBe(false);
    expect(canAccess('student', ['PARENT'])).toBe(false);
    expect(canAccess('admin', ['PLATFORM_ADMIN'])).toBe(true);
  });
  it('sends each role to its own dashboard', () => {
    expect(homeFor(['STUDENT'])).toBe('/student/dashboard');
    expect(homeFor(['TUTOR'])).toBe('/tutor/dashboard');
    expect(homeFor(['PARENT'])).toBe('/parent/dashboard');
    expect(homeFor(['SUPER_ADMIN'])).toBe('/admin/dashboard');
    expect(homeFor(['SUPPORT_AGENT'])).toBe('/no-portal');
  });
  it('ignores unsafe or forbidden redirect targets', () => {
    const home = '/student/dashboard';
    for (const next of [null, 'https://evil.example', '//evil.example', '/admin/users', '/student/../admin/users']) {
      expect(safeNext(next, ['STUDENT'])).toBe(home);
    }
    expect(safeNext('/student/courses', ['STUDENT'])).toBe('/student/courses');
  });
  it('gives every portal a dashboard and settings entry', () => {
    for (const entries of Object.values(NAV)) {
      const slugs = entries.map((e) => e.slug);
      expect(slugs).toContain('dashboard');
      expect(slugs.includes('settings') || slugs.includes('profile')).toBe(true); // the tutor portal reaches settings from Profile & Settings
    }
  });
});
