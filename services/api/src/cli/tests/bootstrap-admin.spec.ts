import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { BootstrapRefused, bootstrapAdmin, describeTarget, generateStrongAdminPassword, validateAdminInput } from '../bootstrap-admin';

const PASSWORD = 'Unit-Test-Passw0rd';

function fakePrisma(state: { admins?: number; existingEmail?: boolean; role?: boolean } = {}) {
  const tx = {
    $executeRaw: jest.fn(),
    role: { findFirst: jest.fn().mockResolvedValue(state.role === false ? null : { id: 'role-1' }) },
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

describe('first administrator provisioning', () => {
  it('creates one SUPER_ADMIN with an argon2id hash, never the password itself', async () => {
    const { prisma, tx } = fakePrisma();
    await expect(bootstrapAdmin(prisma, 'Owner@Example.test', PASSWORD)).resolves.toEqual({ userId: 'new-admin' });

    const data = tx.user.create.mock.calls[0][0].data;
    expect(data.normalizedEmail).toBe('owner@example.test');
    expect(data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await argon2.verify(data.passwordHash, PASSWORD)).toBe(true);
    expect(JSON.stringify(data)).not.toContain(PASSWORD);
    expect(tx.userRole.create).toHaveBeenCalledWith({ data: { userId: 'new-admin', roleId: 'role-1' } });
  });

  it.each([
    ['an administrator already exists', { admins: 1 }, /already exists/],
    ['the email belongs to an existing account', { existingEmail: true }, /never promoted/],
    ['the role has not been seeded', { role: false }, /migrations/],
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

  it('generates a cryptographically strong >=20-char password passing validation', () => {
    const p1 = generateStrongAdminPassword();
    const p2 = generateStrongAdminPassword();
    expect(p1.length).toBeGreaterThanOrEqual(20);
    expect(p1).not.toBe(p2);
    expect(/[A-Z]/.test(p1) && /[a-z]/.test(p1) && /\d/.test(p1) && /[^A-Za-z0-9]/.test(p1)).toBe(true);
    expect(validateAdminInput('nileshmnit08@gmail.com', p1)).toBe('nileshmnit08@gmail.com');
  });
});
