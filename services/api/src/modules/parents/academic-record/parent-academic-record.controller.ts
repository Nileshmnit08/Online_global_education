import { Controller, Get, Headers, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { ParentMonthlyAttendanceQueryDto } from './parent-academic-record.dto';
import { ParentAcademicRecordService } from './parent-academic-record.service';

/**
 * EDU-PAR-004. Read only: a parent cannot mark attendance or change a result. The student ID only picks among the
 * caller's own ACTIVE linked children; any other ID is refused before anything is read.
 */
@ApiTags('Parents, Guardian Consent & Family Accounts')
@ApiBearerAuth()
@Roles('PARENT')
@Controller('api/v1/parents/me/children/:studentId')
export class ParentAcademicRecordController {
  constructor(private readonly record: ParentAcademicRecordService) {}

  // `attendance` itself is the EDU-021 monitoring summary (ParentsController); this is the day-by-day month.
  @Get('attendance/monthly')
  @ApiOperation({ summary: 'A linked child’s attendance for one month, by day, with the previous month for comparison (VIEW_ATTENDANCE)' })
  attendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: ParentMonthlyAttendanceQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.record.monthlyAttendance(user.userId, studentId, query, requestId);
  }

  @Get('academic-record')
  @ApiOperation({ summary: 'A linked child’s published examination results (VIEW_RESULTS) and released tutor feedback (VIEW_ASSIGNMENTS)' })
  academicRecord(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.record.academicRecord(user.userId, studentId, requestId);
  }
}
