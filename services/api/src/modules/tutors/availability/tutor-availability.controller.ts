import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AdminLeaveDecisionDto,
  AdminLeaveQueryDto,
  AvailabilityCalendarQueryDto,
  AvailabilitySlotsQueryDto,
  CreateAvailabilityExceptionDto,
  CreateAvailabilityRuleDto,
  CreateLeaveRequestDto,
  UpdateAvailabilityExceptionDto,
  UpdateAvailabilityRuleDto,
  UpdateSchedulingPreferencesDto,
} from './tutor-availability.dto';
import { TutorAvailabilityService } from './tutor-availability.service';

@ApiTags('Tutor Availability, Leave & Scheduling Preferences')
@ApiBearerAuth()
@Controller('api/v1/tutors/me')
export class TutorAvailabilityController {
  constructor(private readonly availabilityService: TutorAvailabilityService) {}

  @Get('availability')
  @ApiOperation({ summary: 'Get tutor availability rules, exceptions, leave, and preferences' })
  getOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.availabilityService.getAvailabilityOverview(user.userId);
  }

  @Post('availability/rules')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Create recurring weekly availability rule' })
  createRule(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAvailabilityRuleDto) {
    return this.availabilityService.createRule(user.userId, dto);
  }

  @Put('availability/rules/:id')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Update recurring availability rule' })
  updateRule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAvailabilityRuleDto,
  ) {
    return this.availabilityService.updateRule(user.userId, id, dto);
  }

  @Delete('availability/rules/:id')
  @ApiOperation({ summary: 'Deactivate availability rule' })
  deactivateRule(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.availabilityService.deactivateRule(user.userId, id);
  }

  @Get('availability/calendar')
  @ApiOperation({ summary: 'Get day, week, or month availability calendar' })
  getCalendar(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AvailabilityCalendarQueryDto,
  ) {
    return this.availabilityService.getCalendar(user.userId, query);
  }

  @Post('availability/exceptions')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Add one-time availability or blocked period exception' })
  addException(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAvailabilityExceptionDto,
  ) {
    return this.availabilityService.addException(user.userId, dto);
  }

  @Put('availability/exceptions/:id')
  @ApiOperation({ summary: 'Update availability exception' })
  updateException(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAvailabilityExceptionDto,
  ) {
    return this.availabilityService.updateException(user.userId, id, dto);
  }

  @Delete('availability/exceptions/:id')
  @ApiOperation({ summary: 'Remove availability exception' })
  removeException(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.availabilityService.removeException(user.userId, id);
  }

  @Get('availability/slots')
  @ApiOperation({ summary: 'Get calculated availability slots in viewer timezone' })
  getSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AvailabilitySlotsQueryDto,
  ) {
    return this.availabilityService.getCalculatedSlots(user.userId, query);
  }

  @Get('leave-requests')
  @ApiOperation({ summary: 'List tutor leave requests' })
  listLeaveRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.availabilityService.listMyLeaveRequests(user.userId);
  }

  @Post('leave-requests')
  @ApiOperation({ summary: 'Submit a leave request' })
  submitLeave(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLeaveRequestDto) {
    return this.availabilityService.submitLeaveRequest(user.userId, dto);
  }

  @Get('leave-requests/:id')
  @ApiOperation({ summary: 'View leave request detail' })
  getLeaveRequest(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.availabilityService.getLeaveRequest(user.userId, id);
  }

  @Post('leave-requests/:id/cancel')
  @ApiOperation({ summary: 'Cancel pending leave request' })
  cancelLeave(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.availabilityService.cancelLeaveRequest(user.userId, id);
  }

  @Get('scheduling-preferences')
  @ApiOperation({ summary: 'Get tutor scheduling preferences and session durations' })
  getPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.availabilityService.getSchedulingPreferences(user.userId);
  }

  @Put('scheduling-preferences')
  @ApiOperation({ summary: 'Update tutor scheduling preferences and session durations' })
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateSchedulingPreferencesDto,
  ) {
    return this.availabilityService.updateSchedulingPreferences(user.userId, dto);
  }
}

@ApiTags('Admin Tutor Leave & Availability')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'ACADEMIC_MANAGER')
@Controller('api/v1/admin/tutors')
export class AdminTutorAvailabilityController {
  constructor(private readonly availabilityService: TutorAvailabilityService) {}

  @Get('leave-requests')
  @ApiOperation({ summary: 'List tutor leave requests for admin review' })
  listLeaveRequests(@Query() query: AdminLeaveQueryDto) {
    return this.availabilityService.listAdminLeaveRequests(query);
  }

  @Post('leave-requests/:id/approve')
  @ApiOperation({ summary: 'Approve tutor leave request' })
  approveLeave(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminLeaveDecisionDto,
  ) {
    return this.availabilityService.approveLeave(user.userId, id, dto);
  }

  @Post('leave-requests/:id/reject')
  @ApiOperation({ summary: 'Reject tutor leave request' })
  rejectLeave(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminLeaveDecisionDto,
  ) {
    return this.availabilityService.rejectLeave(user.userId, id, dto);
  }

  @Get(':id/availability')
  @ApiOperation({ summary: 'View tutor availability summary for admin review' })
  getTutorAvailability(@Param('id', ParseUUIDPipe) tutorId: string) {
    return this.availabilityService.getAdminTutorAvailability(tutorId);
  }
}
