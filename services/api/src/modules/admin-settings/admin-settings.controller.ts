import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AdminAuditLogQueryDto, AdminDirectoryQueryDto } from './admin-settings.dto';
import { AdminSettingsService } from './admin-settings.service';

@ApiTags('Admin Settings & Governance')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN')
@RequirePermissions('settings.manage')
@Controller('api/v1/admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: AdminSettingsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get persistent platform settings, RBAC, and security posture summary' })
  getOverview() {
    return this.settings.getOverview();
  }

  @Get('administrators')
  @RequirePermissions('user.manage')
  @ApiOperation({ summary: 'List administrator accounts with server-side pagination' })
  listAdministrators(@Query() query: AdminDirectoryQueryDto) {
    return this.settings.listAdministrators(query);
  }

  @Get('security')
  @ApiOperation({ summary: 'Get backend-supported security policy, active sessions, and recent security events' })
  getSecuritySettings() {
    return this.settings.getSecuritySettings();
  }

  @Get('academic')
  @RequirePermissions('academic.manage')
  @ApiOperation({ summary: 'Get persistent academic years, education levels, and subjects configuration' })
  getAcademicConfiguration() {
    return this.settings.getAcademicConfiguration();
  }

  @Get('audit-logs')
  @RequirePermissions('audit.view')
  @ApiOperation({ summary: 'List immutable administrative authorization audit logs' })
  listAuditLogs(@Query() query: AdminAuditLogQueryDto) {
    return this.settings.listAuditLogs(query);
  }
}
