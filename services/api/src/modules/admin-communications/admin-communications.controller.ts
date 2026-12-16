import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import {
  AdminMessageDirectoryQueryDto,
  AdminNotificationListQueryDto,
  ValidateTemplateDto,
} from './admin-communications.dto';
import { AdminCommunicationsService } from './admin-communications.service';

@ApiTags('Admin Communications Center')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')
@RequirePermissions('communication.manage')
@Controller('api/v1/admin/communications')
export class AdminCommunicationsController {
  constructor(private readonly comms: AdminCommunicationsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get real database-backed communication center metrics and provider availability' })
  getSummary() {
    return this.comms.getSummary();
  }

  @Get('notifications')
  @ApiOperation({ summary: 'List notifications with server-side filters and pagination' })
  listNotifications(@Query() query: AdminNotificationListQueryDto) {
    return this.comms.listNotifications(query);
  }

  @Get('notifications/:id')
  @ApiOperation({ summary: 'Get notification detail and delivery attempts' })
  getNotificationDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.comms.getNotificationDetail(id);
  }

  @Get('messages')
  @ApiOperation({ summary: 'List announcement messages with delivery counts and pagination' })
  listMessages(@Query() query: AdminMessageDirectoryQueryDto) {
    return this.comms.listMessages(query);
  }

  @Get('templates')
  @ApiOperation({ summary: 'List reusable communication templates' })
  listTemplates() {
    return this.comms.listTemplates();
  }

  @Post('templates/validate')
  @ApiOperation({ summary: 'Validate template dynamic placeholders and sanitize rendered output' })
  validateTemplate(@Body() dto: ValidateTemplateDto) {
    return this.comms.validateTemplate(dto);
  }

  @Get('delivery-reports')
  @ApiOperation({ summary: 'Get failed delivery attempts and pending class notices' })
  getDeliveryReports() {
    return this.comms.getDeliveryReports();
  }

  @Post('delivery-reports/retry')
  @ApiOperation({ summary: 'Retry eligible failed deliveries when a real provider is configured' })
  retryFailedDeliveries() {
    return this.comms.retryFailedDeliveries();
  }

  @Get('scheduled')
  @ApiOperation({ summary: 'List scheduled announcements' })
  listScheduled() {
    return this.comms.listScheduled();
  }

  @Get('history')
  @ApiOperation({ summary: 'List announcement and message history' })
  listHistory(@Query() query: AdminMessageDirectoryQueryDto) {
    return this.comms.listHistory(query);
  }
}
