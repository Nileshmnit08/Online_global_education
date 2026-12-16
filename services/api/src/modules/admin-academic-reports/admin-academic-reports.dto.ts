import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export const REPORT_EXPORT_TYPES = [
  'student',
  'course',
  'tutor',
  'attendance',
  'assignment',
  'examination',
  'risk',
] as const;

export const REPORT_EXPORT_FORMATS = ['csv', 'pdf'] as const;

export class AcademicReportFilterDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  studentStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}

export class AcademicReportExportDto extends AcademicReportFilterDto {
  @ApiPropertyOptional({ enum: REPORT_EXPORT_TYPES, default: 'student' })
  @IsOptional()
  @IsIn(REPORT_EXPORT_TYPES)
  type?: (typeof REPORT_EXPORT_TYPES)[number] = 'student';

  @ApiPropertyOptional({ enum: REPORT_EXPORT_FORMATS, default: 'csv' })
  @IsOptional()
  @IsIn(REPORT_EXPORT_FORMATS)
  format?: (typeof REPORT_EXPORT_FORMATS)[number] = 'csv';
}
