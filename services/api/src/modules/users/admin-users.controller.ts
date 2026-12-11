import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { SearchUsersQueryDto, UpdateAccountStatusDto } from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Admin User Management')
@ApiBearerAuth()
@Controller('api/v1/admin/users')
export class AdminUsersController {
  constructor(private readonly usersService: UsersService) {}

  @RequirePermissions('user.manage')
  @Patch(':id/status')
  @ApiOperation({ summary: 'Update user account lifecycle status' })
  updateAccountStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAccountStatusDto,
  ) {
    return this.usersService.updateAccountStatus(actor, id, dto);
  }

  @RequirePermissions('user.manage')
  @Get()
  @ApiOperation({ summary: 'Search and filter platform users' })
  searchUsers(@Query() query: SearchUsersQueryDto) {
    return this.usersService.searchUsers(query);
  }
}
