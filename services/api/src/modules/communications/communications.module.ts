import { Controller, Get, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { CommunicationsService } from './communications.service';

export class ConversationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class ThreadQueryDto {
  @IsOptional()
  @IsDateString()
  before?: string;
}

@ApiTags('Communications')
@ApiBearerAuth()
@Controller('api/v1/communications')
export class CommunicationsController {
  constructor(private readonly communications: CommunicationsService) {}

  @Get('conversations')
  @ApiOperation({ summary: 'The signed-in person’s own conversations, with unread counts' })
  conversations(@CurrentUser() user: AuthenticatedUser, @Query() query: ConversationQueryDto) {
    return this.communications.conversations(user, query);
  }

  @Get('conversations/:enquiryId/messages')
  @ApiOperation({ summary: 'Message history of one of the caller’s conversations' })
  thread(@CurrentUser() user: AuthenticatedUser, @Param('enquiryId', ParseUUIDPipe) enquiryId: string, @Query() query: ThreadQueryDto) {
    return this.communications.thread(user, enquiryId, query.before);
  }

  @Get('contacts')
  @ApiOperation({ summary: 'Tutors of the student’s courses who accept enquiries' })
  contacts(@CurrentUser() user: AuthenticatedUser) {
    return this.communications.contacts(user);
  }
}

@Module({
  controllers: [CommunicationsController],
  providers: [CommunicationsService],
})
export class CommunicationsModule {}
