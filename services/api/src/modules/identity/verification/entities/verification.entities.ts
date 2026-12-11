import { ApiProperty } from '@nestjs/swagger';

export class VerificationDispatchView {
  @ApiProperty()
  verificationType!: 'EMAIL' | 'MOBILE';

  @ApiProperty()
  deliveryStatus!: 'QUEUED' | 'SENT' | 'FAILED';

  @ApiProperty()
  expiresAt!: Date;

  @ApiProperty()
  cooldownSeconds!: number;
}

export class VerificationStatusView {
  @ApiProperty({ enum: ['PENDING', 'VERIFIED'] })
  emailStatus!: 'PENDING' | 'VERIFIED';

  @ApiProperty({ nullable: true })
  emailVerifiedAt!: Date | null;

  @ApiProperty({ enum: ['PENDING', 'VERIFIED'] })
  mobileStatus!: 'PENDING' | 'VERIFIED';

  @ApiProperty({ nullable: true })
  mobileVerifiedAt!: Date | null;
}
