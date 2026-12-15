import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class QuestionCountsDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(10) multipleChoice?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(10) shortAnswer?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(10) descriptive?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(10) exercises?: number;
}

/**
 * What the tutor tells the assistant. Nothing here can change a course: there is no status, id of a record to write, or
 * content-to-save field, and unknown properties are rejected by the global validation pipe.
 */
export class GenerateCourseAiDto {
  @ApiProperty() @IsUUID() subjectId!: string;
  @ApiPropertyOptional({ description: 'An existing course of the tutor; checked for ownership.' }) @IsOptional() @IsUUID() courseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() educationLevelId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @ApiPropertyOptional({ description: 'Class or grade the course targets.' }) @IsOptional() @IsString() @MaxLength(100) targetGrade?: string;
  @ApiPropertyOptional({ enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] }) @IsOptional() @IsIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']) studentLevel?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(500) durationHours?: number;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(300, { each: true }) objectives?: string[];
  @ApiPropertyOptional({ description: 'Curriculum or syllabus the course follows.' }) @IsOptional() @IsString() @MaxLength(4000) syllabus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(16) languageCode?: string;
  @ApiPropertyOptional({ type: [String], description: 'Titles of modules already in the builder.' }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(200, { each: true }) existingModules?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) moduleTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) moduleDescription?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) lessonTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(400) lessonObjective?: string;
  @ApiPropertyOptional() @IsOptional() @ValidateNested() @Type(() => QuestionCountsDto) questionCounts?: QuestionCountsDto;
  @ApiPropertyOptional({ description: 'Extra guidance from the tutor.' }) @IsOptional() @IsString() @MaxLength(1000) instructions?: string;
}
