import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../../authorization/interfaces/authorization.interfaces';
import {
  COURSE_CONTENT_REPOSITORY,
  CourseStructureTree,
  ICourseContentRepository,
} from './course-content.interfaces';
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
} from './dto/course-content.dto';

@Injectable()
export class CourseContentService {
  constructor(
    @Inject(COURSE_CONTENT_REPOSITORY)
    private readonly repo: ICourseContentRepository,
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly authzRepo: IAuthorizationRepository,
  ) {}

  private async audit(
    actorUserId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    newValue: unknown,
  ) {
    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: null,
      action,
      resourceType,
      resourceId,
      oldValue: null,
      newValue,
    });
  }

  async updateSubject(actorId: string, subjectId: string, dto: UpdateSubjectDto) {
    const updated = await this.repo.updateSubject(subjectId, dto);
    await this.audit(actorId, 'SUBJECT_UPDATED', 'SUBJECT', subjectId, dto);
    return updated;
  }

  async updateCourse(actorId: string, courseId: string, dto: UpdateCourseDto) {
    const course = await this.repo.getCourseMeta(courseId);
    if (!course) throw new NotFoundException('Course not found');
    if (course.status === 'PUBLISHED') {
      throw new ForbiddenException(
        'Published courses are immutable; create a new version before editing',
      );
    }
    const updated = await this.repo.updateCourse(courseId, dto);
    await this.audit(actorId, 'COURSE_UPDATED', 'COURSE', courseId, dto);
    return updated;
  }

  async createNewCourseVersion(actorId: string, courseId: string, changeSummary?: string) {
    const course = await this.repo.getCourseMeta(courseId);
    if (!course) throw new NotFoundException('Course not found');

    const nextVersion = course.version + 1;
    await this.repo.updateCourse(courseId, { version: nextVersion, status: 'DRAFT' });
    const ver = await this.repo.createCourseVersion({
      courseId,
      versionNumber: nextVersion,
      changeSummary: changeSummary ?? `Version ${nextVersion} draft`,
      status: 'DRAFT',
      publishedAt: null,
      createdBy: actorId,
    });
    await this.audit(actorId, 'COURSE_VERSION_CREATED', 'COURSE', courseId, ver);
    return ver;
  }

  async addChapter(actorId: string, courseId: string, dto: CreateChapterDto) {
    const course = await this.repo.getCourseMeta(courseId);
    if (!course) throw new NotFoundException('Course not found');
    if (course.status === 'PUBLISHED') {
      throw new ForbiddenException('Cannot modify chapters on a published course');
    }

    const chapter = await this.repo.createChapter({
      courseId,
      chapterCode: dto.chapterCode.toUpperCase(),
      chapterName: dto.chapterName,
      description: dto.description ?? null,
      sequenceOrder: dto.sequenceOrder ?? 0,
      estimatedDurationMinutes: dto.estimatedDurationMinutes ?? 0,
      status: 'DRAFT',
    });
    await this.audit(actorId, 'CHAPTER_CREATED', 'COURSE_CHAPTER', chapter.id, chapter);
    return chapter;
  }

  async updateChapter(actorId: string, chapterId: string, dto: UpdateChapterDto) {
    const existing = await this.repo.findChapterById(chapterId);
    if (!existing) throw new NotFoundException('Chapter not found');
    const course = await this.repo.getCourseMeta(existing.courseId);
    if (course?.status === 'PUBLISHED') {
      throw new ForbiddenException('Cannot modify chapters on a published course');
    }
    const updated = await this.repo.updateChapter(chapterId, dto);
    await this.audit(actorId, 'CHAPTER_UPDATED', 'COURSE_CHAPTER', chapterId, dto);
    return updated;
  }

  async addTopic(actorId: string, chapterId: string, dto: CreateTopicDto) {
    const chapter = await this.repo.findChapterById(chapterId);
    if (!chapter) throw new NotFoundException('Chapter not found');

    if (dto.parentTopicId) {
      const parent = await this.repo.findTopicById(dto.parentTopicId);
      if (!parent || parent.chapterId !== chapterId) {
        throw new BadRequestException('Parent topic must belong to the same chapter');
      }
    }

    const topic = await this.repo.createTopic({
      chapterId,
      parentTopicId: dto.parentTopicId ?? null,
      topicCode: dto.topicCode.toUpperCase(),
      topicName: dto.topicName,
      description: dto.description ?? null,
      sequenceOrder: dto.sequenceOrder ?? 0,
      estimatedDurationMinutes: dto.estimatedDurationMinutes ?? 0,
      status: 'DRAFT',
    });
    await this.audit(actorId, 'TOPIC_CREATED', 'CHAPTER_TOPIC', topic.id, topic);
    return topic;
  }

  async updateTopic(actorId: string, topicId: string, dto: UpdateTopicDto) {
    const existing = await this.repo.findTopicById(topicId);
    if (!existing) throw new NotFoundException('Topic not found');

    if (dto.parentTopicId) {
      if (dto.parentTopicId === topicId) {
        throw new BadRequestException('Topic cannot be its own parent');
      }
      const topics = await this.repo.listTopicsByChapter(existing.chapterId);
      let cursor: string | null = dto.parentTopicId;
      while (cursor) {
        if (cursor === topicId) {
          throw new BadRequestException('Circular topic hierarchy detected');
        }
        cursor = topics.find((t) => t.id === cursor)?.parentTopicId ?? null;
      }
    }

    const updated = await this.repo.updateTopic(topicId, dto);
    await this.audit(actorId, 'TOPIC_UPDATED', 'CHAPTER_TOPIC', topicId, dto);
    return updated;
  }

  async createObjective(actorId: string, dto: CreateTopicObjectiveDto) {
    const topic = await this.repo.findTopicById(dto.chapterTopicId);
    if (!topic) throw new NotFoundException('Topic not found');

    const obj = await this.repo.createObjective({
      chapterTopicId: dto.chapterTopicId,
      code: dto.code.toUpperCase(),
      objectiveName: dto.objectiveName,
      statement: dto.objectiveName,
      description: dto.description ?? null,
      learningDomain: dto.learningDomain,
      proficiencyLevel: dto.proficiencyLevel,
      assessmentCriteria: dto.assessmentCriteria ?? {},
      status: 'ACTIVE',
    });

    for (const compId of dto.competencyIds ?? []) {
      await this.repo.linkObjectiveCompetency(obj.id, compId, dto.proficiencyLevel);
    }

    await this.audit(actorId, 'OBJECTIVE_CREATED', 'LEARNING_OBJECTIVE', obj.id, obj);
    return obj;
  }

  async createCompetency(actorId: string, dto: CreateCompetencyDto) {
    const comp = await this.repo.createCompetency({
      competencyCode: dto.competencyCode.toUpperCase(),
      competencyName: dto.competencyName,
      description: dto.description ?? null,
      competencyCategory: dto.competencyCategory,
      status: 'ACTIVE',
    });
    await this.audit(actorId, 'COMPETENCY_CREATED', 'COMPETENCY', comp.id, comp);
    return comp;
  }

  async addCoursePrerequisite(
    actorId: string,
    courseId: string,
    dto: AddCoursePrerequisiteDto,
  ) {
    if (courseId === dto.prerequisiteCourseId) {
      throw new BadRequestException('A course cannot be a prerequisite of itself');
    }

    const all = await this.repo.listAllCoursePrerequisites();
    const adj = new Map<string, string[]>();
    for (const p of all) {
      const list = adj.get(p.courseId) ?? [];
      list.push(p.prerequisiteCourseId);
      adj.set(p.courseId, list);
    }

    // BFS from prerequisiteCourseId to check if it reaches courseId
    const visited = new Set<string>();
    const queue = [dto.prerequisiteCourseId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur === courseId) {
        throw new BadRequestException('Circular course prerequisite dependency detected');
      }
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const nxt of adj.get(cur) ?? []) {
        queue.push(nxt);
      }
    }

    const created = await this.repo.addCoursePrerequisite({
      courseId,
      prerequisiteCourseId: dto.prerequisiteCourseId,
      requirementType: dto.requirementType,
    });
    await this.audit(actorId, 'COURSE_PREREQUISITE_ADDED', 'COURSE', courseId, created);
    return created;
  }

  async publishCourse(actorId: string, courseId: string, dto: PublishCourseDto) {
    const course = await this.repo.getCourseMeta(courseId);
    if (!course) throw new NotFoundException('Course not found');
    if (course.status === 'PUBLISHED') {
      throw new ForbiddenException('Course version is already published');
    }

    const chapters = await this.repo.listChaptersByCourse(courseId);
    if (chapters.length === 0) {
      throw new BadRequestException('Cannot publish an empty course without chapters');
    }

    await this.repo.updateCourse(courseId, { status: 'PUBLISHED' });
    const ver = await this.repo.createCourseVersion({
      courseId,
      versionNumber: course.version,
      changeSummary: dto.changeSummary ?? 'Published course version',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      createdBy: actorId,
    });

    await this.audit(actorId, 'COURSE_PUBLISHED', 'COURSE', courseId, ver);
    return ver;
  }

  async getCourseStructure(
    courseId: string,
    includeDraft = false,
  ): Promise<CourseStructureTree> {
    const course = await this.repo.getCourseMeta(courseId);
    if (!course) throw new NotFoundException('Course not found');
    if (!includeDraft && course.status !== 'PUBLISHED') {
      throw new ForbiddenException('Draft course structure is not publicly accessible');
    }

    const chapters = await this.repo.listChaptersByCourse(courseId);
    const enrichedChapters = await Promise.all(
      chapters.map(async (ch) => {
        const topics = await this.repo.listTopicsByChapter(ch.id);
        const enrichedTopics = await Promise.all(
          topics.map(async (t) => ({
            ...t,
            objectives: await this.repo.listObjectivesByTopic(t.id),
          })),
        );
        return { ...ch, topics: enrichedTopics };
      }),
    );

    return {
      courseId: course.id,
      title: course.title,
      version: course.version,
      status: course.status,
      chapters: enrichedChapters,
    };
  }
}
