import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class SendEmailVerificationDto {
  @ApiPropertyOptional({ example: 'student@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string;
}

export class ConfirmEmailVerificationDto {
  @ApiProperty({ description: 'Verification token from email link' })
  @IsString()
  @Length(16, 256)
  token!: string;
}

export class SendMobileOtpDto {
  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9\s\-()]{7,20}$/, { message: 'Invalid international mobile number format' })
  mobileNumber?: string;
}

export class ConfirmMobileOtpDto {
  @ApiProperty({ example: '123456', description: '6-digit numeric OTP' })
  @IsString()
  @Matches(/^[0-9]{6}$/, { message: 'OTP must be a 6-digit code' })
  otp!: string;
}

export class ResendVerificationDto {
  @ApiProperty({ enum: ['EMAIL', 'MOBILE'] })
  @IsIn(['EMAIL', 'MOBILE'])
  type!: 'EMAIL' | 'MOBILE';

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string;
}
