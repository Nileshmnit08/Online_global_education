import {
  Body,
  Controller,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/auth.decorators';
import { RequirePermissions } from '../../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { CalendarService } from './calendar.service';
import {
  CreateAcademicYearDto,
  CreateCalendarDto,
  CreateEventDto,
  CreateHolidayDto,
  CreateTermDto,
  PublishCalendarDto,
  UpdateAcademicYearDto,
  UpdateEventDto,
} from './dto/calendar.dto';

@ApiTags('Admin Academic Calendar')
@ApiBearerAuth()
@Controller('api/v1/admin/academic')
export class AdminCalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  private isPlatformAdmin(user: AuthenticatedUser): boolean {
    return user.roles.includes('SUPER_ADMIN') || user.roles.includes('PLATFORM_ADMIN');
  }

  @RequirePermissions('academic.manage')
  @Post('calendars')
  @ApiOperation({ summary: 'Create academic calendar' })
  createCalendar(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCalendarDto,
  ) {
    return this.calendarService.createCalendar(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('calendars/:id/years')
  @ApiOperation({ summary: 'Create academic year' })
  createYear(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) calendarId: string,
    @Body() dto: CreateAcademicYearDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.calendarService.createAcademicYear(
      user.userId,
      calendarId,
      dto,
      actorInstitutionId ?? null,
      this.isPlatformAdmin(user),
    );
  }

  @RequirePermissions('academic.manage')
  @Put('years/:id')
  @ApiOperation({ summary: 'Update academic year status or current indicator' })
  updateYear(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) yearId: string,
    @Body() dto: UpdateAcademicYearDto,
  ) {
    return this.calendarService.updateAcademicYear(user.userId, yearId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('years/:id/terms')
  @ApiOperation({ summary: 'Create term/semester/quarter within an academic year' })
  createTerm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) yearId: string,
    @Body() dto: CreateTermDto,
  ) {
    return this.calendarService.createTerm(user.userId, yearId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('events')
  @ApiOperation({ summary: 'Create calendar event' })
  createEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEventDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.calendarService.createEvent(
      user.userId,
      dto,
      actorInstitutionId ?? null,
      this.isPlatformAdmin(user),
    );
  }

  @RequirePermissions('academic.manage')
  @Put('events/:id')
  @ApiOperation({ summary: 'Update or cancel calendar event' })
  updateEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.calendarService.updateEvent(user.userId, eventId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('holidays')
  @ApiOperation({ summary: 'Create country/regional/institutional holiday' })
  createHoliday(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateHolidayDto,
  ) {
    return this.calendarService.createHoliday(user.userId, dto);
  }

  @RequirePermissions('academic.publish')
  @Post('calendars/:id/publish')
  @ApiOperation({ summary: 'Publish academic calendar version' })
  publishCalendar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) calendarId: string,
    @Body() dto: PublishCalendarDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.calendarService.publishCalendar(
      user.userId,
      calendarId,
      dto,
      actorInstitutionId ?? null,
      this.isPlatformAdmin(user),
    );
  }
}
