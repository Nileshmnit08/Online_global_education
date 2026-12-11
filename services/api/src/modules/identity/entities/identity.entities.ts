import { ApiProperty } from '@nestjs/swagger';

export class IdentityUserView {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true })
  email!: string | null;

  @ApiProperty({ nullable: true })
  mobileNumber!: string | null;

  @ApiProperty()
  accountStatus!: string;

  @ApiProperty({ type: [String] })
  roles!: string[];

  @ApiProperty({ nullable: true })
  emailVerifiedAt!: Date | null;

  @ApiProperty({ nullable: true })
  mobileVerifiedAt!: Date | null;
}

export class AuthResponseView {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty()
  expiresInSeconds!: number;

  @ApiProperty({ type: IdentityUserView })
  user!: IdentityUserView;
}
