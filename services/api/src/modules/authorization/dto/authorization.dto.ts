import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { RoleScopeType } from '../interfaces/authorization.interfaces';

export class CreateRoleDto {
  @ApiProperty({ example: 'REGIONAL_COORDINATOR' })
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  @Matches(/^[A-Z0-9_]+$/, { message: 'roleKey must be uppercase alphanumeric with underscores' })
  roleKey!: string;

  @ApiProperty({ example: 'Regional Coordinator' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  roleName!: string;

  @ApiPropertyOptional({ example: 'Coordinates regional academic operations' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: ['PLATFORM', 'ORGANISATION', 'INSTITUTION'], default: 'PLATFORM' })
  @IsIn(['PLATFORM', 'ORGANISATION', 'INSTITUTION'])
  scopeType!: RoleScopeType;
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ example: 'Senior Regional Coordinator' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  roleName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AssignRolePermissionsDto {
  @ApiProperty({ type: [String], example: ['student.view', 'course.view'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissionKeys!: string[];
}

export class AssignUserRoleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roleId!: string;

  @ApiProperty({ enum: ['PLATFORM', 'ORGANISATION', 'INSTITUTION'], default: 'PLATFORM' })
  @IsIn(['PLATFORM', 'ORGANISATION', 'INSTITUTION'])
  scopeType!: RoleScopeType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  organisationId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
