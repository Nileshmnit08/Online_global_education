import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const COURSE_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
/** The list can also be filtered to courses with a version waiting for review. */
export const LIST_STATUSES = [...COURSE_STATUSES, 'IN_REVIEW'] as const;
export const DIFFICULTY_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Optional, but an explicit null is rejected rather than written to a required column. */
const present = (_: unknown, value: unknown) => value !== undefined;

export class AdminCourseListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(LIST_STATUSES)
  status?: (typeof LIST_STATUSES)[number];

  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsUUID()
  educationLevelId?: string;

  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CourseEnrolmentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateAdminCourseDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title!: string;

  @IsUUID()
  subjectId!: string;

  @IsUUID()
  educationLevelId!: string;

  @ValidateIf(present)
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ValidateIf(present)
  @IsIn(DIFFICULTY_LEVELS)
  difficultyLevel?: (typeof DIFFICULTY_LEVELS)[number];

  @ValidateIf(present)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  estimatedDurationHours?: number;

  @ValidateIf(present)
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/, { message: 'languageCode must look like "en" or "en-IN"' })
  languageCode?: string;

  @ValidateIf(present)
  @Transform(trim)
  @Matches(/^[A-Za-z0-9_-]{3,64}$/, { message: 'courseCode may use letters, numbers, - and _' })
  courseCode?: string;

  /** null removes the assigned tutor. */
  @IsOptional()
  @IsUUID()
  tutorId?: string | null;

  @ValidateIf(present)
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  prerequisiteCourseIds?: string[];
}

export class UpdateAdminCourseDto {
  @ValidateIf(present)
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title?: string;

  @ValidateIf(present)
  @IsUUID()
  subjectId?: string;

  @ValidateIf(present)
  @IsUUID()
  educationLevelId?: string;

  @ValidateIf(present)
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ValidateIf(present)
  @IsIn(DIFFICULTY_LEVELS)
  difficultyLevel?: (typeof DIFFICULTY_LEVELS)[number];

  @ValidateIf(present)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  estimatedDurationHours?: number;

  @ValidateIf(present)
  @Matches(/^[a-z]{2}(-[A-Z]{2})?$/, { message: 'languageCode must look like "en" or "en-IN"' })
  languageCode?: string;

  @IsOptional()
  @IsUUID()
  tutorId?: string | null;

  @ValidateIf(present)
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  prerequisiteCourseIds?: string[];
}

export class CreateCatalogueSubjectDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ValidateIf(present)
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  category?: string;
}

export class CreateCatalogueLevelDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsUUID()
  pathwayId!: string;
}
