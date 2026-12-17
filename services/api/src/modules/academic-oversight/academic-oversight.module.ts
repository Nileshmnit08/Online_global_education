import { Controller, Get, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import { EnrolmentListQueryDto, PageQueryDto, StudentListQueryDto, TutorListQueryDto } from './academic-oversight.dto';
import { AcademicOversightService } from './academic-oversight.service';

@ApiTags('Admin Academic Oversight')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN')
@Controller('api/v1/admin/oversight')
export class AcademicOversightController {
  constructor(private readonly oversight: AcademicOversightService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Academic totals, recent activity and pending work' })
  summary() {
    return this.oversight.summary();
  }

  @Get('students')
  students(@Query() query: StudentListQueryDto) {
    return this.oversight.students(query);
  }

  @Get('students/:studentId')
  student(@Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.oversight.student(studentId);
  }

  @Get('tutors')
  tutors(@Query() query: TutorListQueryDto) {
    return this.oversight.tutors(query);
  }

  @Get('tutors/:userId')
  tutor(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.oversight.tutor(userId);
  }

  @Get('courses/:courseId/tutors')
  courseTutors(@Param('courseId', ParseUUIDPipe) courseId: string) {
    return this.oversight.courseTutors(courseId);
  }

  @Get('enrolments/summary')
  enrolmentSummary() {
    return this.oversight.enrolmentSummary();
  }

  @Get('enrolments/transfers')
  enrolmentTransfers(@Query() query: PageQueryDto) {
    return this.oversight.enrolmentTransfers(query);
  }

  @Get('enrolments/requests')
  enrolmentRequests(@Query() query: PageQueryDto) {
    return this.oversight.enrolmentRequests(query);
  }

  @Get('enrolments')
  enrolments(@Query() query: EnrolmentListQueryDto) {
    return this.oversight.enrolments(query);
  }

  @Get('enrolments/:enrolmentId/history')
  enrolmentHistory(@Param('enrolmentId', ParseUUIDPipe) enrolmentId: string) {
    return this.oversight.enrolmentHistory(enrolmentId);
  }

  @Get('performance')
  performance() {
    return this.oversight.performance();
  }
}

@Module({
  controllers: [AcademicOversightController],
  providers: [AcademicOversightService],
})
export class AcademicOversightModule {}
