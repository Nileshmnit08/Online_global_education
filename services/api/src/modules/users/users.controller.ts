import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequirePolicy } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  UpdatePreferencesDto,
  UpdateProfileDto,
  UploadProfilePhotoDto,
} from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('User Profiles & Preferences')
@ApiBearerAuth()
@Controller('api/v1/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me/profile')
  @ApiOperation({ summary: 'Get current user common profile' })
  getMyProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getOwnProfile(user.userId);
  }

  @Put('me/profile')
  @ApiOperation({ summary: 'Update current user common profile' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateOwnProfile(user.userId, dto);
  }

  @Get('me/preferences')
  @ApiOperation({ summary: 'Get current user regional and notification preferences' })
  getMyPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getPreferences(user.userId);
  }

  @Put('me/preferences')
  @ApiOperation({ summary: 'Update current user preferences' })
  updateMyPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.usersService.updatePreferences(user.userId, dto);
  }

  @Post('me/profile-photo')
  @ApiOperation({ summary: 'Upload validated profile photo (JPEG/PNG/WebP)' })
  uploadProfilePhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UploadProfilePhotoDto,
  ) {
    return this.usersService.uploadProfilePhoto(user.userId, dto);
  }

  @Delete('me/profile-photo')
  @ApiOperation({ summary: 'Remove profile photo' })
  removeProfilePhoto(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.removeProfilePhoto(user.userId);
  }

  @Get('me/roles')
  @ApiOperation({ summary: 'Get role-specific profiles for current user' })
  getMyRoleProfiles(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getRoleProfiles(user.userId);
  }

  @Get('me/completion')
  @ApiOperation({ summary: 'Get configurable profile completion percentage' })
  getMyCompletion(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-active-role') activeRole?: string,
  ) {
    return this.usersService.getProfileCompletion(user.userId, activeRole);
  }

  @RequirePolicy('SELF_OR_ADMIN')
  @Get(':id/profile')
  @ApiOperation({ summary: 'Get authorised user profile (self or admin)' })
  getUserProfile(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.getAuthorizedUserProfile(id);
  }
}
