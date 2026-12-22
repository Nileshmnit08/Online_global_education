import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AttachResourceToLessonDto,
  CompleteResourceUploadDto,
  CourseCatalogueQueryDto,
  CreateCourseLessonDto,
  CreateCourseModuleDto,
  CreateCourseVersionDto,
  CreateExternalResourceDto,
  DecideContentReviewDto,
  InitiateResourceUploadDto,
  ListResourcesQueryDto,
  PublishVersionDto,
  ReorderEntityDto,
  SubmitContentReviewDto,
  UpdateCourseLessonDto,
  UpdateCourseModuleDto,
  UpdateLearningResourceDto,
} from './dto/learning-content.dto';
import { LearningContentService } from './learning-content.service';

@ApiTags('Course Catalogue, Learning Content & Resources')
@ApiBearerAuth()
@Controller('api/v1')
export class LearningContentController {
  constructor(private readonly learningContentService: LearningContentService) {}

  // ---------------------------------------------------------------------------
  // Course Catalogue & Versions
  // ---------------------------------------------------------------------------

  @Public()
  @Get('courses/catalogue')
  @ApiOperation({ summary: 'Browse and filter published course catalogue' })
  listCatalogue(
    @Query() query: CourseCatalogueQueryDto,
    @CurrentUser() user?: AuthenticatedUser | null,
  ) {
    return this.learningContentService.listCatalogue(query, user);
  }

  @Public()
  @Get('courses/:courseId')
  @ApiOperation({ summary: 'Get course catalogue metadata and published summary' })
  getCourseDetail(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user?: AuthenticatedUser | null,
  ) {
    return this.learningContentService.getCourseDetail(courseId, user);
  }

  @Get('courses/:courseId/versions')
  @ApiOperation({ summary: 'List versions for a course' })
  listCourseVersions(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.listCourseVersions(courseId, user);
  }

  @Post('courses/:courseId/versions')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a new draft version for a course (optionally cloning a previous version)' })
  createDraftVersion(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateCourseVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.createDraftVersion(courseId, dto, user);
  }

  @Public()
  @Get('courses/:courseId/content')
  @ApiOperation({ summary: 'Get structured course content tree (modules, lessons, preview/enrolled blocks)' })
  getCourseContentTree(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query('versionId') versionId?: string,
    @CurrentUser() user?: AuthenticatedUser | null,
  ) {
    return this.learningContentService.getCourseContentTree(courseId, versionId, user);
  }

  // ---------------------------------------------------------------------------
  // Modules
  // ---------------------------------------------------------------------------

  @Post('courses/:courseId/modules')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a module in an editable draft course version' })
  createModule(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateCourseModuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.createModule(courseId, dto, user);
  }

  @Get('courses/:courseId/modules')
  @ApiOperation({ summary: 'List modules for a course version' })
  listModules(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query('versionId') versionId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.listModules(courseId, versionId, user);
  }

