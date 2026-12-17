import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AttendanceFilterDto,
  CorrectAttendanceDto,
  SubmitClassAttendanceDto,
} from './attendance.dto';
import { AttendanceService } from './attendance.service';

@ApiTags('Admin Attendance')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ACADEMIC_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')
@Controller('api/v1/admin/attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @RequirePermissions('attendance.view')
  @Get('summary')
  @ApiOperation({ summary: 'Get real database-backed attendance dashboard KPIs' })
  getSummary(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceFilterDto) {
    return this.attendance.getSummary(actor, query);
  }

  @RequirePermissions('attendance.view')
  @Get('sessions')
  @ApiOperation({ summary: 'List eligible scheduled/conducted sessions for taking attendance' })
  listSessions(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceFilterDto) {
    return this.attendance.listSessions(actor, query);
  }

  @RequirePermissions('attendance.view')
  @Get('corrections')
  @ApiOperation({ summary: 'List paginated attendance correction audit history' })
  listCorrections(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceFilterDto) {
    return this.attendance.listCorrections(actor, query);
  }

  @RequirePermissions('attendance.view')
  @Get('records')
  @ApiOperation({ summary: 'List paginated, filterable attendance records' })
  listRecords(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceFilterDto) {
    return this.attendance.listRecords(actor, query);
  }

  @RequirePermissions('attendance.view')
  @Get('records/:id')
  @ApiOperation({ summary: 'Get attendance record details and correction audit history' })
  getRecordDetail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.attendance.getRecordDetail(actor, id);
  }

  @RequirePermissions('attendance.manage')
  @Patch('records/:id')
  @ApiOperation({ summary: 'Correct an attendance record with optimistic concurrency and audit trail' })
  correctRecord(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectAttendanceDto,
  ) {
    return this.attendance.correctRecord(actor, id, dto);
  }

  @RequirePermissions('attendance.view')
  @Get('classes/:liveClassId')
  @ApiOperation({ summary: 'Get class roster and attendance status for a session' })
  getClassAttendance(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('liveClassId', ParseUUIDPipe) liveClassId: string,
  ) {
    return this.attendance.getClassAttendance(actor, liveClassId);
  }

  @RequirePermissions('attendance.manage')
  @Post('classes/:liveClassId/submit')
  @ApiOperation({ summary: 'Record attendance for eligible participants of a conducted/active session' })
  submitClassAttendance(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('liveClassId', ParseUUIDPipe) liveClassId: string,
    @Body() dto: SubmitClassAttendanceDto,
  ) {
    return this.attendance.submitClassAttendance(actor, liveClassId, dto);
  }

  @RequirePermissions('attendance.view')
  @Get('reports')
  @ApiOperation({ summary: 'Get student-wise, course-wise, and tutor-wise attendance reports' })
  getReports(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceFilterDto) {
    return this.attendance.getReports(actor, query);
  }

  @RequirePermissions('attendance.view')
  @Get('export')
  @ApiOperation({ summary: 'Export attendance register as sanitized CSV' })
  async exportCsv(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AttendanceFilterDto,
    @Res() res: Response,
  ) {
    const csv = await this.attendance.exportCsv(actor, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="attendance-report.csv"');
    res.send(csv);
  }
}
