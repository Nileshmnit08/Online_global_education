import { Type } from 'class-transformer';
import {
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
  MinLength,
  ValidateNested,
} from 'class-validator';
import { GUARDIAN_PERMISSION_CODES } from '../parents/interfaces/parents.interfaces';

export class AdminParentListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'PENDING', 'SUSPENDED', 'LOCKED', 'CLOSED'])
  status?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'PENDING_VERIFICATION', 'REJECTED', 'REVOKED'])
  relationshipStatus?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;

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

export class AdminRelationshipListQueryDto {
  @IsOptional()
  @IsIn(['PENDING_VERIFICATION', 'ACTIVE', 'REJECTED', 'REVOKED'])
  accessStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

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

export class AdminParentRequestListQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'])
  status?: string;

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

export class LinkStudentToParentDto {
  @IsUUID('4')
  studentId!: string;

  @IsOptional()
  @IsIn(['LEGAL_GUARDIAN', 'PARENT', 'EMERGENCY_CONTACT'])
  relationshipType?: string = 'LEGAL_GUARDIAN';

  @IsOptional()
  @IsBoolean()
  isPrimaryGuardian?: boolean = false;
}

export class VerifyGuardianRelationshipDto {
  @IsIn(['APPROVE', 'REJECT', 'REQUEST_INFO'])
  decision!: 'APPROVE' | 'REJECT' | 'REQUEST_INFO';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RevokeGuardianRelationshipDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class GuardianPermissionItemDto {
  @IsIn(GUARDIAN_PERMISSION_CODES)
  permissionCode!: string;

  @IsIn(['GRANTED', 'REVOKED'])
  permissionStatus!: 'GRANTED' | 'REVOKED';
}

export class UpdateGuardianPermissionsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GuardianPermissionItemDto)
  permissions!: GuardianPermissionItemDto[];
}
