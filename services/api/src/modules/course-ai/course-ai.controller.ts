import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { CourseAiService } from './course-ai.service';
import { AI_KINDS, AiKind } from './course-ai.schemas';
import { GenerateCourseAiDto } from './dto/course-ai.dto';

@ApiTags('Tutor Course AI')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me/course-ai')
export class CourseAiController {
  constructor(private readonly service: CourseAiService) {}

  @Get('status')
  @ApiOperation({ summary: 'Whether AI drafting is available (no secrets are returned)' })
  status() {
    return this.service.status();
  }

  @Post('generate/:kind')
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @ApiOperation({ summary: 'Generate a DRAFT for the Course Builder. Saves nothing; cannot submit, approve or publish.' })
  generate(@CurrentUser() user: AuthenticatedUser, @Param('kind') kind: string, @Body() dto: GenerateCourseAiDto) {
    if (!(AI_KINDS as readonly string[]).includes(kind)) throw new BadRequestException(`Unknown generation type. Use one of: ${AI_KINDS.join(', ')}.`);
    return this.service.generate(user.userId, kind as AiKind, dto);
  }
}
