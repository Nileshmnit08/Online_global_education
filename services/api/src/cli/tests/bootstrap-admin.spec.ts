import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { ADMIN_ROLE_DEFAULT_PERMISSIONS } from '../../modules/authorization/admin-roles';
import { BootstrapRefused, bootstrapAdmin, describeTarget, validateAdminInput } from '../bootstrap-admin';

const PASSWORD = 'Unit-Test-Passw0rd';

const ALL_PLATFORM_ADMIN_ROLE_PERMS = ADMIN_ROLE_DEFAULT_PERMISSIONS.PLATFORM_ADMIN.map((code) => ({
  permission: { code },
}));

function fakePrisma(
  state: {
    admins?: number;
    existingEmail?: boolean;
    role?: boolean;
    roleActive?: boolean;
    permissions?: { permission: { code: string } }[];
  } = {},
) {
  const roleObj =
    state.role === false
      ? null
      : {
          id: 'role-platform-admin',
          code: 'PLATFORM_ADMIN',
          isActive: state.roleActive ?? true,
          rolePermissions: state.permissions ?? ALL_PLATFORM_ADMIN_ROLE_PERMS,
        };
  const tx = {
    $executeRaw: jest.fn(),
    role: { findFirst: jest.fn().mockResolvedValue(roleObj) },
    userRole: { count: jest.fn().mockResolvedValue(state.admins ?? 0), create: jest.fn() },
    user: {
      findFirst: jest.fn().mockResolvedValue(state.existingEmail ? { id: 'someone' } : null),
      create: jest.fn().mockResolvedValue({ id: 'new-admin' }),
    },
    authenticationEvent: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn((work: (t: typeof tx) => unknown) => work(tx)) };
  return { prisma: prisma as unknown as PrismaClient, tx };
}

describe('first PLATFORM_ADMIN provisioning', () => {
  it('creates one PLATFORM_ADMIN with an argon2id hash, never SUPER_ADMIN and never the password itself', async () => {
    const { prisma, tx } = fakePrisma();
    await expect(bootstrapAdmin(prisma, 'Owner@Example.test', PASSWORD)).resolves.toEqual({ userId: 'new-admin' });

    expect(tx.role.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { code: 'PLATFORM_ADMIN' } }),
    );
    const data = tx.user.create.mock.calls[0][0].data;
    expect(data.normalizedEmail).toBe('owner@example.test');
    expect(data.accountStatus).toBe('ACTIVE');
    expect(data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await argon2.verify(data.passwordHash, PASSWORD)).toBe(true);
    expect(JSON.stringify(data)).not.toContain(PASSWORD);
    expect(tx.userRole.create).toHaveBeenCalledWith({
      data: { userId: 'new-admin', roleId: 'role-platform-admin' },
    });
  });

  it.each([
    ['an administrator already exists', { admins: 1 }, /already exists/],
    ['the email belongs to an existing account', { existingEmail: true }, /never promoted/],
    ['the PLATFORM_ADMIN role has not been seeded', { role: false }, /missing or inactive/],
    ['the PLATFORM_ADMIN role is inactive', { roleActive: false }, /missing or inactive/],
    ['role_permissions is empty for PLATFORM_ADMIN', { permissions: [] }, /authorization configuration is incomplete/],
    [
      'role_permissions is missing required PLATFORM_ADMIN permissions',
      { permissions: [{ permission: { code: 'dashboard.view' } }] },
      /authorization configuration is incomplete/,
    ],
  ])('refuses when %s', async (_name, state, message) => {
    const { prisma, tx } = fakePrisma(state);
    await expect(bootstrapAdmin(prisma, 'owner@example.test', PASSWORD)).rejects.toThrow(message);
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.userRole.create).not.toHaveBeenCalled();
  });

  it.each([
    ['not-an-email', PASSWORD],
    ['owner@example.test', 'Short1a'],
    ['owner@example.test', 'alllowercase-and-long'],
  ])('rejects invalid input (%s)', (email, password) => {
    expect(() => validateAdminInput(email, password)).toThrow(BootstrapRefused);
  });

  it('shows the target database without its credentials', () => {
    const target = describeTarget('postgresql://db_user:s3cret@db.example.test:6543/postgres?sslmode=require');
    expect(target).toBe('db.example.test:6543/postgres');
    expect(target).not.toContain('s3cret');
  });
});
