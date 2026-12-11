import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { AcademicService } from './academic.service';
import { CourseContentService } from './courses/course-content.service';
import {
  AddCoursePrerequisiteDto,
  CreateChapterDto,
  CreateCompetencyDto,
  CreateTopicDto,
  CreateTopicObjectiveDto,
  PublishCourseDto,
  UpdateChapterDto,
  UpdateCourseDto,
  UpdateSubjectDto,
  UpdateTopicDto,
} from './courses/dto/course-content.dto';
import {
  CreateAcademicUnitDto,
  CreateCountryDto,
  CreateCourseDto,
  CreateCurriculumDto,
  CreateEducationSystemDto,
  CreateGradeDto,
  CreateLearningObjectiveDto,
  CreateLevelDto,
  CreatePathwayDto,
  CreatePrerequisiteDto,
  CreateSubjectDto,
  CreateSubjectMappingDto,
} from './dto/academic.dto';

@ApiTags('Admin Academic Management')
@ApiBearerAuth()
@Controller('api/v1/admin/academic')
export class AdminAcademicController {
  constructor(
    private readonly academicService: AcademicService,
    private readonly courseContentService: CourseContentService,
  ) {}

  @RequirePermissions('academic.manage')
  @Post('countries')
  @ApiOperation({ summary: 'Create country' })
  createCountry(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCountryDto) {
    return this.academicService.createCountry(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('education-systems')
  @ApiOperation({ summary: 'Create education system' })
  createSystem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEducationSystemDto,
  ) {
    return this.academicService.createEducationSystem(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('curricula')
  @ApiOperation({ summary: 'Create curriculum version (DRAFT)' })
  createCurriculum(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCurriculumDto,
  ) {
    return this.academicService.createCurriculum(user.userId, dto);
  }

  @RequirePermissions('academic.publish')
  @Patch('curricula/:id/publish')
  @ApiOperation({ summary: 'Publish an official curriculum version' })
  publishCurriculum(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.academicService.publishCurriculum(user.userId, id);
  }

  @RequirePermissions('academic.manage')
  @Post('pathways')
  @ApiOperation({ summary: 'Create school or professional pathway' })
  createPathway(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePathwayDto) {
    return this.academicService.createPathway(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('levels')
  @ApiOperation({ summary: 'Create education level' })
  createLevel(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLevelDto) {
    return this.academicService.createLevel(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('grades')
  @ApiOperation({ summary: 'Create school grade / class' })
  createGrade(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateGradeDto) {
    return this.academicService.createGrade(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('subjects')
  @ApiOperation({ summary: 'Create reusable subject' })
  createSubject(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSubjectDto) {
    return this.academicService.createSubject(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('subject-mappings')
  @ApiOperation({ summary: 'Map subject to curriculum/pathway/level/grade' })
  mapSubject(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSubjectMappingDto,
  ) {
    return this.academicService.mapSubject(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('courses')
  @ApiOperation({ summary: 'Create course' })
  createCourse(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCourseDto) {
    return this.academicService.createCourse(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('units')
  @ApiOperation({ summary: 'Create chapter, module, topic, or subtopic' })
  createUnit(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAcademicUnitDto) {
    return this.academicService.createAcademicUnit(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('learning-objectives')
  @ApiOperation({ summary: 'Create learning objective' })
  createObjective(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLearningObjectiveDto,
  ) {
    return this.academicService.createLearningObjective(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('prerequisites')
  @ApiOperation({ summary: 'Configure prerequisite with cycle detection' })
  createPrerequisite(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePrerequisiteDto,
  ) {
    return this.academicService.configurePrerequisite(user.userId, dto);
  }

  // EDU-014 Endpoints
  @RequirePermissions('academic.manage')
  @Put('subjects/:id')
  @ApiOperation({ summary: 'Update subject' })
  updateSubject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSubjectDto,
  ) {
    return this.courseContentService.updateSubject(user.userId, id, dto);
  }

  @RequirePermissions('academic.manage')
  @Put('courses/:id')
  @ApiOperation({ summary: 'Update draft course' })
  updateCourse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
  ) {
    return this.courseContentService.updateCourse(user.userId, id, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('courses/:id/versions')
  @ApiOperation({ summary: 'Create new draft version of a published course' })
  createCourseVersion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishCourseDto,
  ) {
    return this.courseContentService.createNewCourseVersion(
      user.userId,
      id,
      dto.changeSummary,
    );
  }

  @RequirePermissions('academic.manage')
  @Get('courses/:id/structure')
  @ApiOperation({ summary: 'Preview draft or published course structure in CMS' })
  previewCourseStructure(@Param('id', ParseUUIDPipe) id: string) {
    return this.courseContentService.getCourseStructure(id, true);
  }

  @RequirePermissions('academic.manage')
  @Post('courses/:id/chapters')
  @ApiOperation({ summary: 'Add chapter to course' })
  addChapter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateChapterDto,
  ) {
    return this.courseContentService.addChapter(user.userId, id, dto);
  }

  @RequirePermissions('academic.manage')
  @Put('chapters/:id')
  @ApiOperation({ summary: 'Update chapter' })
  updateChapter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChapterDto,
  ) {
    return this.courseContentService.updateChapter(user.userId, id, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('chapters/:id/topics')
  @ApiOperation({ summary: 'Add topic or subtopic to chapter' })
  addTopic(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTopicDto,
  ) {
    return this.courseContentService.addTopic(user.userId, id, dto);
  }

  @RequirePermissions('academic.manage')
  @Put('topics/:id')
  @ApiOperation({ summary: 'Update topic or move within chapter' })
  updateTopic(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTopicDto,
  ) {
    return this.courseContentService.updateTopic(user.userId, id, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('objectives')
  @ApiOperation({ summary: 'Create measurable learning objective' })
  createTopicObjective(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTopicObjectiveDto,
  ) {
    return this.courseContentService.createObjective(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('competencies')
  @ApiOperation({ summary: 'Create competency' })
  createCompetency(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCompetencyDto,
  ) {
    return this.courseContentService.createCompetency(user.userId, dto);
  }

  @RequirePermissions('academic.manage')
  @Post('courses/:id/prerequisites')
  @ApiOperation({ summary: 'Add course prerequisite with cycle detection' })
  addCoursePrerequisite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddCoursePrerequisiteDto,
  ) {
    return this.courseContentService.addCoursePrerequisite(user.userId, id, dto);
  }

  @RequirePermissions('academic.publish')
  @Post('courses/:id/publish')
  @ApiOperation({ summary: 'Publish course structure' })
  publishCourse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishCourseDto,
  ) {
    return this.courseContentService.publishCourse(user.userId, id, dto);
  }
}
