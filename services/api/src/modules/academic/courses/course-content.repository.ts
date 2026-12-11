import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  ChapterTopicRecord,
  CompetencyRecord,
  CourseChapterRecord,
  CourseObjectiveRecord,
  CoursePrerequisiteRecord,
  CourseVersionRecord,
  ICourseContentRepository,
} from './course-content.interfaces';

@Injectable()
export class CourseContentRepository implements ICourseContentRepository {
  constructor(private readonly prisma: PrismaService) {}

  updateSubject(
    id: string,
    input: { name?: string; subjectCategory?: string | null; description?: string | null; isActive?: boolean },
  ) {
    return this.prisma.subject.update({ where: { id }, data: input });
  }

  updateCourse(
    id: string,
    input: { title?: string; description?: string | null; difficultyLevel?: string; estimatedDurationHours?: number; languageCode?: string; status?: string; version?: number },
  ) {
    return this.prisma.course.update({ where: { id }, data: input });
  }

  async getCourseMeta(id: string) {
    return this.prisma.course.findUnique({
      where: { id },
      select: { id: true, title: true, version: true, status: true },
    });
  }

  createChapter(input: Omit<CourseChapterRecord, 'id'>) {
    return this.prisma.courseChapter.create({ data: input });
  }

  findChapterById(id: string) {
    return this.prisma.courseChapter.findUnique({ where: { id } });
  }

  updateChapter(id: string, input: Partial<Omit<CourseChapterRecord, 'id' | 'courseId'>>) {
    return this.prisma.courseChapter.update({ where: { id }, data: input });
  }

  listChaptersByCourse(courseId: string) {
    return this.prisma.courseChapter.findMany({
      where: { courseId },
      orderBy: { sequenceOrder: 'asc' },
    });
  }

  createTopic(input: Omit<ChapterTopicRecord, 'id'>) {
    return this.prisma.chapterTopic.create({ data: input });
  }

  findTopicById(id: string) {
    return this.prisma.chapterTopic.findUnique({ where: { id } });
  }

  updateTopic(id: string, input: Partial<Omit<ChapterTopicRecord, 'id' | 'chapterId'>>) {
    return this.prisma.chapterTopic.update({ where: { id }, data: input });
  }

  listTopicsByChapter(chapterId: string) {
    return this.prisma.chapterTopic.findMany({
      where: { chapterId },
      orderBy: { sequenceOrder: 'asc' },
    });
  }

  createObjective(input: Omit<CourseObjectiveRecord, 'id'>) {
    return this.prisma.learningObjective.create({
      data: {
        ...input,
        assessmentCriteria: (input.assessmentCriteria ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  listObjectivesByTopic(topicId: string) {
    return this.prisma.learningObjective.findMany({ where: { chapterTopicId: topicId } });
  }

  createCompetency(input: Omit<CompetencyRecord, 'id'>) {
    return this.prisma.competency.create({ data: input });
  }

  async linkObjectiveCompetency(
    objectiveId: string,
    competencyId: string,
    proficiencyTarget: string,
  ) {
    await this.prisma.learningObjectiveCompetency.create({
      data: { objectiveId, competencyId, proficiencyTarget },
    });
  }

  async listAllCoursePrerequisites(): Promise<CoursePrerequisiteRecord[]> {
    return (await this.prisma.coursePrerequisite.findMany()) as CoursePrerequisiteRecord[];
  }

  async addCoursePrerequisite(
    input: Omit<CoursePrerequisiteRecord, 'id'>,
  ): Promise<CoursePrerequisiteRecord> {
    return (await this.prisma.coursePrerequisite.create({
      data: input,
    })) as CoursePrerequisiteRecord;
  }

  createCourseVersion(input: Omit<CourseVersionRecord, 'id'>) {
    return this.prisma.courseVersion.create({ data: input });
  }
}
