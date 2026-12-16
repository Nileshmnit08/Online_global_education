import { ForbiddenException } from '@nestjs/common';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { REQUIRED_PERMISSIONS_KEY } from '../../authorization/decorators/authorization.decorators';
import { AccountAdminService } from '../../account-admin/account-admin.service';
import { AdminSettingsController } from '../admin-settings.controller';
import { AdminSettingsService } from '../admin-settings.service';

function makePrismaMock() {
  return {
    user: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn(),
    },
    role: {
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    permission: {
      count: jest.fn().mockResolvedValue(0),
    },
    userSession: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    authorizationAuditLog: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    academicYear: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    educationLevel: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    subject: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

function makeConfigMock() {
  return {
    get: jest.fn((_key: string, def?: unknown) => def),
  };
}

describe('AdminSettingsService, Controller & Last Super Admin Protection', () => {
  it('enforces RBAC roles and permissions on AdminSettingsController', () => {
    const classRoles = Reflect.getMetadata(ROLES_KEY, AdminSettingsController);
    const classPerms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AdminSettingsController);
    const adminPerms = Reflect.getMetadata(
      REQUIRED_PERMISSIONS_KEY,
      AdminSettingsController.prototype.listAdministrators,
    );
    const auditPerms = Reflect.getMetadata(
      REQUIRED_PERMISSIONS_KEY,
      AdminSettingsController.prototype.listAuditLogs,
    );

    expect(classRoles).toEqual(['SUPER_ADMIN', 'PLATFORM_ADMIN']);
    expect(classPerms).toEqual(['settings.manage']);
    expect(adminPerms).toEqual(['user.manage']);
    expect(auditPerms).toEqual(['audit.view']);
  });

  it('getSecuritySettings never selects refreshTokenHash or secrets', async () => {
    const prisma = makePrismaMock();
    const service = new AdminSettingsService(prisma as never, makeConfigMock() as never);
    const sec = await service.getSecuritySettings();

    const selectArg = prisma.userSession.findMany.mock.calls[0][0].select;
    expect(selectArg.refreshTokenHash).toBeUndefined();
    expect(sec.policy.passwordHashing).toBe('Argon2id');
  });

  it('listAuditLogs returns immutable flag on audit records', async () => {
    const prisma = makePrismaMock();
    prisma.authorizationAuditLog.count.mockResolvedValue(1);
    prisma.authorizationAuditLog.findMany.mockResolvedValue([
      {
        id: 'log-1',
        createdAt: new Date(),
        actorUserId: 'admin-1',
        actorUser: { id: 'admin-1', email: 'super@example.com' },
        targetUserId: 'u-1',
        action: 'ROLE_PERMISSIONS_UPDATED',
        resourceType: 'ROLE',
        resourceId: 'r-1',
        oldValue: {},
        newValue: {},
      },
    ]);

    const service = new AdminSettingsService(prisma as never, makeConfigMock() as never);
    const res = await service.listAuditLogs({ page: 1, pageSize: 25 });

    expect(res.items[0].immutable).toBe(true);
    expect(res.items[0].actorEmail).toBe('super@example.com');
  });

  it('AccountAdminService prevents self-escalation and suspending the last active SUPER_ADMIN', async () => {
    const prisma = makePrismaMock();
    const accountAdmin = new AccountAdminService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const actor = { userId: 'super-1', roles: ['SUPER_ADMIN'] } as never;

    // Self-role change blocked
    await expect(accountAdmin.changeRole(actor, 'super-1', 'OPERATIONS_ADMIN')).rejects.toThrow(
      ForbiddenException,
    );

    // Last active SUPER_ADMIN suspension blocked
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'super-2',
        passwordHash: 'hash',
        accountStatus: 'ACTIVE',
        userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'SUPER_ADMIN', isActive: true } }],
      },
    ]);
    prisma.user.count.mockResolvedValue(0);

    await expect(
      accountAdmin.bulkUpdateStatus(actor, { userIds: ['super-2'], status: 'SUSPENDED' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
