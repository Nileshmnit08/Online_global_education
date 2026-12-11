import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  ONBOARDING_STEP_CODES,
  OnboardingStepCode,
  StepStatus,
} from '../interfaces/students.interfaces';

export class SaveOnboardingDto {
  @ApiProperty({ enum: ONBOARDING_STEP_CODES })
  @IsIn(ONBOARDING_STEP_CODES)
  stepCode!: OnboardingStepCode;

  @ApiProperty({ enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED'] })
  @IsIn(['PENDING', 'IN_PROGRESS', 'COMPLETED'])
  stepStatus!: StepStatus;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  stepPayload?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Set true on REVIEW_COMPLETE to finalize onboarding',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  completeOnboarding?: boolean;
}

export class UpdateStudentSelfProfileDto {
  @ApiPropertyOptional({ example: 'Ananya' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Rao' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: '2009-04-12' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: 'IN' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  countryCode?: string;

  @ApiPropertyOptional({ example: 'Bengaluru' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  preferredLanguage?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class SetActiveContextDto {
  @ApiProperty({ format: 'uuid', description: 'Active student_enrolment_id' })
  @IsUUID()
  enrolmentId!: string;
}

export class UpdateLearningPreferencesDto {
  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  preferredLanguage?: string;

  @ApiPropertyOptional({ enum: ['VIDEO', 'LIVE', 'READING', 'HYBRID'] })
  @IsOptional()
  @IsIn(['VIDEO', 'LIVE', 'READING', 'HYBRID'])
  preferredLearningFormat?: string;

  @ApiPropertyOptional({ enum: ['MORNING', 'AFTERNOON', 'EVENING', 'WEEKEND'] })
  @IsOptional()
  @IsIn(['MORNING', 'AFTERNOON', 'EVENING', 'WEEKEND'])
  preferredStudyTime?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  accessibilityPreferences?: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  notificationPreferences?: Record<string, unknown>;
}
