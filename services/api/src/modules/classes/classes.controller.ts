import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { CancelClassDto, ClassListQueryDto, CreateClassDto, GroupSessionsQueryDto, MeetingLinkDto, RescheduleClassDto, SlotQueryDto, SlotRangeQueryDto, TimeZoneQueryDto, UpdateClassDto } from './classes.dto';
import { ClassesService } from './classes.service';

const WRITES = { default: { limit: 30, ttl: 60000 } };

@ApiTags('Student Classes')
@ApiBearerAuth()
@Roles('STUDENT', 'TUTOR', 'TEACHER')
@Controller('api/v1/students/me/classes')
export class StudentClassesController {
  constructor(private readonly classes: ClassesService) {}

  private scope = (user: AuthenticatedUser) => this.classes.scope(user, 'student');

  @Get()
  @ApiOperation({ summary: 'The student’s own classes' })
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: ClassListQueryDto) {
    return this.classes.list(await this.scope(user), query);
  }

  @Get('summary')
  async summary(@CurrentUser() user: AuthenticatedUser, @Query() query: TimeZoneQueryDto) {
    return this.classes.summary(await this.scope(user), query.timezone);
  }

  @Get('filters')
  async filters(@CurrentUser() user: AuthenticatedUser) {
    return this.classes.filters(await this.scope(user));
  }

  @Get('options')
  @ApiOperation({ summary: 'Courses and tutors the student can book' })
  async options(@CurrentUser() user: AuthenticatedUser) {
    return this.classes.options(await this.scope(user));
  }

  @Get('slots')
  async slots(@CurrentUser() user: AuthenticatedUser, @Query() query: SlotQueryDto) {
    return this.classes.slots(await this.scope(user), query);
  }

  @Get('group-sessions')
  @ApiOperation({ summary: 'Discover published scheduled group classes for enrolled courses' })
  async groupSessions(@CurrentUser() user: AuthenticatedUser, @Query() query: GroupSessionsQueryDto) {
    return this.classes.groupSessions(await this.scope(user), query);
  }

  @Post('group-sessions/:id/join')
  @Throttle(WRITES)
  @ApiOperation({ summary: 'Reserve a seat in a scheduled group class' })
  async joinGroupSession(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.classes.joinGroupSession(await this.scope(user), id);
  }

  @Post('group-sessions/:id/leave')
  @Throttle(WRITES)
  @ApiOperation({ summary: 'Leave a scheduled group class before it starts' })
  async leaveGroupSession(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.classes.leaveGroupSession(await this.scope(user), id);
  }

  // EDU-TUTOR-E2E-004: bf17ab2 added this handler above an identical @Post() `create`; Express only ever ran the first,
  // and the second gave the OpenAPI document a duplicate operation. One handler remains; behaviour is unchanged.
  @Post()
  @Throttle(WRITES)
  @ApiOperation({ summary: 'Book an available slot' })
  async book(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateClassDto) {
    return this.classes.create(await this.scope(user), dto);
  }

  @Put(':id')
  @Throttle(WRITES)
  async update(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateClassDto) {
    return this.classes.update(await this.scope(user), id, dto);
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.classes.detail(await this.scope(user), id);
  }

  @Get(':id/slots')
  async rescheduleSlots(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: SlotRangeQueryDto) {
    return this.classes.rescheduleSlots(await this.scope(user), id, query);
  }

  @Post(':id/reschedule')
  @Throttle(WRITES)
  async reschedule(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RescheduleClassDto) {
    return this.classes.reschedule(await this.scope(user), id, dto);
  }

  @Post(':id/cancel')
  @Throttle(WRITES)
  async cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelClassDto) {
    return this.classes.cancel(await this.scope(user), id, dto);
  }
}

@ApiTags('Tutor Classes')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me/classes')
export class TutorClassesController {
  constructor(private readonly classes: ClassesService) {}

  private scope = (user: AuthenticatedUser) => this.classes.scope(user, 'tutor');

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: ClassListQueryDto) {
    return this.classes.list(await this.scope(user), query);
  }

  @Get('summary')
  async summary(@CurrentUser() user: AuthenticatedUser, @Query() query: TimeZoneQueryDto) {
    return this.classes.summary(await this.scope(user), query.timezone);
  }

  @Get('filters')
  async filters(@CurrentUser() user: AuthenticatedUser) {
    return this.classes.filters(await this.scope(user));
  }

  @Get('options')
  async options(@CurrentUser() user: AuthenticatedUser) {
    return this.classes.options(await this.scope(user));
  }

  @Get('slots')
  async slots(@CurrentUser() user: AuthenticatedUser, @Query() query: SlotQueryDto) {
    return this.classes.slots(await this.scope(user), query);
  }

  // Group seats are taken through /students/me/classes/group-sessions (tutors learning in Learn Mode included);
  // a tutor never takes a seat in the tutor's own scope.

  @Post()
  @Throttle(WRITES)
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateClassDto) {
    return this.classes.create(await this.scope(user), dto);
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.classes.detail(await this.scope(user), id);
  }

  @Get(':id/slots')
  async rescheduleSlots(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: SlotRangeQueryDto) {
    return this.classes.rescheduleSlots(await this.scope(user), id, query);
  }

  @Post(':id/reschedule')
  @Throttle(WRITES)
  async reschedule(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RescheduleClassDto) {
    return this.classes.reschedule(await this.scope(user), id, dto);
  }

  @Post(':id/cancel')
  @Throttle(WRITES)
  async cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelClassDto) {
    return this.classes.cancel(await this.scope(user), id, dto);
  }

  @Post(':id/complete')
  @Throttle(WRITES)
  async complete(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.classes.complete(await this.scope(user), id);
  }

  @Put(':id/meeting-link')
  @Throttle(WRITES)
  async meetingLink(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MeetingLinkDto) {
    return this.classes.setMeetingLink(await this.scope(user), id, dto);
  }
}

@ApiTags('Admin Classes')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN')
@Controller('api/v1/admin/classes')
export class AdminClassesController {
  constructor(private readonly classes: ClassesService) {}

  private scope = (user: AuthenticatedUser) => this.classes.scope(user, 'admin');

  @Get('filters')
  async filters(@CurrentUser() user: AuthenticatedUser) {
    return this.classes.filters(await this.scope(user));
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: ClassListQueryDto) {
    return this.classes.list(await this.scope(user), query);
  }

  @Get('summary')
  async summary(@CurrentUser() user: AuthenticatedUser, @Query() query: TimeZoneQueryDto) {
    return this.classes.summary(await this.scope(user), query.timezone);
  }

  @Post()
  @Throttle(WRITES)
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateClassDto) {
    return this.classes.create(await this.scope(user), dto);
  }

  @Put(':id')
  @Throttle(WRITES)
  async update(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateClassDto) {
    return this.classes.update(await this.scope(user), id, dto);
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.classes.detail(await this.scope(user), id);
  }

  @Get(':id/slots')
  async rescheduleSlots(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: SlotRangeQueryDto) {
    return this.classes.rescheduleSlots(await this.scope(user), id, query);
  }

  @Post(':id/reschedule')
  @Throttle(WRITES)
  async reschedule(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RescheduleClassDto) {
    return this.classes.reschedule(await this.scope(user), id, dto);
  }

  @Post(':id/cancel')
  @Throttle(WRITES)
  async cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelClassDto) {
    return this.classes.cancel(await this.scope(user), id, dto);
  }
}
