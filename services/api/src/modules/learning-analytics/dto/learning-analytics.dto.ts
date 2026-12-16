import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class AnalyticsFilterQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ enum: ['FORMAL_EXAM', 'PRACTICE_QUIZ', 'ALL'] })
  @IsOptional()
  @IsEnum(['FORMAL_EXAM', 'PRACTICE_QUIZ', 'ALL'])
  assessmentType?: 'FORMAL_EXAM' | 'PRACTICE_QUIZ' | 'ALL';
}

export const PROGRESS_MAX_PAGE_SIZE = 100;
export const PROGRESS_DEFAULT_PAGE_SIZE = 25;

/** One page of the signed-in tutor's students on the progress page. Paging only narrows what the tutor may already see. */
export class TutorProgressQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: PROGRESS_MAX_PAGE_SIZE, default: PROGRESS_DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PROGRESS_MAX_PAGE_SIZE)
  pageSize?: number;
}

export class RecalculateAnalyticsDto {
  @ApiProperty({ enum: ['STUDENT', 'COURSE', 'INSTITUTION'] })
  @IsEnum(['STUDENT', 'COURSE', 'INSTITUTION'])
  scopeType!: 'STUDENT' | 'COURSE' | 'INSTITUTION';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  scopeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  calculationType?: string;
}

export class ConfigureWeightsDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  examinationWeight!: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  assignmentWeight!: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  courseCompletionWeight!: number;

  @ApiProperty({ minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  consistencyWeight!: number;
}
