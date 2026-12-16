import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const GRANULARITIES = ['daily', 'weekly', 'monthly'] as const;
export type RegistrationGranularity = (typeof GRANULARITIES)[number];

export const ACTIVITY_CATEGORIES = ['all', 'authorization', 'authentication', 'content'] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export class DashboardOverviewQueryDto {
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsIn(GRANULARITIES)
  granularity?: RegistrationGranularity = 'daily';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string = 'UTC';
}

export class DashboardActivityQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 15;

  @IsOptional()
  @IsIn(ACTIVITY_CATEGORIES)
  category?: ActivityCategory = 'all';

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}
