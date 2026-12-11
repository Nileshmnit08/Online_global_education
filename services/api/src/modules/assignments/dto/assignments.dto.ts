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

export const ASSIGNMENT_TYPES = [
  'WRITTEN_HOMEWORK',
  'MATH_PROBLEM_SOLVING',
  'SCIENCE_PRACTICAL',
  'MULTIPLE_FILE',
  'HANDWRITTEN_ANSWER',
  'IMAGE_BASED',
  'AUDIO_ANSWER',
  'VIDEO_RESPONSE',
  'DOCUMENT_BASED',
  'PROJECT_WORK',
] as const;

export const TARGET_TYPES = [
  'STUDENT',
  'ACADEMIC_GROUP',
  'CLASS',
  'COURSE_ENROLMENT',
] as const;

export const FILE_CATEGORIES = [
  'DOCUMENT',
  'HANDWRITTEN_PAGE',
  'IMAGE',
  'AUDIO',
  'VIDEO',
] as const;

export class AssignmentTargetInputDto {
  @ApiProperty({ enum: TARGET_TYPES })
  @IsEnum(TARGET_TYPES)
  targetType!: (typeof TARGET_TYPES)[number];

  @ApiProperty()
  @IsUUID()
  targetId!: string;
}

export class AssignmentResourceInputDto {
  @ApiProperty()
  @IsUUID()
  resourceId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  displayTitle?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sequenceNumber?: number;
}

export class CreateAssignmentDto {
  @ApiProperty()
  @IsUUID()
  courseId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseVersionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  instructions?: string;

  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  @IsEnum(ASSIGNMENT_TYPES)
  assignmentType!: (typeof ASSIGNMENT_TYPES)[number];

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000)
  maximumMarks!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  passingMarks?: number;

  @ApiProperty()
  @IsDateString()
  startAt!: string;

  @ApiProperty()
  @IsDateString()
  dueAt!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowLateSubmission?: boolean;

  @ApiPropertyOptional({ default: 'BLOCK' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  lateSubmissionPolicy?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowResubmission?: boolean;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  maximumAttempts?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional({ type: [AssignmentTargetInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AssignmentTargetInputDto)
  targets?: AssignmentTargetInputDto[];

  @ApiPropertyOptional({ type: [AssignmentResourceInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AssignmentResourceInputDto)
  resources?: AssignmentResourceInputDto[];
}

export class UpdateAssignmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  instructions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  maximumMarks?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowLateSubmission?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  lateSubmissionPolicy?: string;
}

export class SubmissionFileInputDto {
  @ApiProperty()
  @IsUUID()
  resourceId!: string;

  @ApiProperty({ enum: FILE_CATEGORIES })
  @IsEnum(FILE_CATEGORIES)
  fileCategory!: (typeof FILE_CATEGORIES)[number];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  displayName!: string;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sequenceNumber!: number;
}

export class UpsertSubmissionDraftDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50000)
  writtenAnswer?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  submissionComments?: string;

  @ApiPropertyOptional({ type: [SubmissionFileInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SubmissionFileInputDto)
  files?: SubmissionFileInputDto[];
}

export class EvaluateSubmissionDto {
  @ApiProperty({ minimum: 0 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  marksObtained!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  feedback?: string;

  @ApiPropertyOptional({ description: 'Private tutor-only notes; never exposed to students/parents' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  privateNotes?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  publish?: boolean;
}

export class ReturnForRevisionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  revisionInstructions!: string;
}

export class InitiateAssignmentUploadDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  mimeType!: string;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fileSizeBytes!: number;

  @ApiProperty({ enum: ['PDF', 'WORKSHEET', 'SLIDES', 'IMAGE', 'AUDIO', 'VIDEO'] })
  @IsEnum(['PDF', 'WORKSHEET', 'SLIDES', 'IMAGE', 'AUDIO', 'VIDEO'])
  resourceType!: 'PDF' | 'WORKSHEET' | 'SLIDES' | 'IMAGE' | 'AUDIO' | 'VIDEO';
}

export class CompleteAssignmentUploadDto {
  @ApiProperty()
  @IsUUID()
  resourceId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  checksumSha256?: string;

  @ApiPropertyOptional({ enum: ['PENDING', 'CLEAN', 'INFECTED', 'FAILED'] })
  @IsOptional()
  @IsEnum(['PENDING', 'CLEAN', 'INFECTED', 'FAILED'])
  scanStatus?: 'PENDING' | 'CLEAN' | 'INFECTED' | 'FAILED';
}
