export interface CourseChapterRecord {
  id: string;
  courseId: string;
  chapterCode: string;
  chapterName: string;
  description: string | null;
  sequenceOrder: number;
  estimatedDurationMinutes: number;
  status: string;
}

export interface ChapterTopicRecord {
  id: string;
  chapterId: string;
  parentTopicId: string | null;
  topicCode: string;
  topicName: string;
  description: string | null;
  sequenceOrder: number;
  estimatedDurationMinutes: number;
  status: string;
}

export interface CourseObjectiveRecord {
  id: string;
  chapterTopicId: string | null;
  code: string;
  objectiveName: string | null;
  statement: string;
  description: string | null;
  learningDomain: string;
  proficiencyLevel: string;
  assessmentCriteria: unknown;
  status: string;
}

export interface CompetencyRecord {
  id: string;
  competencyCode: string;
  competencyName: string;
  description: string | null;
  competencyCategory: string;
  status: string;
}

export interface CourseVersionRecord {
  id: string;
  courseId: string;
  versionNumber: number;
  changeSummary: string | null;
  status: string;
  publishedAt: Date | null;
  createdBy: string | null;
}

export interface CoursePrerequisiteRecord {
  id: string;
  courseId: string;
  prerequisiteCourseId: string;
  requirementType: 'REQUIRED' | 'RECOMMENDED';
}

export interface CourseStructureTree {
  courseId: string;
  title: string;
  version: number;
  status: string;
  chapters: Array<
    CourseChapterRecord & {
      topics: Array<
        ChapterTopicRecord & {
          objectives: CourseObjectiveRecord[];
        }
      >;
    }
  >;
}

export const COURSE_CONTENT_REPOSITORY = Symbol('COURSE_CONTENT_REPOSITORY');

export interface ICourseContentRepository {
  updateSubject(
    id: string,
    input: { name?: string; subjectCategory?: string | null; description?: string | null; isActive?: boolean },
  ): Promise<unknown>;
  updateCourse(
    id: string,
    input: { title?: string; description?: string | null; difficultyLevel?: string; estimatedDurationHours?: number; languageCode?: string; status?: string; version?: number },
  ): Promise<unknown>;
  getCourseMeta(id: string): Promise<{ id: string; title: string; version: number; status: string } | null>;
  createChapter(input: Omit<CourseChapterRecord, 'id'>): Promise<CourseChapterRecord>;
  findChapterById(id: string): Promise<CourseChapterRecord | null>;
  updateChapter(id: string, input: Partial<Omit<CourseChapterRecord, 'id' | 'courseId'>>): Promise<CourseChapterRecord>;
  listChaptersByCourse(courseId: string): Promise<CourseChapterRecord[]>;
  createTopic(input: Omit<ChapterTopicRecord, 'id'>): Promise<ChapterTopicRecord>;
  findTopicById(id: string): Promise<ChapterTopicRecord | null>;
  updateTopic(id: string, input: Partial<Omit<ChapterTopicRecord, 'id' | 'chapterId'>>): Promise<ChapterTopicRecord>;
  listTopicsByChapter(chapterId: string): Promise<ChapterTopicRecord[]>;
  createObjective(input: Omit<CourseObjectiveRecord, 'id'>): Promise<CourseObjectiveRecord>;
  listObjectivesByTopic(topicId: string): Promise<CourseObjectiveRecord[]>;
  createCompetency(input: Omit<CompetencyRecord, 'id'>): Promise<CompetencyRecord>;
  linkObjectiveCompetency(objectiveId: string, competencyId: string, proficiencyTarget: string): Promise<void>;
  listAllCoursePrerequisites(): Promise<CoursePrerequisiteRecord[]>;
  addCoursePrerequisite(input: Omit<CoursePrerequisiteRecord, 'id'>): Promise<CoursePrerequisiteRecord>;
  createCourseVersion(input: Omit<CourseVersionRecord, 'id'>): Promise<CourseVersionRecord>;
}
