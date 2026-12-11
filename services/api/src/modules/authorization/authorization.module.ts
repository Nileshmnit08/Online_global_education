import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuthorizationController } from './authorization.controller';
import { AuthorizationRepository } from './authorization.repository';
import { AuthorizationService } from './authorization.service';
import { AUTHORIZATION_REPOSITORY } from './interfaces/authorization.interfaces';
import { PermissionGuard } from './permission.guard';
import { PermissionService } from './permission.service';
import { PolicyGuard } from './policy.guard';
import { ResourcePolicyEvaluator } from './policies/resource-policy.evaluator';
import { RoleGuard } from './role.guard';
import { RoleService } from './role.service';

@Module({
  controllers: [AuthorizationController],
  providers: [
    PrismaService,
    PermissionService,
    RoleService,
    AuthorizationService,
    ResourcePolicyEvaluator,
    PermissionGuard,
    RoleGuard,
    PolicyGuard,
    {
      provide: AUTHORIZATION_REPOSITORY,
      useClass: AuthorizationRepository,
    },
  ],
  exports: [
    PermissionService,
    RoleService,
    AuthorizationService,
    ResourcePolicyEvaluator,
    PermissionGuard,
    RoleGuard,
    PolicyGuard,
    AUTHORIZATION_REPOSITORY,
  ],
})
export class AuthorizationModule {}
