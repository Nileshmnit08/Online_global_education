import { ApiProperty } from '@nestjs/swagger';

export class GenericRecoveryAckView {
  @ApiProperty()
  accepted!: boolean;

  @ApiProperty()
  message!: string;
}

export class ResetTokenValidationView {
  @ApiProperty()
  valid!: boolean;
}

export class RecoveryOtpVerifiedView {
  @ApiProperty()
  verified!: boolean;

  @ApiProperty({ description: 'Short-lived reset token to complete password change' })
  resetToken!: string;
}

export class PasswordSecurityEventView {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  eventType!: string;

  @ApiProperty({ nullable: true })
  ipAddress!: string | null;

  @ApiProperty({ nullable: true })
  userAgent!: string | null;

  @ApiProperty()
  createdAt!: Date;
}
