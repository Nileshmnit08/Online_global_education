import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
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
