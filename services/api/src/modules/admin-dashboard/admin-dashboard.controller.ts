import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { DashboardActivityQueryDto, DashboardOverviewQueryDto } from './admin-dashboard.dto';
import { AdminDashboardService } from './admin-dashboard.service';

@ApiTags('Super Admin Dashboard')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@RequirePermissions('dashboard.view')
@Controller('api/v1/admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboard: AdminDashboardService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Super Admin platform overview, registration trends, academic analytics, and pending actions' })
  getOverview(@Query() query: DashboardOverviewQueryDto) {
    return this.dashboard.getOverview(query);
  }

  @Get('activity')
  @ApiOperation({ summary: 'Paginated platform activity and audit feed for Super Admin' })
  getActivity(@Query() query: DashboardActivityQueryDto) {
    return this.dashboard.getActivityFeed(query);
  }
}
