import { Controller, Get, Headers, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../../common/decorators/auth.decorators';
import { TimeZoneQueryDto } from '../../classes/classes.dto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { ParentClassListQueryDto } from './parent-classes.dto';
import { ParentClassesService } from './parent-classes.service';

/** Read only: a parent cannot create, move, cancel or join a class. */
@ApiTags('Parents, Guardian Consent & Family Accounts')
@ApiBearerAuth()
@Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
@Controller('api/v1/parents/me/children')
export class ParentClassesController {
  constructor(private readonly classes: ParentClassesService) {}

  @Get('classes')
  @ApiOperation({ summary: 'Classes of linked children, filtered by child, tab, status and course' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ParentClassListQueryDto, @Headers('x-request-id') requestId?: string) {
    return this.classes.list(user.userId, query, requestId);
  }

  @Get('classes/summary')
  @ApiOperation({ summary: 'Class counts, next classes and recent changes for every linked child' })
  summary(@CurrentUser() user: AuthenticatedUser, @Query() query: TimeZoneQueryDto, @Headers('x-request-id') requestId?: string) {
    return this.classes.summary(user.userId, query.timezone, requestId);
  }

  @Get(':studentId/classes/:classId')
  @ApiOperation({ summary: 'One class of a linked child, with its schedule history' })
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('classId', ParseUUIDPipe) classId: string,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.classes.detail(user.userId, studentId, classId, requestId);
  }
}
