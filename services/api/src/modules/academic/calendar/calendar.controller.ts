import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/auth.decorators';
import { CalendarService } from './calendar.service';
import { CalendarQueryDto } from './dto/calendar.dto';

@ApiTags('Academic Calendar')
@Public()
@Controller('api/v1/academic')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('calendars')
  @ApiOperation({ summary: 'List academic calendars' })
  listCalendars(@Query() query: CalendarQueryDto) {
    return this.calendarService.listCalendars(query);
  }

  @Get('calendars/:id')
  @ApiOperation({ summary: 'Get academic calendar details, years, and versions' })
  getCalendarDetails(@Param('id', ParseUUIDPipe) id: string) {
    return this.calendarService.getCalendarDetails(id);
  }

  @Get('years/:id/terms')
  @ApiOperation({ summary: 'List terms for an academic year' })
  listTerms(@Param('id', ParseUUIDPipe) id: string) {
    return this.calendarService.listTerms(id);
  }

  @Get('events')
  @ApiOperation({ summary: 'List public published calendar events with date-range filtering' })
  listEvents(@Query() query: CalendarQueryDto) {
    return this.calendarService.listEvents(query, false);
  }

  @Get('holidays')
  @ApiOperation({ summary: 'List holidays by country/region' })
  listHolidays(@Query() query: CalendarQueryDto) {
    return this.calendarService.listHolidays(query);
  }

  @Get('calendar/overview')
  @ApiOperation({ summary: 'Get academic calendar overview' })
  getOverview(@Query() query: CalendarQueryDto) {
    return this.calendarService.getOverview(query);
  }
}
