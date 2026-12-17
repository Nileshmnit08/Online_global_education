import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export const ROSTER_BANDS = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETE'] as const;
export const ROSTER_ATTENTION = ['FLAGGED', 'CLEAR'] as const;
export const ROSTER_SORTS = ['id', 'progress', 'attention'] as const;
export const ROSTER_MAX_PAGE_SIZE = 100;
export const ROSTER_DEFAULT_PAGE_SIZE = 25;

/**
 * One page of the tutor's students. Every field only narrows or orders what the signed-in tutor may already see;
 * none of them can name another tutor's course or student (a course outside the tutor's own simply matches nobody).
 */
export class TutorRosterQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: ROSTER_MAX_PAGE_SIZE, default: ROSTER_DEFAULT_PAGE_SIZE }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(ROSTER_MAX_PAGE_SIZE)
  pageSize?: number;

  @ApiPropertyOptional({ description: 'Name, student ID prefix or course name' }) @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ enum: ROSTER_BANDS }) @IsOptional() @IsIn(ROSTER_BANDS as unknown as string[])
  band?: (typeof ROSTER_BANDS)[number];

  @ApiPropertyOptional({ enum: ROSTER_ATTENTION }) @IsOptional() @IsIn(ROSTER_ATTENTION as unknown as string[])
  attention?: (typeof ROSTER_ATTENTION)[number];

  @ApiPropertyOptional({ enum: ROSTER_SORTS, default: 'id' }) @IsOptional() @IsIn(ROSTER_SORTS as unknown as string[])
  sort?: (typeof ROSTER_SORTS)[number];
}

export class TutorStudentCandidateQueryDto {
  @IsUUID()
  courseId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class TutorAddStudentDto {
  @IsUUID()
  courseId!: string;

  @IsUUID()
  studentId!: string;
}

export class TutorVerificationListQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'VERIFIED', 'REJECTED', 'INFO_REQUESTED', 'ALL'])
  status?: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'INFO_REQUESTED' | 'ALL';

  @IsOptional()
  @IsUUID()
  courseId?: string;
}

export class TutorVerifyStudentDto {
  @IsIn(['APPROVE', 'REJECT', 'REQUEST_INFO'])
  decision!: 'APPROVE' | 'REJECT' | 'REQUEST_INFO';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
