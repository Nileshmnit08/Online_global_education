import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  GUARDIAN_PERMISSION_CODES,
  GUARDIAN_RELATIONSHIP_TYPES,
  GuardianPermissionCode,
} from '../interfaces/parents.interfaces';

export class UpdateParentProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  contactPreferences?: Record<string, unknown>;
}

export class CreateGuardianInvitationDto {
  @ApiProperty({ enum: ['PARENT_TO_STUDENT', 'STUDENT_TO_PARENT'] })
  @IsIn(['PARENT_TO_STUDENT', 'STUDENT_TO_PARENT'])
  direction!: 'PARENT_TO_STUDENT' | 'STUDENT_TO_PARENT';

  @ApiPropertyOptional({ description: 'Target student or guardian email' })
  @IsOptional()
  @IsEmail()
  targetEmail?: string;

  @ApiPropertyOptional({ description: 'Target student or guardian mobile in E.164 format' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  targetMobile?: string;

  @ApiPropertyOptional({ description: 'Optional explicit student ID when student initiates' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiProperty({ example: 'MOTHER', enum: GUARDIAN_RELATIONSHIP_TYPES })
  @IsString()
  @MaxLength(32)
  relationshipType!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimaryGuardian?: boolean;

  @ApiPropertyOptional({ default: 72, minimum: 1, maximum: 720 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  expiresInHours?: number;
}

export class AcceptGuardianInvitationDto {
  @ApiProperty()
  @IsString()
  @MaxLength(256)
  invitationToken!: string;
}

export class VerifyRelationshipDto {
  @ApiPropertyOptional({ example: 'STUDENT_CONFIRMATION' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  verificationMethod?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  evidenceReference?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  grantConsent?: boolean;

  @ApiPropertyOptional({ example: 'v1.0' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  consentVersion?: string;

  @ApiPropertyOptional({ example: 'IN' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  jurisdictionCode?: string;
}

export class GuardianPermissionItemDto {
  @ApiProperty({ enum: GUARDIAN_PERMISSION_CODES })
  @IsIn(GUARDIAN_PERMISSION_CODES)
  permissionCode!: GuardianPermissionCode;

  @ApiProperty({ enum: ['GRANTED', 'REVOKED'] })
  @IsIn(['GRANTED', 'REVOKED'])
  permissionStatus!: 'GRANTED' | 'REVOKED';
}

export class UpdateGuardianPermissionsDto {
  @ApiPropertyOptional({ description: 'Target guardian user ID when student/admin updates a specific guardian' })
  @IsOptional()
  @IsUUID()
  guardianUserId?: string;

  @ApiProperty({ type: [GuardianPermissionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GuardianPermissionItemDto)
  permissions!: GuardianPermissionItemDto[];
}

export class RecordGuardianConsentDto {
  @ApiProperty({ example: 'PARENTAL_LINKING' })
  @IsString()
  @MaxLength(64)
  consentType!: string;

  @ApiProperty({ example: 'v1.0' })
  @IsString()
  @MaxLength(32)
  consentVersion!: string;

  @ApiProperty({ enum: ['GRANTED', 'WITHDRAWN'] })
  @IsIn(['GRANTED', 'WITHDRAWN'])
  consentStatus!: 'GRANTED' | 'WITHDRAWN';

  @ApiPropertyOptional({ example: 'IN' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  jurisdictionCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  evidenceReference?: string;
}

export class RevokeRelationshipDto {
  @ApiPropertyOptional({ description: 'Optional guardian user ID when student revokes a specific guardian' })
  @IsOptional()
  @IsUUID()
  guardianUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class MonitoringQueryDto {
  @ApiPropertyOptional({ description: 'Academic context (student_enrolments.id)' })
  @IsOptional()
  @IsUUID()
  enrolmentId?: string;

  @ApiPropertyOptional({ description: 'Optional student ID for /parents/me/dashboard' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({
    description:
      'EDU-PAR-PERF-001: comma-separated dashboard sections to build for /parents/me/dashboard (overview, attendance, '
      + 'assignments, results, progress, upcoming). Omitted: all of them. Unrequested sections come back as null.',
    example: 'overview,upcoming',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/^(overview|attendance|assignments|results|progress|upcoming)(,(overview|attendance|assignments|results|progress|upcoming))*$/, {
    message: 'sections must be a comma-separated list of: overview, attendance, assignments, results, progress, upcoming',
  })
  sections?: string;

  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  toDate?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class UpdateParentDashboardPreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultStudentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultAcademicContextId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  preferredDashboardLayout?: Record<string, unknown>;
}