  @Patch('modules/:moduleId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Update a module in a draft course version' })
  updateModule(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: UpdateCourseModuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.updateModule(moduleId, dto, user);
  }

  @Delete('modules/:moduleId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Delete a module in a draft course version' })
  deleteModule(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.deleteModule(moduleId, user);
  }

  @Patch('modules/:moduleId/reorder')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Reorder a module within its course version' })
  reorderModule(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: ReorderEntityDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.reorderModule(moduleId, dto, user);
  }

  // ---------------------------------------------------------------------------
  // Lessons & Content Blocks
  // ---------------------------------------------------------------------------

  @Post('modules/:moduleId/lessons')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a lesson and optional content blocks inside a module' })
  createLesson(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: CreateCourseLessonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.createLesson(moduleId, dto, user);
  }

  @Get('modules/:moduleId/lessons')
  @ApiOperation({ summary: 'List lessons inside a module' })
  listLessons(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.listLessons(moduleId, user);
  }

  @Public()
  @Get('lessons/:lessonId')
  @ApiOperation({ summary: 'Get lesson details, content blocks, and attached resources' })
  getLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @CurrentUser() user?: AuthenticatedUser | null,
  ) {
    return this.learningContentService.getLesson(lessonId, user);
  }

  @Patch('lessons/:lessonId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Update lesson metadata and content blocks' })
  updateLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UpdateCourseLessonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.updateLesson(lessonId, dto, user);
  }

  @Delete('lessons/:lessonId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Delete a lesson in a draft course version' })
  deleteLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.deleteLesson(lessonId, user);
  }

  @Patch('lessons/:lessonId/reorder')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Reorder a lesson within its module' })
  reorderLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: ReorderEntityDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.reorderLesson(lessonId, dto, user);
  }

  // ---------------------------------------------------------------------------
  // Digital Resources & Private Storage
  // ---------------------------------------------------------------------------

  @Post('resources/upload/initiate')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Initiate presigned upload to private object storage with MIME/size validation' })
  initiateResourceUpload(
    @Body() dto: InitiateResourceUploadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.initiateResourceUpload(dto, user);
  }

  @Put('resources/upload/transfer')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Transfer validated binary file to private object storage' })
  async transferResourceUpload(
    @Query('key') storageKey: string,
    @Query('expires') expiresRaw: string,
    @Query('sig') sig: string,
    @Headers('content-type') contentType: string,
    @Req() req: Request,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!storageKey || !expiresRaw || !sig) {
      throw new BadRequestException('Missing required upload transfer parameters.');
    }
    const mimeType = (contentType || 'application/octet-stream').split(';')[0].trim();
    const chunks: Buffer[] = [];
    let total = 0;
    const hardLimit = 2 * 1024 * 1024 * 1024;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > hardLimit) {
        throw new BadRequestException('File exceeds maximum allowed upload size.');
      }
      chunks.push(buf);
    }
    return this.learningContentService.uploadResourceBinary(
      storageKey,
      Number(expiresRaw),
      sig,
      mimeType,
      Buffer.concat(chunks),
      user,
    );
  }

  @Post('resources/upload/complete')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Complete resource upload and record checksum/malware scan status' })
  completeResourceUpload(
    @Body() dto: CompleteResourceUploadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.completeResourceUpload(dto, user);
  }

  @Post('resources/external')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a validated external reference link resource' })
  createExternalResource(
    @Body() dto: CreateExternalResourceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.createExternalResource(dto, user);
  }

  @Get('resources')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List learning resources owned by tutor or institution' })
  listResources(
    @Query() query: ListResourcesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.listResources(query, user);
  }

  @Get('resources/:resourceId')
  @ApiOperation({ summary: 'Get learning resource metadata and expiring signed download URL (when CLEAN)' })
  getResource(
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.getResource(resourceId, user);
  }

  @Get('resources/:resourceId/download')
  @ApiOperation({ summary: 'Stream authorized private course material download' })
  async downloadResource(
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Query('expires') expiresRaw: string | undefined,
    @Query('sig') sig: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    // Student submissions are served by private storage through a short-lived signed address.
    const redirect = await this.learningContentService.resolveSignedRedirect(resourceId, user);
    if (redirect) {
      res.setHeader('Cache-Control', 'private, no-store');
      return res.redirect(302, redirect);
    }
    const file = await this.learningContentService.downloadResourceFile(
      resourceId,
      user,
      expiresRaw ? Number(expiresRaw) : undefined,
      sig,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.buffer);
  }

  @Delete('resources/:resourceId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Soft-delete a learning resource and remove its private storage object' })
  deleteResource(
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.deleteResource(resourceId, user);
  }

  @Patch('resources/:resourceId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Update learning resource metadata or status' })
  updateResource(
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Body() dto: UpdateLearningResourceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.updateResource(resourceId, dto, user);
  }

  @Post('lessons/:lessonId/resources')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Attach a verified learning resource to a lesson' })
  attachResourceToLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: AttachResourceToLessonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.attachResourceToLesson(lessonId, dto, user);
  }

  @Delete('lessons/:lessonId/resources/:resourceId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Detach a learning resource from a lesson' })
  detachResourceFromLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.detachResourceFromLesson(lessonId, resourceId, user);
  }

  // ---------------------------------------------------------------------------
  // Content Review, Publication & Audit Logs
  // ---------------------------------------------------------------------------

  @Post('content/:contentId/submit-review')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Submit course version, module, lesson, or resource for academic review' })
  submitForReview(
    @Param('contentId', ParseUUIDPipe) contentId: string,
    @Body() dto: SubmitContentReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.submitForReview(contentId, dto, user);
  }

  @Post('content/:contentId/approve')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Approve submitted content for publication' })
  approveContent(
    @Param('contentId', ParseUUIDPipe) contentId: string,
    @Body() dto: DecideContentReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.approveContent(contentId, dto, user);
  }

  @Post('content/:contentId/reject')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Reject submitted content with review notes' })
  rejectContent(
    @Param('contentId', ParseUUIDPipe) contentId: string,
    @Body() dto: DecideContentReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.rejectContent(contentId, dto, user);
  }

  @Post('courses/:courseId/versions/:versionId/publish')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Publish a course version after verifying modules, lessons, and clean resources' })
  publishCourseVersion(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: PublishVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.publishCourseVersion(courseId, versionId, dto, user);
  }

  @Post('courses/:courseId/versions/:versionId/archive')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Archive a course version' })
  archiveCourseVersion(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.archiveCourseVersion(courseId, versionId, user);
  }

  @Get('content/reviews')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List content publication reviews for admin moderation' })
  listReviews(
    @Query('decision') decision: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.listReviews(decision, user);
  }

  @Get('content/audit-logs')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List content audit trail logs' })
  listAuditLogs(
    @Query('entityType') entityType: string | undefined,
    @Query('entityId') entityId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningContentService.listAuditLogs(entityType, entityId, user);
  }
}
