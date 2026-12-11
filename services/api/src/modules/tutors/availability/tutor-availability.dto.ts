import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  AvailabilityExceptionType,
  EXCEPTION_TYPES,
  LEAVE_STATUSES,
  LeaveStatus,
} from './tutor-availability.interfaces';

export class AvailabilityWindowInputDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday .. 6 = Saturday' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @ApiProperty({ example: '09:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime!: string;

  @ApiProperty({ example: '13:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicPathwayId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  educationLevelId?: string;
}

export class CreateAvailabilityRuleDto {
  @ApiProperty({ example: 'Weekday Morning Schedule' })
  @IsString()
  @MaxLength(160)
  ruleName!: string;

  @ApiPropertyOptional({ enum: ['WEEKLY', 'CUSTOM'], default: 'WEEKLY' })
  @IsOptional()
  @IsIn(['WEEKLY', 'CUSTOM'])
  recurrenceType?: 'WEEKLY' | 'CUSTOM';

  @ApiProperty({ example: '2026-12-01' })
  @IsDateString()
  effectiveFrom!: string;

  @ApiPropertyOptional({ example: '2027-03-01' })
  @IsOptional()
  @IsDateString()
  effectiveUntil?: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @IsString()
  @MaxLength(64)
  timezone!: string;

  @ApiProperty({ type: [AvailabilityWindowInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowInputDto)
  windows!: AvailabilityWindowInputDto[];
}

export class UpdateAvailabilityRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  ruleName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveUntil?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ type: [AvailabilityWindowInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowInputDto)
  windows?: AvailabilityWindowInputDto[];
}

export class CreateAvailabilityExceptionDto {
  @ApiProperty({ enum: EXCEPTION_TYPES })
  @IsIn(EXCEPTION_TYPES)
  exceptionType!: AvailabilityExceptionType;

  @ApiProperty()
  @IsDateString()
  startAt!: string;

  @ApiProperty()
  @IsDateString()
  endAt!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @IsString()
  @MaxLength(64)
  timezone!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateAvailabilityExceptionDto {
  @ApiPropertyOptional({ enum: EXCEPTION_TYPES })
  @IsOptional()
  @IsIn(EXCEPTION_TYPES)
  exceptionType?: AvailabilityExceptionType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AvailabilitySlotsQueryDto {
  @ApiProperty({ example: '2026-12-10' })
  @IsDateString()
  fromDate!: string;

  @ApiProperty({ example: '2026-12-17' })
  @IsDateString()
  toDate!: string;

  @ApiPropertyOptional({ example: 'UTC' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewerTimezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;
}

export class AvailabilityCalendarQueryDto {
  @ApiPropertyOptional({ enum: ['DAY', 'WEEK', 'MONTH'], default: 'WEEK' })
  @IsOptional()
  @IsIn(['DAY', 'WEEK', 'MONTH'])
  view?: 'DAY' | 'WEEK' | 'MONTH';

  @ApiPropertyOptional({ example: '2026-12-10' })
  @IsOptional()
  @IsDateString()
  anchorDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewerTimezone?: string;
}

export class CreateLeaveRequestDto {
  @ApiProperty({ example: '2026-12-24' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-26' })
  @IsDateString()
  endDate!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(500)
  leaveReason!: string;
}

export class AdminLeaveDecisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNotes?: string;
}

export class AdminLeaveQueryDto {
  @ApiPropertyOptional({ enum: LEAVE_STATUSES })
  @IsOptional()
  @IsIn(LEAVE_STATUSES)
  status?: LeaveStatus;
}

export class SessionDurationItemDto {
  @ApiProperty({ example: 60 })
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes!: number;

  @ApiProperty()
  @IsBoolean()
  isEnabled!: boolean;
}

export class UpdateSchedulingPreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10080)
  minimumNoticeMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  maximumBookingDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  bufferMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  maximumSessionsPerDay?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(1440)
  maximumDailyTeachingMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  maximumConsecutiveSessions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ type: [SessionDurationItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SessionDurationItemDto)
  sessionDurations?: SessionDurationItemDto[];
}
