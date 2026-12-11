import { ApiProperty } from '@nestjs/swagger';

export class RoleView {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  roleKey!: string;

  @ApiProperty()
  roleName!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['PLATFORM', 'ORGANISATION', 'INSTITUTION'] })
  scopeType!: string;

  @ApiProperty()
  isSystem!: boolean;

  @ApiProperty()
  isActive!: boolean;
}

export class PermissionView {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  permissionKey!: string;

  @ApiProperty()
  module!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;
}

export class AccessProfileView {
  @ApiProperty()
  userId!: string;

  @ApiProperty()
  activeContext!: {
    roleKey: string | null;
    institutionId: string | null;
    organisationId: string | null;
  };

  @ApiProperty({ type: [String] })
  permissions!: string[];

  @ApiProperty()
  roles!: unknown[];
}
