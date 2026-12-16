import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export const ASSIGNMENT_STATUS_FILTERS = ['DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED'] as const;
export const SUBMISSION_MONITOR_FILTERS = [
  'SUBMITTED',
  'NOT_SUBMITTED',
  'LATE',
  'PENDING_EVALUATION',
  'EVALUATED',
  'RETURNED',
] as const;

export class AdminAssignmentListQueryDto {
  @ApiPropertyOptional({ description: 'Search by assignment title or description' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @ApiPropertyOptional({ enum: ASSIGNMENT_STATUS_FILTERS })
  @IsOptional()
  @IsIn(ASSIGNMENT_STATUS_FILTERS)
  status?: (typeof ASSIGNMENT_STATUS_FILTERS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueTo?: string;

  @ApiPropertyOptional({ enum: SUBMISSION_MONITOR_FILTERS })
  @IsOptional()
  @IsIn(SUBMISSION_MONITOR_FILTERS)
  submissionStatus?: (typeof SUBMISSION_MONITOR_FILTERS)[number];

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

export class AdminSubmissionListQueryDto {
  @ApiPropertyOptional({ description: 'Search by student name or email' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: SUBMISSION_MONITOR_FILTERS })
  @IsOptional()
  @IsIn(SUBMISSION_MONITOR_FILTERS)
  status?: (typeof SUBMISSION_MONITOR_FILTERS)[number];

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

export class AdminAssignmentAnalyticsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;
}
