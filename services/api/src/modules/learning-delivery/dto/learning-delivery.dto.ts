import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const SYNC_EVENT_TYPES = [
  'LESSON_STARTED',
  'LESSON_HEARTBEAT',
  'VIDEO_POSITION',
  'DOCUMENT_PAGE',
  'LESSON_COMPLETED',
] as const;

export class StartLessonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  eventId?: string;
}

export class HeartbeatLessonDto {
  @ApiProperty({ description: 'Client-generated idempotency key for this heartbeat event' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  eventId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;

  @ApiProperty({ description: 'ISO-8601 timestamp when the activity occurred on the device' })
  @IsDateString()
  occurredAt!: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(86400)
  videoPositionSeconds?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 120,
    description: 'Incremental watched seconds since last heartbeat (capped server-side)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  deltaWatchedSeconds?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  documentPage?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  contentBlockId?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  progressPercentage?: number;
}

export class CompleteLessonDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  eventId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;

  @ApiProperty()
  @IsDateString()
  occurredAt!: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  videoPositionSeconds?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  documentPage?: number;

  @ApiPropertyOptional({ description: 'Explicit confirmation for text/interactive lessons' })
  @IsOptional()
  @IsBoolean()
  confirmedCompletion?: boolean;
}

export class SyncProgressEventItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  eventId!: string;

  @ApiProperty()
  @IsUUID()
  lessonId!: string;

  @ApiProperty({ enum: SYNC_EVENT_TYPES })
  @IsEnum(SYNC_EVENT_TYPES)
  eventType!: (typeof SYNC_EVENT_TYPES)[number];

  @ApiProperty()
  @IsDateString()
  occurredAt!: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(86400)
  videoPositionSeconds?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  deltaWatchedSeconds?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  documentPage?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  contentBlockId?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  progressPercentage?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  confirmedCompletion?: boolean;
}

export class SyncProgressBatchDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  deviceId!: string;

  @ApiProperty({ type: [SyncProgressEventItemDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncProgressEventItemDto)
  events!: SyncProgressEventItemDto[];
}
