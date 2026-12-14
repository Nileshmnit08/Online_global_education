import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { AuthorizationService } from './authorization.service';
import { RequirePermissions } from './decorators/authorization.decorators';
import {
  AssignRolePermissionsDto,
  AssignUserRoleDto,
  CreateRoleDto,
  UpdateRoleDto,
} from './dto/authorization.dto';
import {
  AccessProfileView,
  PermissionView,
  RoleView,
} from './entities/authorization.entities';
import { PermissionService } from './permission.service';
import { RoleService } from './role.service';

@ApiTags('Authorization & RBAC')
@ApiBearerAuth()
@Controller('api/v1/authorization')
export class AuthorizationController {
  constructor(
    private readonly roleService: RoleService,
    private readonly permissionService: PermissionService,
    private readonly authorizationService: AuthorizationService,
  ) {}

  @RequirePermissions('role.manage')
  @Get('roles')
  @ApiOperation({ summary: 'List all platform and custom roles' })
  @ApiResponse({ status: 200, type: [RoleView] })
  listRoles() {
    return this.roleService.listRoles();
  }

  // Editing what a role may do is a way to promote oneself, so it is for Super Admins only.
  @Roles('SUPER_ADMIN')
  @RequirePermissions('role.manage')
  @Post('roles')
  @ApiOperation({ summary: 'Create a custom role' })
  @ApiResponse({ status: 201, type: RoleView })
  createRole(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateRoleDto,
  ) {
    return this.roleService.createRole(user.userId, dto);
  }

  @RequirePermissions('role.manage')
  @Get('roles/:id')
  @ApiOperation({ summary: 'Get role details and assigned permissions' })
  @ApiResponse({ status: 200, type: RoleView })
  getRole(@Param('id', ParseUUIDPipe) id: string) {
    return this.roleService.getRole(id);
  }

  // Editing what a role may do is a way to promote oneself, so it is for Super Admins only.
  @Roles('SUPER_ADMIN')
  @RequirePermissions('role.manage')
  @Put('roles/:id')
  @ApiOperation({ summary: 'Update role metadata or status' })
  @ApiResponse({ status: 200, type: RoleView })
  updateRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.roleService.updateRole(user.userId, id, dto);
  }

  // Editing what a role may do is a way to promote oneself, so it is for Super Admins only.
  @Roles('SUPER_ADMIN')
  @RequirePermissions('role.manage')
  @Delete('roles/:id')
  @ApiOperation({ summary: 'Deactivate a custom role' })
  deactivateRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.roleService.deactivateCustomRole(user.userId, id);
  }

  @RequirePermissions('role.manage')
  @Get('permissions')
  @ApiOperation({ summary: 'List full permission catalogue' })
  @ApiResponse({ status: 200, type: [PermissionView] })
  listPermissions() {
    return this.permissionService.listAllPermissions();
  }

  // Editing what a role may do is a way to promote oneself, so it is for Super Admins only.
  @Roles('SUPER_ADMIN')
  @RequirePermissions('role.manage')
  @Put('roles/:id/permissions')
  @ApiOperation({ summary: 'Assign permissions to a role' })
  assignPermissions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRolePermissionsDto,
  ) {
    return this.roleService.assignPermissions(user.userId, id, dto);
  }

  @RequirePermissions('user.manage')
  @Get('users/:id/roles')
  @ApiOperation({ summary: 'Get all role assignments for a user' })
  getUserRoles(@Param('id', ParseUUIDPipe) userId: string) {
    return this.authorizationService.getUserRoles(userId);
  }

  @RequirePermissions('user.manage')
  @Post('users/:id/roles')
  @ApiOperation({ summary: 'Assign a role to a user with optional scope and expiry' })
  assignUserRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) userId: string,
    @Body() dto: AssignUserRoleDto,
  ) {
    return this.authorizationService.assignUserRole(actor, userId, dto);
  }

  @RequirePermissions('user.manage')
  @Delete('users/:id/roles/:roleId')
  @ApiOperation({ summary: 'Revoke a role assignment from a user' })
  revokeUserRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) userId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.authorizationService.revokeUserRole(actor, userId, roleId);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get current user active roles, context, and effective permissions' })
  @ApiResponse({ status: 200, type: AccessProfileView })
  getMyAccessProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-active-role') activeRole?: string,
  ) {
    return this.authorizationService.getMyAccessProfile(user, activeRole ?? null);
  }

  @RequirePermissions('audit.view')
  @Get('audit-logs')
  @ApiOperation({ summary: 'View authorization audit records' })
  listAuditLogs() {
    return this.authorizationService.listAuditLogs();
  }
}
