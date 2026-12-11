import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/auth.decorators';
import { AcademicService } from './academic.service';
import { CourseContentService } from './courses/course-content.service';
import { AcademicQueryDto } from './dto/academic.dto';

@ApiTags('Academic Master Data')
@Public()
@Controller('api/v1/academic')
export class AcademicController {
  constructor(
    private readonly academicService: AcademicService,
    private readonly courseContentService: CourseContentService,
  ) {}

  @Get('countries')
  @ApiOperation({ summary: 'List active countries' })
  listCountries(@Query() query: AcademicQueryDto) {
    return this.academicService.listCountries(query);
  }

  @Get('education-systems')
  @ApiOperation({ summary: 'List education systems' })
  listEducationSystems(@Query() query: AcademicQueryDto) {
    return this.academicService.listEducationSystems(query);
  }

  @Get('curricula')
  @ApiOperation({ summary: 'List curricula and boards' })
  listCurricula(@Query() query: AcademicQueryDto) {
    return this.academicService.listCurricula(query);
  }

  @Get('pathways')
  @ApiOperation({ summary: 'List school and professional education pathways' })
  listPathways(@Query() query: AcademicQueryDto) {
    return this.academicService.listPathways(query);
  }

  @Get('levels')
  @ApiOperation({ summary: 'List education levels' })
  listLevels(@Query() query: AcademicQueryDto) {
    return this.academicService.listLevels(query);
  }

  @Get('grades')
  @ApiOperation({ summary: 'List school grades / classes' })
  listGrades(@Query() query: AcademicQueryDto) {
    return this.academicService.listGrades(query);
  }

  @Get('subjects')
  @ApiOperation({ summary: 'List reusable subjects' })
  listSubjects(@Query() query: AcademicQueryDto) {
    return this.academicService.listSubjects(query);
  }

  @Get('courses')
  @ApiOperation({ summary: 'List courses' })
  listCourses(@Query() query: AcademicQueryDto) {
    return this.academicService.listCourses(query);
  }

  @Get('courses/:id/structure')
  @ApiOperation({ summary: 'Get complete published course structure' })
  getCourseStructure(@Param('id', ParseUUIDPipe) id: string) {
    return this.courseContentService.getCourseStructure(id, false);
  }
}
