import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { CLASS_STATUSES, TimeZoneQueryDto } from '../../classes/classes.dto';

/** No "review" tab: confirming that a class took place is the tutor's job. */
export const PARENT_CLASS_TABS = ['today', 'upcoming', 'completed', 'cancelled'] as const;

export class ParentClassListQueryDto extends TimeZoneQueryDto {
  @ApiPropertyOptional({ description: 'One or more linked children: repeat the parameter or separate with commas' })
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : String(value).split(',')))
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  studentId?: string[];

  /** Leave out for all history. */
  @ApiPropertyOptional({ enum: PARENT_CLASS_TABS })
  @IsOptional()
  @IsIn(PARENT_CLASS_TABS)
  tab?: (typeof PARENT_CLASS_TABS)[number];

  @ApiPropertyOptional({ enum: CLASS_STATUSES })
  @IsOptional()
  @IsIn(CLASS_STATUSES)
  status?: (typeof CLASS_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
