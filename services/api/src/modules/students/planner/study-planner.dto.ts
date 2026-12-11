import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  LEARNING_GOAL_STATUSES,
  LEARNING_GOAL_TYPES,
  LearningGoalStatus,
  LearningGoalType,
  STUDY_ACTIVITY_STATUSES,
  STUDY_ACTIVITY_TYPES,
  STUDY_PRIORITIES,
  STUDY_REMINDER_TYPES,
  StudyActivityStatus,
  StudyActivityType,
  StudyPriority,
  StudyReminderType,
} from './study-planner.interfaces';

export class StudyPlanQueryDto {
  @ApiPropertyOptional({ enum: ['DAILY', 'WEEKLY', 'MONTHLY'], default: 'WEEKLY' })
  @IsOptional()
  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY'])
  view?: 'DAILY' | 'WEEKLY' | 'MONTHLY';

  @ApiPropertyOptional({ example: '2026-12-10' })
  @IsOptional()
  @IsDateString()
  anchorDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicContextId?: string;
}

export class CreateStudyActivityDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicContextId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicUnitId?: string;

  @ApiProperty({ enum: STUDY_ACTIVITY_TYPES, default: 'SELF_STUDY' })
  @IsIn(STUDY_ACTIVITY_TYPES)
  activityType!: StudyActivityType;

  @ApiPropertyOptional({ enum: STUDY_PRIORITIES, default: 'MEDIUM' })
  @IsOptional()
  @IsIn(STUDY_PRIORITIES)
  priority?: StudyPriority;

  @ApiProperty()
  @IsDateString()
  scheduledStartAt!: string;

  @ApiProperty()
  @IsDateString()
  scheduledEndAt!: string;

  @ApiPropertyOptional({ default: 'UTC' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;
}

export class UpdateStudyActivityDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: STUDY_ACTIVITY_TYPES })
  @IsOptional()
  @IsIn(STUDY_ACTIVITY_TYPES)
  activityType?: StudyActivityType;

  @ApiPropertyOptional({ enum: STUDY_PRIORITIES })
  @IsOptional()
  @IsIn(STUDY_PRIORITIES)
  priority?: StudyPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledStartAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledEndAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ enum: STUDY_ACTIVITY_STATUSES })
  @IsOptional()
  @IsIn(STUDY_ACTIVITY_STATUSES)
  activityStatus?: StudyActivityStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;
}

export class CreateLearningGoalDto {
  @ApiProperty({ enum: LEARNING_GOAL_TYPES })
  @IsIn(LEARNING_GOAL_TYPES)
  goalType!: LearningGoalType;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicContextId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.1)
  targetValue!: number;

  @ApiPropertyOptional({ default: 'HOURS' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  measurementUnit?: string;

  @ApiProperty()
  @IsDateString()
  startDate!: string;

  @ApiProperty()
  @IsDateString()
  targetDate!: string;

  @ApiPropertyOptional({ enum: ['MANUAL', 'TRUSTED_MODULE'], default: 'MANUAL' })
  @IsOptional()
  @IsIn(['MANUAL', 'TRUSTED_MODULE'])
  completionSource?: 'MANUAL' | 'TRUSTED_MODULE';
}

export class UpdateLearningGoalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  currentValue?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  targetValue?: number;

  @ApiPropertyOptional({ enum: LEARNING_GOAL_STATUSES })
  @IsOptional()
  @IsIn(LEARNING_GOAL_STATUSES)
  goalStatus?: LearningGoalStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  targetDate?: string;
}

export class StartStudySessionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicContextId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studyActivityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class StopStudySessionDto {
  @ApiPropertyOptional({ description: 'Optional elapsed active seconds (capped by wall-clock elapsed)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  activeDurationSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RecordManualStudySessionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicContextId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studyActivityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiProperty()
  @IsDateString()
  startedAt!: string;

  @ApiProperty()
  @IsDateString()
  endedAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ActivityHistoryQueryDto {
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
  academicContextId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eventType?: string;
}

export class ReminderPreferenceItemDto {
  @ApiProperty({ enum: STUDY_REMINDER_TYPES })
  @IsIn(STUDY_REMINDER_TYPES)
  reminderType!: StudyReminderType;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({ default: 15, minimum: 0, maximum: 1440 })
  @IsInt()
  @Min(0)
  @Max(1440)
  reminderOffsetMinutes!: number;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  quietHoursStart?: string | null;

  @ApiPropertyOptional({ example: '07:00' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  quietHoursEnd?: string | null;

  @ApiProperty({ default: 'UTC' })
  @IsString()
  @MaxLength(64)
  timezone!: string;
}

export class UpdateStudyRemindersDto {
  @ApiProperty({ type: [ReminderPreferenceItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReminderPreferenceItemDto)
  preferences!: ReminderPreferenceItemDto[];
}
