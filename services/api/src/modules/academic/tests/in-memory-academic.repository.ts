import { randomUUID } from 'crypto';
import {
  AcademicPrerequisiteRecord,
  AcademicQueryFilter,
  AcademicUnitRecord,
  CountryRecord,
  CourseRecord,
  CurriculumRecord,
  EducationLevelRecord,
  EducationPathwayRecord,
  EducationSystemRecord,
  GradeRecord,
  IAcademicRepository,
  LearningObjectiveRecord,
  PaginatedResult,
  SubjectMappingRecord,
  SubjectRecord,
} from '../interfaces/academic.interfaces';

export class InMemoryAcademicRepository implements IAcademicRepository {
  public countries: CountryRecord[] = [];
  public systems: EducationSystemRecord[] = [];
  public curricula: CurriculumRecord[] = [];
  public pathways: EducationPathwayRecord[] = [];
  public levels: EducationLevelRecord[] = [];
  public grades: GradeRecord[] = [];
  public subjects: SubjectRecord[] = [];
  public subjectMappings: SubjectMappingRecord[] = [];
  public courses: CourseRecord[] = [];
  public units: AcademicUnitRecord[] = [];
  public objectives: LearningObjectiveRecord[] = [];
  public prerequisites: AcademicPrerequisiteRecord[] = [];

  private paginate<T>(items: T[], filter: AcademicQueryFilter): PaginatedResult<T> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const start = (page - 1) * limit;
    return { items: items.slice(start, start + limit), total: items.length, page, limit };
  }

  async listCountries(filter: AcademicQueryFilter) {
    const filtered = filter.search
      ? this.countries.filter((c) => c.name.toLowerCase().includes(filter.search!.toLowerCase()))
      : this.countries;
    return this.paginate(filtered, filter);
  }
  async createCountry(input: Omit<CountryRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.countries.push(rec);
    return rec;
  }

  async listEducationSystems(filter: AcademicQueryFilter) {
    return this.paginate(this.systems, filter);
  }
  async createEducationSystem(input: Omit<EducationSystemRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.systems.push(rec);
    return rec;
  }

  async listCurricula(filter: AcademicQueryFilter) {
    return this.paginate(this.curricula, filter);
  }
  async findCurriculumById(id: string) {
    return this.curricula.find((c) => c.id === id) ?? null;
  }
  async createCurriculum(input: Omit<CurriculumRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.curricula.push(rec);
    return rec;
  }
  async updateCurriculumStatus(id: string, status: string) {
    const c = this.curricula.find((x) => x.id === id)!;
    c.status = status;
    return c;
  }

  async listPathways(filter: AcademicQueryFilter) {
    return this.paginate(this.pathways, filter);
  }
  async findPathwayById(id: string) {
    return this.pathways.find((p) => p.id === id) ?? null;
  }
  async createPathway(input: Omit<EducationPathwayRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.pathways.push(rec);
    return rec;
  }

  async listLevels(filter: AcademicQueryFilter) {
    const filtered = filter.pathwayId
      ? this.levels.filter((l) => l.pathwayId === filter.pathwayId)
      : this.levels;
    return this.paginate(filtered, filter);
  }
  async findLevelById(id: string) {
    return this.levels.find((l) => l.id === id) ?? null;
  }
  async createLevel(input: Omit<EducationLevelRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.levels.push(rec);
    return rec;
  }

  async listGrades(filter: AcademicQueryFilter) {
    return this.paginate(this.grades, filter);
  }
  async createGrade(input: Omit<GradeRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.grades.push(rec);
    return rec;
  }

  async listSubjects(filter: AcademicQueryFilter) {
    const filtered = filter.search
      ? this.subjects.filter((s) => s.name.toLowerCase().includes(filter.search!.toLowerCase()))
      : this.subjects;
    return this.paginate(filtered, filter);
  }
  async findSubjectById(id: string) {
    return this.subjects.find((s) => s.id === id) ?? null;
  }
  async createSubject(input: Omit<SubjectRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.subjects.push(rec);
    return rec;
  }

  async createSubjectMapping(input: Omit<SubjectMappingRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.subjectMappings.push(rec);
    return rec;
  }
  async listSubjectMappings(filter: AcademicQueryFilter) {
    return this.subjectMappings.filter(
      (m) => !filter.subjectId || m.subjectId === filter.subjectId,
    );
  }

  async listCourses(filter: AcademicQueryFilter) {
    return this.paginate(this.courses.filter((c) => c.status === 'PUBLISHED'), filter);
  }
  async findCourseById(id: string) {
    return this.courses.find((c) => c.id === id) ?? null;
  }
  async createCourse(input: Omit<CourseRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.courses.push(rec);
    return rec;
  }

  async createAcademicUnit(input: Omit<AcademicUnitRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.units.push(rec);
    return rec;
  }
  async listAcademicUnits(courseId: string) {
    return this.units.filter((u) => u.courseId === courseId);
  }

  async createLearningObjective(input: Omit<LearningObjectiveRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.objectives.push(rec);
    return rec;
  }

  async listPrerequisites(entityType: string) {
    return this.prerequisites.filter((p) => p.sourceEntityType === entityType);
  }
  async createPrerequisite(input: Omit<AcademicPrerequisiteRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.prerequisites.push(rec);
    return rec;
  }
}
