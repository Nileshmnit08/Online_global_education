import { describe, expect, it } from 'vitest';
import { assignableRoles, deliveryMessage, fullName, GROUPS, mayManage, roleLabel } from '@/lib/accounts';

describe('admin account rules', () => {
  it('offers administrator roles to a super administrator only', () => {
    expect(assignableRoles(['SUPER_ADMIN'])).toEqual(
      expect.arrayContaining(['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN']),
    );
    expect(assignableRoles(['PLATFORM_ADMIN']).sort()).toEqual(['PARENT', 'STUDENT', 'TUTOR']);
    expect(assignableRoles(['OPERATIONS_ADMIN']).sort()).toEqual(['PARENT', 'STUDENT', 'TUTOR']);
  });

  it('includes Parents group in user management filters', () => {
    expect(GROUPS.some(([id]) => id === 'parents')).toBe(true);
  });

  it('lets other administrators manage only students, parents and tutors', () => {
    expect(mayManage(['PLATFORM_ADMIN'], ['STUDENT', 'TUTOR'])).toBe(true);
    expect(mayManage(['PLATFORM_ADMIN'], ['SUPER_ADMIN'])).toBe(false);
    expect(mayManage(['PLATFORM_ADMIN'], ['STUDENT', 'PLATFORM_ADMIN'])).toBe(false);
    expect(mayManage(['SUPER_ADMIN'], ['SUPER_ADMIN'])).toBe(true);
  });

  it('never reports an email as sent when delivery is not configured', () => {
    expect(deliveryMessage('NOT_CONFIGURED', 'invitation')).toMatchObject({ ok: false, text: expect.stringContaining('no invitation email was sent') });
    expect(deliveryMessage('FAILED', 'password reset').ok).toBe(false);
    expect(deliveryMessage('SENT', 'invitation').ok).toBe(true);
  });

  it('names an account by what it has', () => {
    expect(fullName({ firstName: 'Asha', lastName: 'Rao', email: 'a@example.test', mobileNumber: null })).toBe('Asha Rao');
    expect(fullName({ firstName: null, lastName: null, email: 'a@example.test', mobileNumber: null })).toBe('a@example.test');
    expect(roleLabel('PLATFORM_ADMIN')).toBe('Admin');
  });
});
