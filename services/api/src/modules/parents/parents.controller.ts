import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AcceptGuardianInvitationDto,
  CreateGuardianInvitationDto,
  MonitoringQueryDto,
  RecordGuardianConsentDto,
  RevokeRelationshipDto,
  UpdateGuardianPermissionsDto,
  UpdateParentDashboardPreferencesDto,
  UpdateParentProfileDto,
  VerifyRelationshipDto,
} from './dto/parents.dto';
import { ParentMonitoringService } from './monitoring/parent-monitoring.service';
import { ParentsService } from './parents.service';

@ApiTags('Parents, Guardian Consent & Family Accounts')
@ApiBearerAuth()
@Controller('api/v1/parents')
export class ParentsController {
  constructor(
    private readonly parentsService: ParentsService,
    private readonly monitoringService: ParentMonitoringService,
  ) {}

  @Get('me/profile')
  @ApiOperation({ summary: 'Get authenticated parent profile' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.parentsService.getParentProfile(user.userId);
  }

  @Put('me/profile')
  @ApiOperation({ summary: 'Update authenticated parent profile' })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateParentProfileDto,
  ) {
    return this.parentsService.updateParentProfile(user.userId, dto);
  }

  @Get('me/children')
  @ApiOperation({ summary: 'List linked children for authenticated parent' })
  listChildren(@CurrentUser() user: AuthenticatedUser) {
    return this.parentsService.listLinkedChildren(user.userId);
  }

  @Post('me/invitations')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Create a parent-to-student or student-to-parent linking invitation' })
  createInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGuardianInvitationDto,
  ) {
    return this.parentsService.createInvitation(user.userId, dto);
  }

  @Get('me/invitations')
  @ApiOperation({ summary: 'List invitations involving the authenticated user' })
  listInvitations(@CurrentUser() user: AuthenticatedUser) {
    return this.parentsService.listInvitations(user.userId);
  }

  @Post('invitations/accept')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Accept a single-use guardian linking invitation' })
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptGuardianInvitationDto,
  ) {
    return this.parentsService.acceptInvitation(user.userId, dto);
  }

  @Post('relationships/:id/verify')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Verify a pending guardian-student relationship and record consent' })
  verifyRelationship(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) relationshipId: string,
    @Body() dto: VerifyRelationshipDto,
  ) {
    return this.parentsService.verifyRelationship(user.userId, user.roles, relationshipId, dto);
  }

  @Get('me/children/:id/dashboard')
  @ApiOperation({ summary: 'Get permission-scoped child dashboard for an active guardian' })
  getChildDashboard(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
  ) {
    return this.parentsService.getChildDashboard(user.userId, studentId);
  }

  @Get('me/children/:id/permissions')
  @ApiOperation({ summary: 'View guardian access permissions for a linked child' })
  getChildPermissions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
  ) {
    return this.parentsService.getChildPermissions(user.userId, studentId);
  }

  @Put('me/children/:id/permissions')
  @ApiOperation({ summary: 'Update guardian access permissions for a linked child' })
  updateChildPermissions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Body() dto: UpdateGuardianPermissionsDto,
  ) {
    return this.parentsService.updateChildPermissions(user.userId, user.roles, studentId, dto);
  }

  @Get('me/children/:id/consents')
  @ApiOperation({ summary: 'View guardian consent records for a child' })
  getChildConsents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
  ) {
    return this.parentsService.getChildConsents(user.userId, studentId);
  }

  @Post('me/children/:id/consents')
  @ApiOperation({ summary: 'Record or withdraw versioned guardian consent' })
  recordChildConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Body() dto: RecordGuardianConsentDto,
  ) {
    return this.parentsService.recordChildConsent(user.userId, studentId, dto);
  }

  @Post('me/children/:id/revoke')
  @ApiOperation({ summary: 'Revoke a guardian-student relationship immediately' })
  revokeRelationship(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Body() dto: RevokeRelationshipDto,
  ) {
    return this.parentsService.revokeChildRelationship(user.userId, user.roles, studentId, dto);
  }

  @Get('me/dashboard')
  @ApiOperation({ summary: 'Get centralised parent dashboard summary (EDU-021)' })
  getParentDashboardHome(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getParentDashboardHome(user.userId, query, requestId);
  }

  @Get('me/children/:id/overview')
  @ApiOperation({ summary: 'Get child academic overview with context support' })
  getChildOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildOverview(user.userId, studentId, query, requestId);
  }

  @Get('me/children/:id/attendance')
  @ApiOperation({ summary: 'Get child attendance summary' })
  getChildAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildAttendance(user.userId, studentId, query, requestId);
  }

  @Get('me/children/:id/assignments')
  @ApiOperation({ summary: 'Get child assignment summary' })
  getChildAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildAssignments(user.userId, studentId, query, requestId);
  }

  @Get('me/children/:id/results')
  @ApiOperation({ summary: 'Get published child examination results' })
  getChildResults(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildResults(user.userId, studentId, query, requestId);
  }

  @Get('me/children/:id/progress')
  @ApiOperation({ summary: 'Get child learning progress' })
  getChildProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildProgress(user.userId, studentId, query, requestId);
  }

  @Get('me/children/:id/calendar')
  @ApiOperation({ summary: 'Get upcoming academic calendar events and scheduled classes' })
  getChildCalendar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildCalendar(user.userId, studentId, query, requestId);
  }

  @Get('me/children/:id/notifications')
  @ApiOperation({ summary: 'Get child-related academic notifications' })
  getChildNotifications(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) studentId: string,
    @Query() query: MonitoringQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.monitoringService.getChildNotifications(user.userId, studentId, query, requestId);
  }

  @Put('me/dashboard-preferences')
  @ApiOperation({ summary: 'Save parent dashboard preferences' })
  saveDashboardPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateParentDashboardPreferencesDto,
  ) {
    return this.monitoringService.saveDashboardPreferences(user.userId, dto);
  }
}
