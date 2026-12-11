import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { PolicyRuleName, REQUIRED_POLICY_KEY } from './decorators/authorization.decorators';
import { ResourcePolicyEvaluator } from './policies/resource-policy.evaluator';

@Injectable()
export class PolicyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly evaluator: ResourcePolicyEvaluator,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const policy = this.reflector.getAllAndOverride<PolicyRuleName>(REQUIRED_POLICY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!policy) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    this.evaluator.evaluate(policy, {
      userId: user.userId,
      roles: user.roles,
      permissions: (request.effectivePermissions as string[]) ?? [],
      activeRoleKey: (request.headers['x-active-role'] as string) ?? null,
      actorInstitutionId: (request.headers['x-institution-id'] as string) ?? null,
      targetInstitutionId:
        (request.params?.institutionId as string) ??
        (request.body?.institutionId as string) ??
        null,
      targetOwnerUserId: (request.params?.id as string) ?? null,
      targetStudentId: (request.params?.studentId as string) ?? null,
    });

    return true;
  }
}
