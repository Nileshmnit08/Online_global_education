import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { SearchUsersQueryDto } from '../users/dto/users.dto';
import { BulkAccountStatusDto, ChangeRoleDto, CreateAccountDto, UpdateAccountDto } from './account-admin.dto';
import { AccountAdminService } from './account-admin.service';

const SENDS_MAIL = { default: { limit: 10, ttl: 60000 } };

/** Sits beside AdminUsersController, which keeps the list and the status change. */
@ApiTags('Admin User Management')
@ApiBearerAuth()
@RequirePermissions('user.manage')
@Controller('api/v1/admin/users')
export class AccountAdminController {
  constructor(private readonly accounts: AccountAdminService) {}

  @Get('summary')
  @ApiOperation({ summary: 'User counts by account status (total, active, pending, suspended)' })
  summary() {
    return this.accounts.summary();
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="users-export.csv"')
  @ApiOperation({ summary: 'Export filtered user accounts as CSV' })
  exportCsv(@CurrentUser() actor: AuthenticatedUser, @Query() query: SearchUsersQueryDto) {
    return this.accounts.exportUsersCsv(actor, query);
  }

  @Post('bulk-status')
  @ApiOperation({ summary: 'Bulk activate or suspend selected user accounts atomically' })
  bulkStatus(@CurrentUser() actor: AuthenticatedUser, @Body() dto: BulkAccountStatusDto) {
    return this.accounts.bulkUpdateStatus(actor, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One account, with last sign-in and invitation state' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.detail(id);
  }

  @Get(':id/audit-logs')
  @ApiOperation({ summary: 'Administrative history of one account' })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.history(id);
  }

  @Post()
  @Throttle(SENDS_MAIL)
  @ApiOperation({ summary: 'Create an account and invite its owner to set a password' })
  create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateAccountDto) {
    return this.accounts.create(actor, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit name and contact details' })
  update(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto) {
    return this.accounts.update(actor, id, dto);
  }

  @Put(':id/role')
  @ApiOperation({ summary: 'Change the platform role' })
  changeRole(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeRoleDto) {
    return this.accounts.changeRole(actor, id, dto.role);
  }

  @Post(':id/invite')
  @Throttle(SENDS_MAIL)
  @ApiOperation({ summary: 'Send a new invitation link' })
  invite(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.invite(actor, id);
  }

  @Post(':id/reset-password')
  @Throttle(SENDS_MAIL)
  @ApiOperation({ summary: 'Email the account holder a password reset link' })
  resetPassword(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.resetPassword(actor, id);
  }

  @Post(':id/revoke-sessions')
  @ApiOperation({ summary: 'Sign the account out everywhere' })
  revokeSessions(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.revokeSessions(actor, id);
  }
}
