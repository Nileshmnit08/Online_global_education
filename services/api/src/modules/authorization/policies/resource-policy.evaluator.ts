import { ForbiddenException, Injectable } from '@nestjs/common';
import { PolicyRuleName } from '../decorators/authorization.decorators';
import { ResourceAccessRequest } from '../interfaces/authorization.interfaces';

@Injectable()
export class ResourcePolicyEvaluator {
  evaluate(rule: PolicyRuleName, ctx: ResourceAccessRequest): void {
    // SUPER_ADMIN / PLATFORM_ADMIN bypasses only where platform-wide access applies
    const isPlatformAdmin =
      ctx.roles.includes('SUPER_ADMIN') || ctx.roles.includes('PLATFORM_ADMIN');

    switch (rule) {
      case 'SELF_OR_ADMIN': {
        if (
          !isPlatformAdmin &&
          !ctx.permissions.includes('user.manage') &&
          ctx.targetOwnerUserId &&
          ctx.targetOwnerUserId !== ctx.userId
        ) {
          throw new ForbiddenException('Access denied: resource belongs to another user');
        }
        return;
      }

      case 'INSTITUTION_SCOPED': {
        if (isPlatformAdmin) return;
        if (
          ctx.targetInstitutionId &&
          ctx.actorInstitutionId !== ctx.targetInstitutionId
        ) {
          throw new ForbiddenException(
            'Access denied: cross-institution access is prohibited',
          );
        }
        return;
      }

      case 'PARENT_LINKED_CHILD': {
        if (isPlatformAdmin) return;
        if (
          ctx.targetStudentId &&
          !(ctx.linkedStudentIds ?? []).includes(ctx.targetStudentId)
        ) {
          throw new ForbiddenException(
            'Access denied: student is not linked to this parent/guardian',
          );
        }
        return;
      }

      case 'TUTOR_ASSIGNED_STUDENT': {
        if (isPlatformAdmin) return;
        if (
          ctx.targetStudentId &&
          !(ctx.assignedStudentIds ?? []).includes(ctx.targetStudentId)
        ) {
          throw new ForbiddenException(
            'Access denied: student is not assigned to this tutor',
          );
        }
        return;
      }
    }
  }
}
