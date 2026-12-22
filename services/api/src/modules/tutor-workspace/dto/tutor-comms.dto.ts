import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength,
} from 'class-validator';

export const COMMS_TYPES = ['FEE_REMINDER', 'ASSESSMENT_REPORT', 'CUSTOM'] as const;
export type CommsType = (typeof COMMS_TYPES)[number];
/** One request may address this many students; larger batches must be split (and each still needs confirmation). */
export const COMMS_MAX_STUDENTS = 50;
/** Messages one tutor may send in 24 hours, across all requests. */
export const COMMS_DAILY_LIMIT = 300;
export const COMMS_TITLE_MAX = 120;
export const COMMS_MESSAGE_MAX = 1000;

export class TutorCommsRecipientsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  pageSize?: number;
}

export class TutorCommsHistoryQueryDto {
  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  pageSize?: number;
}

export class TutorCommsExamsQueryDto {
  @ApiProperty() @IsUUID()
  studentId!: string;
}

export class TutorCommsSendDto {
  @ApiProperty({ enum: COMMS_TYPES }) @IsIn(COMMS_TYPES as unknown as string[])
  type!: CommsType;

  @ApiProperty({ type: [String], description: `1 to ${COMMS_MAX_STUDENTS} of the tutor's own students` })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(COMMS_MAX_STUDENTS) @ArrayUnique() @IsUUID('all', { each: true })
  studentIds!: string[];

  @ApiProperty({ description: 'Client-generated; re-sending the same request never notifies a parent twice' }) @IsUUID()
  requestId!: string;

  @ApiPropertyOptional({ description: 'Required for a custom notification' }) @IsOptional() @IsString() @MinLength(1) @MaxLength(COMMS_TITLE_MAX)
  title?: string;

  @ApiPropertyOptional({ description: 'The editable text. Optional note for an assessment report.' }) @IsOptional() @IsString() @MaxLength(COMMS_MESSAGE_MAX)
  message?: string;

  @ApiPropertyOptional({ description: 'Assessment report: the examination whose published result is shared' }) @IsOptional() @IsUUID()
  examinationId?: string;

  @ApiPropertyOptional({ description: 'Must be true when more than one student is addressed' }) @IsOptional() @IsBoolean()
  confirmBulk?: boolean;
}
