import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AcademicGroupStatus, AcademicGroupType } from '../groups.interfaces';

export class GroupQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['CLASSROOM', 'BATCH', 'COHORT', 'STUDY_GROUP', 'ONE_TO_ONE'] })
  @IsOptional()
  @IsIn(['CLASSROOM', 'BATCH', 'COHORT', 'STUDY_GROUP', 'ONE_TO_ONE'])
  groupType?: AcademicGroupType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'FULL', 'COMPLETED', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'ACTIVE', 'FULL', 'COMPLETED', 'ARCHIVED'])
  status?: AcademicGroupStatus;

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
}

export class CreateGroupDto {
  @ApiProperty({ example: 'CLS_10_A' })
  @IsString()
  @MaxLength(64)
  groupCode!: string;

  @ApiProperty({ example: 'Class 10-A' })
  @IsString()
  @MaxLength(200)
  groupName!: string;

  @ApiProperty({ enum: ['CLASSROOM', 'BATCH', 'COHORT', 'STUDY_GROUP', 'ONE_TO_ONE'] })
  @IsIn(['CLASSROOM', 'BATCH', 'COHORT', 'STUDY_GROUP', 'ONE_TO_ONE'])
  groupType!: AcademicGroupType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  educationLevelId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  pathwayId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  parentGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: 40 })
  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowSelfJoin?: boolean;
}

export class UpdateGroupDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  groupName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;

  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'FULL', 'COMPLETED', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'ACTIVE', 'FULL', 'COMPLETED', 'ARCHIVED'])
  status?: AcademicGroupStatus;
}

export class StudentAllocationItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  enrolmentId?: string;

  @ApiPropertyOptional({ enum: ['STUDENT', 'LEADER'], default: 'STUDENT' })
  @IsOptional()
  @IsIn(['STUDENT', 'LEADER'])
  membershipRole?: 'STUDENT' | 'LEADER';
}

export class AllocateStudentsDto {
  @ApiProperty({ type: [StudentAllocationItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StudentAllocationItemDto)
  students!: StudentAllocationItemDto[];
}

export class TransferGroupStudentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  toGroupId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AssignInstructorDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  instructorId!: string;

  @ApiProperty({ enum: ['PRIMARY', 'ASSISTANT', 'SUBSTITUTE'], default: 'PRIMARY' })
  @IsIn(['PRIMARY', 'ASSISTANT', 'SUBSTITUTE'])
  instructorRole!: 'PRIMARY' | 'ASSISTANT' | 'SUBSTITUTE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  assignedFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  assignedTo?: string;
}

export class MapGroupSubjectDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subjectId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  instructorId?: string;
}
