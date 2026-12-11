import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateSubjectDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  subjectCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCourseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] })
  @IsOptional()
  @IsIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'])
  difficultyLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedDurationHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  languageCode?: string;
}

export class CreateChapterDto {
  @ApiProperty({ example: 'CH_01' })
  @IsString()
  @MaxLength(64)
  chapterCode!: string;

  @ApiProperty({ example: 'Real Numbers' })
  @IsString()
  @MaxLength(200)
  chapterName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sequenceOrder?: number;

  @ApiPropertyOptional({ default: 60 })
  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedDurationMinutes?: number;
}

export class UpdateChapterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  chapterName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sequenceOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedDurationMinutes?: number;
}

export class CreateTopicDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Parent topic ID for subtopics' })
  @IsOptional()
  @IsUUID()
  parentTopicId?: string;

  @ApiProperty({ example: 'TOP_01' })
  @IsString()
  @MaxLength(64)
  topicCode!: string;

  @ApiProperty({ example: 'Quadratic Formula' })
  @IsString()
  @MaxLength(200)
  topicName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sequenceOrder?: number;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedDurationMinutes?: number;
}

export class UpdateTopicDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentTopicId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  topicName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sequenceOrder?: number;
}

export class CreateTopicObjectiveDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  chapterTopicId!: string;

  @ApiProperty({ example: 'LO_QUAD_01' })
  @IsString()
  @MaxLength(64)
  code!: string;

  @ApiProperty({ example: 'Solve quadratic equations using appropriate methods' })
  @IsString()
  @MaxLength(255)
  objectiveName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    enum: ['KNOWLEDGE', 'UNDERSTANDING', 'APPLICATION', 'ANALYSIS', 'PRACTICAL_SKILL', 'PROFESSIONAL_COMPETENCY'],
    default: 'KNOWLEDGE',
  })
  @IsIn(['KNOWLEDGE', 'UNDERSTANDING', 'APPLICATION', 'ANALYSIS', 'PRACTICAL_SKILL', 'PROFESSIONAL_COMPETENCY'])
  learningDomain!: string;

  @ApiProperty({ enum: ['BASIC', 'INTERMEDIATE', 'ADVANCED'], default: 'BASIC' })
  @IsIn(['BASIC', 'INTERMEDIATE', 'ADVANCED'])
  proficiencyLevel!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  assessmentCriteria?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  competencyIds?: string[];
}

export class CreateCompetencyDto {
  @ApiProperty({ example: 'COMP_ALGEBRA_01' })
  @IsString()
  @MaxLength(64)
  competencyCode!: string;

  @ApiProperty({ example: 'Algebraic Problem Solving' })
  @IsString()
  @MaxLength(200)
  competencyName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: ['KNOWLEDGE', 'PRACTICAL', 'PROFESSIONAL'], default: 'KNOWLEDGE' })
  @IsIn(['KNOWLEDGE', 'PRACTICAL', 'PROFESSIONAL'])
  competencyCategory!: string;
}

export class AddCoursePrerequisiteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  prerequisiteCourseId!: string;

  @ApiProperty({ enum: ['REQUIRED', 'RECOMMENDED'], default: 'REQUIRED' })
  @IsIn(['REQUIRED', 'RECOMMENDED'])
  requirementType!: 'REQUIRED' | 'RECOMMENDED';
}

export class PublishCourseDto {
  @ApiPropertyOptional({ example: 'Initial release of Class 10 Mathematics' })
  @IsOptional()
  @IsString()
  changeSummary?: string;
}
