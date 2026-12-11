import { ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { AuthorizationService } from '../authorization.service';
import { PermissionService } from '../permission.service';
import { ResourcePolicyEvaluator } from '../policies/resource-policy.evaluator';
import { RoleService } from '../role.service';
import { InMemoryAuthorizationRepository } from './in-memory-authorization.repository';

describe('AuthorizationModule (Unit & Security Policy Tests)', () => {
  let repo: InMemoryAuthorizationRepository;
  let permissionService: PermissionService;
  let roleService: RoleService;
  let authzService: AuthorizationService;
  let evaluator: ResourcePolicyEvaluator;

  const superAdmin: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['SUPER_ADMIN'],
    email: 'super@example.com',
    mobileNumber: null,
  };

  beforeEach(() => {
    repo = new InMemoryAuthorizationRepository();
    permissionService = new PermissionService(repo);
    roleService = new RoleService(repo, permissionService);
    authzService = new AuthorizationService(repo, permissionService);
    evaluator = new ResourcePolicyEvaluator();
  });

  it('creates custom role, assigns permissions, invalidates cache, and records audit log', async () => {
    const customRole = await roleService.createRole(superAdmin.userId, {
      roleKey: 'REGIONAL_LEAD',
      roleName: 'Regional Lead',
      scopeType: 'PLATFORM',
    });

    await roleService.assignPermissions(superAdmin.userId, customRole.id, {
      permissionKeys: ['student.view', 'course.view'],
    });

    const userId = randomUUID();
    await authzService.assignUserRole(superAdmin, userId, {
      roleId: customRole.id,
      scopeType: 'PLATFORM',
    });

    const perms1 = await permissionService.getEffectivePermissions(userId);
    expect(perms1.sort()).toEqual(['course.view', 'student.view']);

    // Update role permissions -> cache must invalidate immediately
    await roleService.assignPermissions(superAdmin.userId, customRole.id, {
      permissionKeys: ['student.view'],
    });
    const perms2 = await permissionService.getEffectivePermissions(userId);
    expect(perms2).toEqual(['student.view']);
    expect(repo.auditLogs.length).toBeGreaterThanOrEqual(3);
  });

  it('prevents SUPER_ADMIN deactivation, system role deletion, and self-promotion', async () => {
    const superRole = (await repo.findRoleByKey('SUPER_ADMIN'))!;
    const studentRole = (await repo.findRoleByKey('STUDENT'))!;

    await expect(
      roleService.updateRole(superAdmin.userId, superRole.id, { isActive: false }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      roleService.deactivateCustomRole(superAdmin.userId, studentRole.id),
    ).rejects.toThrow(ForbiddenException);

    const normalUser: AuthenticatedUser = {
      userId: randomUUID(),
      sessionId: randomUUID(),
      roles: ['STUDENT'],
      email: 'stu@example.com',
      mobileNumber: null,
    };

    await expect(
      authzService.assignUserRole(normalUser, normalUser.userId, {
        roleId: superRole.id,
        scopeType: 'PLATFORM',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('enforces multi-role context switching without leaking unassigned permissions', async () => {
    const parentRole = (await repo.findRoleByKey('PARENT'))!;
    const tutorRole = (await repo.findRoleByKey('TUTOR'))!;
    await roleService.assignPermissions(superAdmin.userId, parentRole.id, {
      permissionKeys: ['student.view'],
    });
    await roleService.assignPermissions(superAdmin.userId, tutorRole.id, {
      permissionKeys: ['course.create'],
    });

    const multiUserId = randomUUID();
    await authzService.assignUserRole(superAdmin, multiUserId, {
      roleId: parentRole.id,
      scopeType: 'PLATFORM',
    });
    await authzService.assignUserRole(superAdmin, multiUserId, {
      roleId: tutorRole.id,
      scopeType: 'PLATFORM',
    });

    const multiAuth: AuthenticatedUser = {
      userId: multiUserId,
      sessionId: randomUUID(),
      roles: ['PARENT', 'TUTOR'],
      email: 'multi@example.com',
      mobileNumber: null,
    };

    const parentCtx = await authzService.getMyAccessProfile(multiAuth, 'PARENT');
    expect(parentCtx.permissions).toEqual(['student.view']);

    const tutorCtx = await authzService.getMyAccessProfile(multiAuth, 'TUTOR');
    expect(tutorCtx.permissions).toEqual(['course.create']);

    await expect(authzService.getMyAccessProfile(multiAuth, 'SUPER_ADMIN')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('enforces Level 2/3 ABAC resource policies (parent, tutor, student, institution)', () => {
    expect(() =>
      evaluator.evaluate('PARENT_LINKED_CHILD', {
        userId: 'p1',
        roles: ['PARENT'],
        permissions: ['student.view'],
        linkedStudentIds: ['s1'],
        targetStudentId: 's2',
      }),
    ).toThrow(ForbiddenException);

    expect(() =>
      evaluator.evaluate('TUTOR_ASSIGNED_STUDENT', {
        userId: 't1',
        roles: ['TUTOR'],
        permissions: ['student.view'],
        assignedStudentIds: ['s1'],
        targetStudentId: 's2',
      }),
    ).toThrow(ForbiddenException);

    expect(() =>
      evaluator.evaluate('INSTITUTION_SCOPED', {
        userId: 'ia1',
        roles: ['INSTITUTION_ADMIN'],
        permissions: ['user.manage'],
        actorInstitutionId: 'inst-a',
        targetInstitutionId: 'inst-b',
      }),
    ).toThrow(ForbiddenException);
  });
});
