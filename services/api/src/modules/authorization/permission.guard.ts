import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { REQUIRED_PERMISSIONS_KEY } from './decorators/authorization.decorators';
import { PermissionService } from './permission.service';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionService: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    if (user.roles.includes('SUPER_ADMIN')) {
      request.effectivePermissions = ['*'];
      return true;
    }

    const activeRoleHeader = request.headers['x-active-role'] as string | undefined;
    if (activeRoleHeader && !user.roles.includes(activeRoleHeader)) {
      throw new ForbiddenException('Requested active role context is not assigned to user');
    }

    const effective = await this.permissionService.getEffectivePermissions(
      user.userId,
      activeRoleHeader ?? null,
    );
    request.effectivePermissions = effective;

    const hasAll = requiredPermissions.every((perm) => effective.includes(perm));
    if (!hasAll) {
      throw new ForbiddenException('Missing required permissions');
    }

    return true;
  }
}
