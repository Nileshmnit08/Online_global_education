import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CalendarQueryDto {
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
  limit?: number = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  calendarId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eventType?: string;
}

export class CreateCalendarDto {
  @ApiProperty({ example: 'IN_CBSE_2027' })
  @IsString()
  @MaxLength(64)
  calendarCode!: string;

  @ApiProperty({ example: 'Indian School Academic Calendar' })
  @IsString()
  @MaxLength(200)
  calendarName!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  educationSystemId?: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @IsString()
  @MaxLength(64)
  timezone!: string;

  @ApiProperty({ enum: ['SCHOOL', 'PROFESSIONAL', 'INSTITUTION'] })
  @IsIn(['SCHOOL', 'PROFESSIONAL', 'INSTITUTION'])
  calendarType!: 'SCHOOL' | 'PROFESSIONAL' | 'INSTITUTION';

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowOverlappingCohorts?: boolean;
}

export class CreateAcademicYearDto {
  @ApiProperty({ example: '2027-2028' })
  @IsString()
  @MaxLength(64)
  yearName!: string;

  @ApiProperty({ example: '2027-04-01' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2028-03-31' })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}

export class UpdateAcademicYearDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  yearName?: string;

  @ApiPropertyOptional({ enum: ['UPCOMING', 'ACTIVE', 'COMPLETED'] })
  @IsOptional()
  @IsIn(['UPCOMING', 'ACTIVE', 'COMPLETED'])
  status?: 'UPCOMING' | 'ACTIVE' | 'COMPLETED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;
}

export class CreateTermDto {
  @ApiProperty({ example: 'Term 1' })
  @IsString()
  @MaxLength(120)
  termName!: string;

  @ApiProperty({ enum: ['SEMESTER', 'TRIMESTER', 'QUARTER', 'TERM'] })
  @IsIn(['SEMESTER', 'TRIMESTER', 'QUARTER', 'TERM'])
  termType!: 'SEMESTER' | 'TRIMESTER' | 'QUARTER' | 'TERM';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  sequenceOrder?: number;

  @ApiProperty({ example: '2027-04-01' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2027-09-30' })
  @IsDateString()
  endDate!: string;
}

export class CreateEventDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  calendarId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  termId?: string;

  @ApiProperty({ example: 'Mid-Term Examination Period' })
  @IsString()
  @MaxLength(200)
  eventName!: string;

  @ApiProperty({ enum: ['HOLIDAY', 'EXAM', 'CLASS', 'EVENT', 'DEADLINE'] })
  @IsIn(['HOLIDAY', 'EXAM', 'CLASS', 'EVENT', 'DEADLINE'])
  eventType!: 'HOLIDAY' | 'EXAM' | 'CLASS' | 'EVENT' | 'DEADLINE';

  @ApiProperty({ example: '2027-09-15T04:30:00.000Z' })
  @IsDateString()
  startDatetime!: string;

  @ApiProperty({ example: '2027-09-25T11:30:00.000Z' })
  @IsDateString()
  endDatetime!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAllDay?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: ['PRIVATE', 'INSTITUTION', 'PUBLIC'], default: 'PUBLIC' })
  @IsOptional()
  @IsIn(['PRIVATE', 'INSTITUTION', 'PUBLIC'])
  visibility?: 'PRIVATE' | 'INSTITUTION' | 'PUBLIC';
}

export class UpdateEventDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  eventName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDatetime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDatetime?: string;

  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED', 'CANCELLED'])
  status?: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
}

export class CreateHolidayDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  countryId!: string;

  @ApiPropertyOptional({ example: 'KA' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  regionCode?: string;

  @ApiProperty({ example: 'Independence Day' })
  @IsString()
  @MaxLength(200)
  holidayName!: string;

  @ApiProperty({ example: '2027-08-15' })
  @IsDateString()
  holidayDate!: string;

  @ApiProperty({ enum: ['PUBLIC', 'REGIONAL', 'OPTIONAL'] })
  @IsIn(['PUBLIC', 'REGIONAL', 'OPTIONAL'])
  holidayType!: 'PUBLIC' | 'REGIONAL' | 'OPTIONAL';

  @ApiPropertyOptional({ default: 'MANUAL' })
  @IsOptional()
  @IsString()
  source?: string;
}

export class PublishCalendarDto {
  @ApiPropertyOptional({ example: 'Published 2027-2028 Academic Calendar' })
  @IsOptional()
  @IsString()
  changeSummary?: string;
}
