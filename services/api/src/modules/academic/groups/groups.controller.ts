import { Controller, Get, Headers, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { GroupQueryDto } from './dto/groups.dto';
import { GroupsService } from './groups.service';

@ApiTags('Academic Groups')
@ApiBearerAuth()
@Controller('api/v1/academic/groups')
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get groups for current student or instructor' })
  getMyGroups(@CurrentUser() user: AuthenticatedUser) {
    return this.groupsService.getMyGroups(user);
  }

  @Get()
  @ApiOperation({ summary: 'List academic groups with pagination and filtering' })
  listGroups(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GroupQueryDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.listGroups(user, query, actorInstitutionId ?? null);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get group details (members, instructors, or admins)' })
  getGroupDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.getGroupDetails(user, id, actorInstitutionId ?? null);
  }

  @Get(':id/students')
  @ApiOperation({ summary: 'Get group student membership' })
  getGroupMembership(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.getGroupMembership(user, id, actorInstitutionId ?? null);
  }

  @Get(':id/overview')
  @ApiOperation({ summary: 'Get group dashboard overview' })
  getGroupOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.getGroupOverview(user, id, actorInstitutionId ?? null);
  }
}
