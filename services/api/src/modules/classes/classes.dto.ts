import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export const CLASS_TABS = ['today', 'upcoming', 'completed', 'cancelled', 'review'] as const;
export const CLASS_STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class TimeZoneQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class ClassListQueryDto extends TimeZoneQueryDto {
  @IsOptional() @IsIn(CLASS_TABS) tab?: (typeof CLASS_TABS)[number];
  @IsOptional() @IsIn(CLASS_STATUSES) status?: (typeof CLASS_STATUSES)[number];
  @IsOptional() @IsUUID() courseId?: string;
  /** Administrators only; refused for students and tutors. */
  @IsOptional() @IsUUID() tutorId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class SlotRangeQueryDto {
  @Matches(DATE) from!: string;
  @Matches(DATE) to!: string;
  @Type(() => Number) @IsInt() @Min(15) @Max(480) durationMinutes!: number;
}

export class SlotQueryDto extends SlotRangeQueryDto {
  @IsUUID() courseId!: string;
  /** A student names the tutor; a tutor names the student. */
  @IsOptional() @IsUUID() tutorId?: string;
  @IsOptional() @IsUUID() studentId?: string;
}

export class CreateClassDto {
  @IsUUID() courseId!: string;
  @IsOptional() @IsUUID() tutorId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsIn(['PRIVATE', 'GROUP']) bookingType?: 'PRIVATE' | 'GROUP';
  @IsOptional() @IsIn(['ONLINE', 'OFFLINE']) deliveryFormat?: 'ONLINE' | 'OFFLINE';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) maxCapacity?: number;
  @IsOptional() @IsUUID() tutorServiceId?: string;
  @IsOptional() @IsString() @MaxLength(200) venueName?: string;
  @IsOptional() @IsString() @MaxLength(1000) venueAddress?: string;
  @IsOptional() @IsString() @MaxLength(1000) venueInstructions?: string;
  @IsISO8601() startAt!: string;
  @IsInt() @Min(15) @Max(480) durationMinutes!: number;
  @IsOptional() @IsString() @MaxLength(200) @Matches(/\S/, { message: 'title must not be blank' }) title?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(500) meetingUrl?: string;
}

export class GroupSessionsQueryDto {
  @IsOptional() @IsUUID() courseId?: string;
  @IsOptional() @IsIn(['ONLINE', 'OFFLINE']) deliveryFormat?: 'ONLINE' | 'OFFLINE';
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class RescheduleClassDto {
  @IsISO8601() startAt!: string;
  @IsInt() @Min(15) @Max(480) durationMinutes!: number;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CancelClassDto {
  @IsString() @MaxLength(500) @Matches(/\S/, { message: 'Give a reason for cancelling' }) reason!: string;
}

export class MeetingLinkDto {
  /** Empty removes the link. */
  @IsString() @MaxLength(500) meetingUrl!: string;
}

export class UpdateClassDto {
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(500) meetingUrl?: string;
}
