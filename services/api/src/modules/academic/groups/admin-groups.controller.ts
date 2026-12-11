import {
  Body,
  Controller,
  Delete,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/auth.decorators';
import { RequirePermissions } from '../../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AllocateStudentsDto,
  AssignInstructorDto,
  CreateGroupDto,
  MapGroupSubjectDto,
  TransferGroupStudentDto,
  UpdateGroupDto,
} from './dto/groups.dto';
import { GroupsService } from './groups.service';

@ApiTags('Admin Academic Groups')
@ApiBearerAuth()
@Controller('api/v1/admin/academic/groups')
export class AdminGroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @RequirePermissions('group.manage')
  @Post()
  @ApiOperation({ summary: 'Create classroom, batch, cohort, study group, or 1-to-1 group' })
  createGroup(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateGroupDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.createGroup(actor, dto, actorInstitutionId ?? null);
  }

  @RequirePermissions('group.manage')
  @Put(':id')
  @ApiOperation({ summary: 'Update group metadata or capacity' })
  updateGroup(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGroupDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.updateGroup(actor, id, dto, actorInstitutionId ?? null);
  }

  @RequirePermissions('group.manage')
  @Post(':id/activate')
  @ApiOperation({ summary: 'Activate group for student allocation' })
  activateGroup(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.activateGroup(actor, id, actorInstitutionId ?? null);
  }

  @RequirePermissions('group.manage')
  @Post(':id/students')
  @ApiOperation({ summary: 'Allocate one or more students to group' })
  allocateStudents(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AllocateStudentsDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.allocateStudents(actor, id, dto, actorInstitutionId ?? null);
  }

  @RequirePermissions('group.manage')
  @Delete(':id/students/:studentId')
  @ApiOperation({ summary: 'Remove student from group' })
  removeStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.removeStudent(
      actor,
      id,
      studentId,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('group.manage')
  @Post(':id/transfers')
  @ApiOperation({ summary: 'Transfer student from this group to another group' })
  transferStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) fromGroupId: string,
    @Body() dto: TransferGroupStudentDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.transferStudent(
      actor,
      fromGroupId,
      dto,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('group.manage')
  @Post(':id/instructors')
  @ApiOperation({ summary: 'Assign primary, assistant, or substitute instructor' })
  assignInstructor(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignInstructorDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.groupsService.assignInstructor(
      actor,
      id,
      dto,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('group.manage')
  @Delete(':id/instructors/:instructorId')
  @ApiOperation({ summary: 'Remove instructor from group' })
  removeInstructor(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('instructorId', ParseUUIDPipe) instructorId: string,
  ) {
    return this.groupsService.removeInstructor(actor, id, instructorId);
  }

  @RequirePermissions('group.manage')
  @Post(':id/subjects')
  @ApiOperation({ summary: 'Map subject/course to group' })
  mapSubject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MapGroupSubjectDto,
  ) {
    return this.groupsService.mapSubject(actor, id, dto);
  }
}
