import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt, IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

// Must match the lesson_content_blocks_block_type_check constraint; any other value would be a 500 from the database.
export const CONTENT_BLOCK_TYPES = [
  'TEXT',
  'VIDEO',
  'AUDIO',
  'PDF',
  'DOCUMENT',
  'PRESENTATION',
  'IMAGE',
  'EXTERNAL_LINK',
  'DOWNLOADABLE',
  'INTERACTIVE',
] as const;

export const LESSON_TYPES = [
  'VIDEO',
  'TEXT',
  'DOCUMENT',
  'AUDIO',
  'INTERACTIVE',
  'PRACTICE',
  'MIXED',
] as const;

export const RESOURCE_TYPES = [
  'VIDEO',
  'AUDIO',
  'PDF',
  'SLIDES',
  'WORKSHEET',
  'IMAGE',
  'REFERENCE_LINK',
  'CODE_ARCHIVE',
  'DATASET',
] as const;

export const RESOURCE_ACCESS_LEVELS = [
  'PUBLIC_PREVIEW',
  'ENROLLED',
  'TUTOR_ONLY',
  'ADMIN_ONLY',
  'INSTITUTION_ONLY',
] as const;

export const SCAN_STATUSES = ['PENDING', 'CLEAN', 'INFECTED', 'FAILED'] as const;

export const REVIEW_CONTENT_TYPES = ['VERSION', 'MODULE', 'LESSON', 'RESOURCE'] as const;

export const CATALOGUE_SORTS = ['newest', 'title', 'shortest'] as const;

export class CourseCatalogueQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  curriculumId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  pathwayId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  educationLevelId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  languageCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  difficultyLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @ApiPropertyOptional({ enum: CATALOGUE_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(CATALOGUE_SORTS)
  sort?: (typeof CATALOGUE_SORTS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateCourseVersionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeSummary?: string;

  @ApiPropertyOptional({ description: 'Source published/existing version ID to clone structure from' })
  @IsOptional()
  @IsUUID()
  cloneFromVersionId?: string;
}

export class CreateCourseModuleDto {
  @ApiPropertyOptional({ description: 'Target draft course version ID; defaults to latest editable draft' })
  @IsOptional()
  @IsUUID()
  courseVersionId?: string;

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
  @IsUUID()
  academicUnitId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sequenceNumber?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  estimatedDurationMinutes?: number;
}

export class UpdateCourseModuleDto {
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
  @IsUUID()
  academicUnitId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  estimatedDurationMinutes?: number;
}

export class ReorderEntityDto {
  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  sequenceNumber!: number;
}

export class LessonContentBlockInputDto {
  @ApiProperty({ enum: CONTENT_BLOCK_TYPES })
  @IsEnum(CONTENT_BLOCK_TYPES)
  blockType!: (typeof CONTENT_BLOCK_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  contentPayload!: Record<string, unknown>;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sequenceNumber!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;
}

export class CreateCourseLessonDto {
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

  @ApiProperty({ enum: LESSON_TYPES })
  @IsEnum(LESSON_TYPES)
  lessonType!: (typeof LESSON_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sequenceNumber?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  durationMinutes?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPreview?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  learningObjectives?: string[];

  @ApiPropertyOptional({ type: [LessonContentBlockInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => LessonContentBlockInputDto)
  contentBlocks?: LessonContentBlockInputDto[];
}

export class UpdateCourseLessonDto {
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

  @ApiPropertyOptional({ enum: LESSON_TYPES })
  @IsOptional()
  @IsEnum(LESSON_TYPES)
  lessonType?: (typeof LESSON_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  durationMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPreview?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  learningObjectives?: string[];

  @ApiPropertyOptional({ type: [LessonContentBlockInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => LessonContentBlockInputDto)
  contentBlocks?: LessonContentBlockInputDto[];
}

export class InitiateResourceUploadDto {
  @ApiProperty({ enum: RESOURCE_TYPES })
  @IsEnum(RESOURCE_TYPES)
  resourceType!: (typeof RESOURCE_TYPES)[number];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  checksumSha256?: string;

  @ApiPropertyOptional({ enum: RESOURCE_ACCESS_LEVELS, default: 'ENROLLED' })
  @IsOptional()
  @IsEnum(RESOURCE_ACCESS_LEVELS)
  accessLevel?: (typeof RESOURCE_ACCESS_LEVELS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  institutionId?: string;
}

export class CompleteResourceUploadDto {
  @ApiProperty()
  @IsUUID()
  resourceId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  checksumSha256?: string;

  @ApiPropertyOptional({ enum: SCAN_STATUSES })
  @IsOptional()
  @IsEnum(SCAN_STATUSES)
  scanStatus?: (typeof SCAN_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  durationSeconds?: number;
}

export class CreateExternalResourceDto {
  @ApiProperty({ enum: RESOURCE_TYPES, default: 'REFERENCE_LINK' })
  @IsEnum(RESOURCE_TYPES)
  resourceType!: (typeof RESOURCE_TYPES)[number];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  externalUrl!: string;

  @ApiPropertyOptional({ enum: RESOURCE_ACCESS_LEVELS, default: 'ENROLLED' })
  @IsOptional()
  @IsEnum(RESOURCE_ACCESS_LEVELS)
  accessLevel?: (typeof RESOURCE_ACCESS_LEVELS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  institutionId?: string;
}

export class UpdateLearningResourceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  externalUrl?: string;

  @ApiPropertyOptional({ enum: RESOURCE_ACCESS_LEVELS })
  @IsOptional()
  @IsEnum(RESOURCE_ACCESS_LEVELS)
  accessLevel?: (typeof RESOURCE_ACCESS_LEVELS)[number];

  @ApiPropertyOptional({ enum: SCAN_STATUSES })
  @IsOptional()
  @IsEnum(SCAN_STATUSES)
  scanStatus?: (typeof SCAN_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  status?: string;
}

export class AttachResourceToLessonDto {
  @ApiProperty()
  @IsUUID()
  resourceId!: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  displayOrder?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDownloadable?: boolean;
}

export class ListResourcesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  resourceType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  scanStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class SubmitContentReviewDto {
  @ApiProperty({ enum: REVIEW_CONTENT_TYPES })
  @IsEnum(REVIEW_CONTENT_TYPES)
  contentType!: (typeof REVIEW_CONTENT_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseVersionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class DecideContentReviewDto {
  @ApiPropertyOptional({ enum: REVIEW_CONTENT_TYPES, default: 'VERSION' })
  @IsOptional()
  @IsEnum(REVIEW_CONTENT_TYPES)
  contentType?: (typeof REVIEW_CONTENT_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewNotes?: string;
}

export class PublishVersionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  releaseNotes?: string;
}
