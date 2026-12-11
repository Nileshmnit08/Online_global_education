export interface AcademicQueryFilter {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  countryId?: string;
  pathwayId?: string;
  curriculumId?: string;
  educationLevelId?: string;
  subjectId?: string;
  courseId?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface CountryRecord {
  id: string;
  isoCode2: string;
  isoCode3: string;
  name: string;
  phoneCode: string;
  isActive: boolean;
}

export interface EducationSystemRecord {
  id: string;
  countryId: string | null;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface CurriculumRecord {
  id: string;
  educationSystemId: string | null;
  code: string;
  name: string;
  version: string;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
  status: string;
}

export interface EducationPathwayRecord {
  id: string;
  pathwayCode: string;
  pathwayName: string;
  pathwayType: 'SCHOOL' | 'PROFESSIONAL' | 'SKILL';
  description: string | null;
  progressionModel: 'GRADE' | 'LEVEL' | 'COMPETENCY' | 'PREREQUISITE';
  isActive: boolean;
}

export interface EducationLevelRecord {
  id: string;
  pathwayId: string | null;
  parentLevelId: string | null;
  code: string;
  name: string;
  sequenceOrder: number;
  description: string | null;
  status: string;
}

export interface GradeRecord {
  id: string;
  curriculumId: string | null;
  educationLevelId: string | null;
  gradeCode: string | null;
  gradeName: string | null;
  label: string;
  sequenceOrder: number;
  isActive: boolean;
}

export interface SubjectRecord {
  id: string;
  code: string;
  name: string;
  subjectCategory: string | null;
  description: string | null;
  isActive: boolean;
}

export interface SubjectMappingRecord {
  id: string;
  subjectId: string;
  curriculumId: string | null;
  pathwayId: string | null;
  educationLevelId: string;
  gradeId: string | null;
  isMandatory: boolean;
  sequenceOrder: number;
  status: string;
}

export interface CourseRecord {
  id: string;
  courseCode: string | null;
  title: string;
  slug: string;
  subjectId: string | null;
  educationLevelId: string | null;
  description: string | null;
  difficultyLevel: string;
  status: string;
}

export interface AcademicUnitRecord {
  id: string;
  courseId: string;
  parentUnitId: string | null;
  unitType: 'CHAPTER' | 'MODULE' | 'TOPIC' | 'SUBTOPIC';
  unitName: string;
  description: string | null;
  sequenceOrder: number;
  status: string;
}

export interface LearningObjectiveRecord {
  id: string;
  academicUnitId: string | null;
  code: string;
  objectiveName: string | null;
  statement: string;
  description: string | null;
  assessmentCriteria: unknown;
  status: string;
}

export interface AcademicPrerequisiteRecord {
  id: string;
  sourceEntityType: string | null;
  sourceEntityId: string | null;
  targetEntityType: string | null;
  targetEntityId: string | null;
  prerequisiteType: string;
}

export const ACADEMIC_REPOSITORY = Symbol('ACADEMIC_REPOSITORY');

export interface IAcademicRepository {
  listCountries(filter: AcademicQueryFilter): Promise<PaginatedResult<CountryRecord>>;
  createCountry(input: Omit<CountryRecord, 'id'>): Promise<CountryRecord>;

  listEducationSystems(filter: AcademicQueryFilter): Promise<PaginatedResult<EducationSystemRecord>>;
  createEducationSystem(input: Omit<EducationSystemRecord, 'id'>): Promise<EducationSystemRecord>;

  listCurricula(filter: AcademicQueryFilter): Promise<PaginatedResult<CurriculumRecord>>;
  findCurriculumById(id: string): Promise<CurriculumRecord | null>;
  createCurriculum(input: Omit<CurriculumRecord, 'id'>): Promise<CurriculumRecord>;
  updateCurriculumStatus(id: string, status: string): Promise<CurriculumRecord>;

  listPathways(filter: AcademicQueryFilter): Promise<PaginatedResult<EducationPathwayRecord>>;
  findPathwayById(id: string): Promise<EducationPathwayRecord | null>;
  createPathway(input: Omit<EducationPathwayRecord, 'id'>): Promise<EducationPathwayRecord>;

  listLevels(filter: AcademicQueryFilter): Promise<PaginatedResult<EducationLevelRecord>>;
  findLevelById(id: string): Promise<EducationLevelRecord | null>;
  createLevel(input: Omit<EducationLevelRecord, 'id'>): Promise<EducationLevelRecord>;

  listGrades(filter: AcademicQueryFilter): Promise<PaginatedResult<GradeRecord>>;
  createGrade(input: Omit<GradeRecord, 'id'>): Promise<GradeRecord>;

  listSubjects(filter: AcademicQueryFilter): Promise<PaginatedResult<SubjectRecord>>;
  findSubjectById(id: string): Promise<SubjectRecord | null>;
  createSubject(input: Omit<SubjectRecord, 'id'>): Promise<SubjectRecord>;

  createSubjectMapping(input: Omit<SubjectMappingRecord, 'id'>): Promise<SubjectMappingRecord>;
  listSubjectMappings(filter: AcademicQueryFilter): Promise<SubjectMappingRecord[]>;

  listCourses(filter: AcademicQueryFilter): Promise<PaginatedResult<CourseRecord>>;
  findCourseById(id: string): Promise<CourseRecord | null>;
  createCourse(input: Omit<CourseRecord, 'id'>): Promise<CourseRecord>;

  createAcademicUnit(input: Omit<AcademicUnitRecord, 'id'>): Promise<AcademicUnitRecord>;
  listAcademicUnits(courseId: string): Promise<AcademicUnitRecord[]>;

  createLearningObjective(input: Omit<LearningObjectiveRecord, 'id'>): Promise<LearningObjectiveRecord>;

  listPrerequisites(entityType: string): Promise<AcademicPrerequisiteRecord[]>;
  createPrerequisite(input: Omit<AcademicPrerequisiteRecord, 'id'>): Promise<AcademicPrerequisiteRecord>;
}
