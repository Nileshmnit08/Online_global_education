import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminParentListQueryDto,
  AdminParentRequestListQueryDto,
  AdminRelationshipListQueryDto,
  LinkStudentToParentDto,
  RevokeGuardianRelationshipDto,
  UpdateGuardianPermissionsDto,
  VerifyGuardianRelationshipDto,
} from './admin-parents.dto';
import { AdminParentsService } from './admin-parents.service';

@ApiTags('Admin Parent & Guardian Management')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')
@RequirePermissions('parent.view')
@Controller('api/v1/admin/parents')
export class AdminParentsController {
  constructor(private readonly parents: AdminParentsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get parent directory and guardian relationship summary counts' })
  getSummary() {
    return this.parents.getSummary();
  }

  @Get('relationships')
  @ApiOperation({ summary: 'List parent-student relationships by verification status' })
  listRelationships(@Query() query: AdminRelationshipListQueryDto) {
    return this.parents.listRelationships(query);
  }

  @Get('requests')
  @ApiOperation({ summary: 'List guardian linking invitations and parent requests' })
  listParentRequests(@Query() query: AdminParentRequestListQueryDto) {
    return this.parents.listParentRequests(query);
  }

  @Get()
  @ApiOperation({ summary: 'List and search parent accounts with linked student counts' })
  listParents(@Query() query: AdminParentListQueryDto) {
    return this.parents.listParents(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get parent profile, linked students, verification, permissions, and audit history' })
  getParentDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.parents.getParentDetail(id);
  }

  @Post(':id/students')
  @ApiOperation({ summary: 'Link an existing student to a parent (starts as PENDING_VERIFICATION)' })
  linkStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkStudentToParentDto,
  ) {
    return this.parents.linkStudent(actor.userId, id, dto);
  }

  @Post(':id/relationships/:relationshipId/verify')
  @ApiOperation({ summary: 'Approve, reject, or request info on a parent-student relationship' })
  verifyRelationship(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Body() dto: VerifyGuardianRelationshipDto,
  ) {
    return this.parents.verifyRelationship(actor.userId, id, relationshipId, dto);
  }

  @Post(':id/relationships/:relationshipId/revoke')
  @ApiOperation({ summary: 'Revoke a parent-student relationship and immediately revoke academic permissions' })
  revokeRelationship(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Body() dto: RevokeGuardianRelationshipDto,
  ) {
    return this.parents.revokeRelationship(actor.userId, id, relationshipId, dto);
  }

  @Put(':id/relationships/:relationshipId/permissions')
  @ApiOperation({ summary: 'Update student-specific academic access permissions for a verified guardian relationship' })
  updatePermissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Body() dto: UpdateGuardianPermissionsDto,
  ) {
    return this.parents.updatePermissions(actor.userId, id, relationshipId, dto);
  }
}
