import { Type } from 'class-transformer';
import {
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
  MinLength,
} from 'class-validator';

export class AdminStudentListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'PENDING', 'SUSPENDED', 'LOCKED', 'CLOSED'])
  status?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'COMPLETED', 'PENDING', 'WITHDRAWN', 'DROPPED'])
  enrolmentStatus?: string;

  @IsOptional()
  @IsDateString()
  registeredFrom?: string;

  @IsOptional()
  @IsDateString()
  registeredTo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}

export const RELATIONSHIP_TYPES = ['LEGAL_GUARDIAN', 'PARENT', 'EMERGENCY_CONTACT'] as const;

export class LinkParentDto {
  @IsUUID('4')
  parentUserId!: string;

  @IsOptional()
  @IsIn(RELATIONSHIP_TYPES)
  relationshipType?: string = 'LEGAL_GUARDIAN';

  @IsOptional()
  @IsBoolean()
  isPrimaryGuardian?: boolean = false;
}

export class RevokeParentLinkDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class AdminEnrollStudentDto {
  @IsUUID('4')
  courseId!: string;
}

export class WithdrawEnrollmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
