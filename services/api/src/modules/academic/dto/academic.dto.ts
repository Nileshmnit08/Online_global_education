import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class AcademicQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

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
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  pathwayId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  curriculumId?: string;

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
  @IsUUID()
  courseId?: string;
}

export class CreateCountryDto {
  @ApiProperty({ example: 'US' })
  @IsString()
  @MaxLength(2)
  isoCode2!: string;

  @ApiProperty({ example: 'USA' })
  @IsString()
  @MaxLength(3)
  isoCode3!: string;

  @ApiProperty({ example: 'United States' })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: '+1' })
  @IsString()
  @MaxLength(10)
  phoneCode!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateEducationSystemDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiProperty({ example: 'IN_SCHOOL' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Indian School Education' })
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateCurriculumDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  educationSystemId?: string;

  @ApiProperty({ example: 'CBSE' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Central Board of Secondary Education' })
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ default: '1.0' })
  @IsOptional()
  @IsString()
  version?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}

export class CreatePathwayDto {
  @ApiProperty({ example: 'VET_PRO' })
  @IsString()
  @MaxLength(64)
  pathwayCode!: string;

  @ApiProperty({ example: 'Veterinary Learning Pathway' })
  @IsString()
  @MaxLength(150)
  pathwayName!: string;

  @ApiProperty({ enum: ['SCHOOL', 'PROFESSIONAL', 'SKILL'] })
  @IsIn(['SCHOOL', 'PROFESSIONAL', 'SKILL'])
  pathwayType!: 'SCHOOL' | 'PROFESSIONAL' | 'SKILL';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: ['GRADE', 'LEVEL', 'COMPETENCY', 'PREREQUISITE'] })
  @IsIn(['GRADE', 'LEVEL', 'COMPETENCY', 'PREREQUISITE'])
  progressionModel!: 'GRADE' | 'LEVEL' | 'COMPETENCY' | 'PREREQUISITE';
}

export class CreateLevelDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  pathwayId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  parentLevelId?: string;

  @ApiProperty({ example: 'FOUNDATION' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Foundation Level' })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sequenceOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateGradeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  curriculumId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  educationLevelId!: string;

  @ApiProperty({ example: 'CLASS_10' })
  @IsString()
  @MaxLength(64)
  gradeCode!: string;

  @ApiProperty({ example: 'Class 10' })
  @IsString()
  @MaxLength(120)
  gradeName!: string;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sequenceOrder?: number;
}

export class CreateSubjectDto {
  @ApiProperty({ example: 'MATH' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Mathematics' })
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ example: 'Mathematics' })
  @IsOptional()
  @IsString()
  subjectCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateSubjectMappingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subjectId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  curriculumId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  pathwayId?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  educationLevelId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isMandatory?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  sequenceOrder?: number;
}

export class CreateCourseDto {
  @ApiProperty({ example: 'MATH_10' })
  @IsString()
  @MaxLength(64)
  courseCode!: string;

  @ApiProperty({ example: 'Mathematics Class 10' })
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subjectId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  educationLevelId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] })
  @IsOptional()
  @IsIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'])
  difficultyLevel?: string;
}

export class CreateAcademicUnitDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courseId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  parentUnitId?: string;

  @ApiProperty({ enum: ['CHAPTER', 'MODULE', 'TOPIC', 'SUBTOPIC'] })
  @IsIn(['CHAPTER', 'MODULE', 'TOPIC', 'SUBTOPIC'])
  unitType!: 'CHAPTER' | 'MODULE' | 'TOPIC' | 'SUBTOPIC';

  @ApiProperty({ example: 'Algebra' })
  @IsString()
  @MaxLength(200)
  unitName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  sequenceOrder?: number;
}

export class CreateLearningObjectiveDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicUnitId!: string;

  @ApiProperty({ example: 'LO_ALG_01' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Solve quadratic equations' })
  @IsString()
  @MaxLength(255)
  objectiveName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  assessmentCriteria?: Record<string, unknown>;
}

export class CreatePrerequisiteDto {
  @ApiProperty({ enum: ['COURSE', 'UNIT', 'OBJECTIVE'] })
  @IsIn(['COURSE', 'UNIT', 'OBJECTIVE'])
  sourceEntityType!: 'COURSE' | 'UNIT' | 'OBJECTIVE';

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceEntityId!: string;

  @ApiProperty({ enum: ['COURSE', 'UNIT', 'OBJECTIVE'] })
  @IsIn(['COURSE', 'UNIT', 'OBJECTIVE'])
  targetEntityType!: 'COURSE' | 'UNIT' | 'OBJECTIVE';

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetEntityId!: string;

  @ApiPropertyOptional({ enum: ['REQUIRED', 'RECOMMENDED'], default: 'REQUIRED' })
  @IsOptional()
  @IsIn(['REQUIRED', 'RECOMMENDED'])
  prerequisiteType?: 'REQUIRED' | 'RECOMMENDED';
}
