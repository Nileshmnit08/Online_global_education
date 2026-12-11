import { randomUUID } from 'crypto';
import { InMemoryAcademicRepository } from '../../tests/in-memory-academic.repository';
import {
  ChapterTopicRecord,
  CompetencyRecord,
  CourseChapterRecord,
  CourseObjectiveRecord,
  CoursePrerequisiteRecord,
  CourseVersionRecord,
  ICourseContentRepository,
} from '../course-content.interfaces';

export class InMemoryCourseContentRepository implements ICourseContentRepository {
  public chapters: CourseChapterRecord[] = [];
  public topics: ChapterTopicRecord[] = [];
  public objectives: CourseObjectiveRecord[] = [];
  public competencies: CompetencyRecord[] = [];
  public objCompetencies: Array<{ objectiveId: string; competencyId: string; proficiencyTarget: string }> = [];
  public prerequisites: CoursePrerequisiteRecord[] = [];
  public versions: CourseVersionRecord[] = [];

  constructor(private readonly academicRepo: InMemoryAcademicRepository) {}

  async updateSubject(
    id: string,
    input: { name?: string; subjectCategory?: string | null; description?: string | null; isActive?: boolean },
  ) {
    const s = this.academicRepo.subjects.find((x) => x.id === id)!;
    if (input.name !== undefined) s.name = input.name;
    if (input.subjectCategory !== undefined) s.subjectCategory = input.subjectCategory;
    if (input.description !== undefined) s.description = input.description;
    if (input.isActive !== undefined) s.isActive = input.isActive;
    return s;
  }

  async updateCourse(
    id: string,
    input: { title?: string; description?: string | null; difficultyLevel?: string; status?: string; version?: number },
  ) {
    const c = this.academicRepo.courses.find((x) => x.id === id)! as unknown as {
      id: string;
      title: string;
      description: string | null;
      difficultyLevel: string;
      status: string;
      version?: number;
    };
    if (input.title !== undefined) c.title = input.title;
    if (input.description !== undefined) c.description = input.description;
    if (input.difficultyLevel !== undefined) c.difficultyLevel = input.difficultyLevel;
    if (input.status !== undefined) c.status = input.status;
    if (input.version !== undefined) c.version = input.version;
    return c;
  }

  async getCourseMeta(id: string) {
    const c = this.academicRepo.courses.find((x) => x.id === id) as unknown as {
      id: string;
      title: string;
      version?: number;
      status: string;
    } | undefined;
    if (!c) return null;
    return { id: c.id, title: c.title, version: c.version ?? 1, status: c.status };
  }

  async createChapter(input: Omit<CourseChapterRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.chapters.push(rec);
    return rec;
  }
  async findChapterById(id: string) {
    return this.chapters.find((c) => c.id === id) ?? null;
  }
  async updateChapter(id: string, input: Partial<Omit<CourseChapterRecord, 'id' | 'courseId'>>) {
    const c = this.chapters.find((x) => x.id === id)!;
    Object.assign(c, input);
    return c;
  }
  async listChaptersByCourse(courseId: string) {
    return this.chapters
      .filter((c) => c.courseId === courseId)
      .sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  }

  async createTopic(input: Omit<ChapterTopicRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.topics.push(rec);
    return rec;
  }
  async findTopicById(id: string) {
    return this.topics.find((t) => t.id === id) ?? null;
  }
  async updateTopic(id: string, input: Partial<Omit<ChapterTopicRecord, 'id' | 'chapterId'>>) {
    const t = this.topics.find((x) => x.id === id)!;
    Object.assign(t, input);
    return t;
  }
  async listTopicsByChapter(chapterId: string) {
    return this.topics
      .filter((t) => t.chapterId === chapterId)
      .sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  }

  async createObjective(input: Omit<CourseObjectiveRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.objectives.push(rec);
    return rec;
  }
  async listObjectivesByTopic(topicId: string) {
    return this.objectives.filter((o) => o.chapterTopicId === topicId);
  }

  async createCompetency(input: Omit<CompetencyRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.competencies.push(rec);
    return rec;
  }
  async linkObjectiveCompetency(objectiveId: string, competencyId: string, proficiencyTarget: string) {
    this.objCompetencies.push({ objectiveId, competencyId, proficiencyTarget });
  }

  async listAllCoursePrerequisites() {
    return [...this.prerequisites];
  }
  async addCoursePrerequisite(input: Omit<CoursePrerequisiteRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.prerequisites.push(rec);
    return rec;
  }

  async createCourseVersion(input: Omit<CourseVersionRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.versions.push(rec);
    return rec;
  }
}
