import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { AcademicReportExportDto, AcademicReportFilterDto } from './admin-academic-reports.dto';
import { AdminAcademicReportsService } from './admin-academic-reports.service';

@ApiTags('Admin Academic Reports')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ACADEMIC_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')
@RequirePermissions('report.view')
@Controller('api/v1/admin/academic-reports')
export class AdminAcademicReportsController {
  constructor(private readonly reports: AdminAcademicReportsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get real database-backed academic report overview metrics' })
  getOverview(@Query() query: AcademicReportFilterDto) {
    return this.reports.getOverview(query);
  }

  @Get('students')
  @ApiOperation({ summary: 'List student performance metrics with server-side pagination' })
  listStudentPerformance(@Query() query: AcademicReportFilterDto) {
    return this.reports.listStudentPerformance(query);
  }

  @Get('students/:studentId')
  @ApiOperation({ summary: 'Get student academic performance breakdown' })
  getStudentPerformanceDetail(@Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.reports.getStudentPerformanceDetail(studentId);
  }

  @Get('courses')
  @ApiOperation({ summary: 'List course performance metrics with server-side pagination' })
  listCoursePerformance(@Query() query: AcademicReportFilterDto) {
    return this.reports.listCoursePerformance(query);
  }

  @Get('tutors')
  @ApiOperation({ summary: 'List tutor performance metrics with sample-size disclosures' })
  listTutorPerformance(@Query() query: AcademicReportFilterDto) {
    return this.reports.listTutorPerformance(query);
  }

  @Get('at-risk-students')
  @ApiOperation({ summary: 'List at-risk students based on documented transparent rules' })
  getAtRiskStudents(@Query() query: AcademicReportFilterDto) {
    return this.reports.getAtRiskStudents(query);
  }

  @Roles('SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN')
  @Get('export')
  @ApiOperation({ summary: 'Export filtered academic report as CSV or PDF with audit logging' })
  async exportReport(
    @Query() query: AcademicReportExportDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const result = await this.reports.exportReport(query, actor.userId);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.body);
  }
}
