import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PERMITTED_SELF_REGISTER_ROLES } from '../interfaces/identity.interfaces';

export class RegisterDto {
  @ApiPropertyOptional({ example: 'student@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s\-()]{7,20}$/, { message: 'Invalid mobile number format' })
  mobileNumber?: string;

  @ApiProperty({ minLength: 8, maxLength: 128, example: 'StrongPass#2026' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ enum: PERMITTED_SELF_REGISTER_ROLES, default: 'STUDENT' })
  @IsString()
  @IsIn(PERMITTED_SELF_REGISTER_ROLES, {
    message: 'Initial role must be one of STUDENT, PARENT, or TUTOR',
  })
  role!: string;
}
