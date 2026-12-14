import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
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
} from './interfaces/academic.interfaces';

@Injectable()
export class AcademicRepository implements IAcademicRepository {
  constructor(private readonly prisma: PrismaService) {}

  private paginate(filter: AcademicQueryFilter) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    return { page, limit, skip: (page - 1) * limit };
  }

  async listCountries(filter: AcademicQueryFilter): Promise<PaginatedResult<CountryRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.CountryWhereInput = filter.search
      ? { name: { contains: filter.search, mode: 'insensitive' } }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.country.findMany({ where, skip, take: limit, orderBy: { name: 'asc' } }),
      this.prisma.country.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async createCountry(input: Omit<CountryRecord, 'id'>): Promise<CountryRecord> {
    return this.prisma.country.create({ data: input });
  }

  async listEducationSystems(
    filter: AcademicQueryFilter,
  ): Promise<PaginatedResult<EducationSystemRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.EducationSystemWhereInput = {
      ...(filter.countryId ? { countryId: filter.countryId } : {}),
      ...(filter.search ? { name: { contains: filter.search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.educationSystem.findMany({ where, skip, take: limit, orderBy: { name: 'asc' } }),
      this.prisma.educationSystem.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async createEducationSystem(
    input: Omit<EducationSystemRecord, 'id'>,
  ): Promise<EducationSystemRecord> {
    return this.prisma.educationSystem.create({ data: input });
  }

  async listCurricula(filter: AcademicQueryFilter): Promise<PaginatedResult<CurriculumRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.CurriculumWhereInput = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.search ? { name: { contains: filter.search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.curriculum.findMany({ where, skip, take: limit, orderBy: { name: 'asc' } }),
      this.prisma.curriculum.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async findCurriculumById(id: string): Promise<CurriculumRecord | null> {
    return this.prisma.curriculum.findUnique({ where: { id } });
  }

  async createCurriculum(input: Omit<CurriculumRecord, 'id'>): Promise<CurriculumRecord> {
    return this.prisma.curriculum.create({ data: input });
  }

  async updateCurriculumStatus(id: string, status: string): Promise<CurriculumRecord> {
    return this.prisma.curriculum.update({ where: { id }, data: { status } });
  }

  async listPathways(
    filter: AcademicQueryFilter,
  ): Promise<PaginatedResult<EducationPathwayRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.EducationPathwayWhereInput = filter.search
      ? { pathwayName: { contains: filter.search, mode: 'insensitive' } }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.educationPathway.findMany({
        where,
        skip,
        take: limit,
        orderBy: { pathwayName: 'asc' },
      }),
      this.prisma.educationPathway.count({ where }),
    ]);
    return {
      items: items as EducationPathwayRecord[],
      total,
      page,
      limit,
    };
  }

  async findPathwayById(id: string): Promise<EducationPathwayRecord | null> {
    return (await this.prisma.educationPathway.findUnique({
      where: { id },
    })) as EducationPathwayRecord | null;
  }

  async createPathway(
    input: Omit<EducationPathwayRecord, 'id'>,
  ): Promise<EducationPathwayRecord> {
    return (await this.prisma.educationPathway.create({
      data: input,
    })) as EducationPathwayRecord;
  }

  async listLevels(filter: AcademicQueryFilter): Promise<PaginatedResult<EducationLevelRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.EducationLevelWhereInput = {
      ...(filter.pathwayId ? { pathwayId: filter.pathwayId } : {}),
      ...(filter.search ? { name: { contains: filter.search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.educationLevel.findMany({
        where,
        skip,
        take: limit,
        orderBy: { sequenceOrder: 'asc' },
      }),
      this.prisma.educationLevel.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async findLevelById(id: string): Promise<EducationLevelRecord | null> {
    return this.prisma.educationLevel.findUnique({ where: { id } });
  }

  async createLevel(input: Omit<EducationLevelRecord, 'id'>): Promise<EducationLevelRecord> {
    return this.prisma.educationLevel.create({ data: input });
  }

  async listGrades(filter: AcademicQueryFilter): Promise<PaginatedResult<GradeRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.GradeWhereInput = {
      ...(filter.curriculumId ? { curriculumId: filter.curriculumId } : {}),
      ...(filter.educationLevelId ? { educationLevelId: filter.educationLevelId } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.grade.findMany({
        where,
        skip,
        take: limit,
        orderBy: { sequenceOrder: 'asc' },
      }),
      this.prisma.grade.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async createGrade(input: Omit<GradeRecord, 'id'>): Promise<GradeRecord> {
    return this.prisma.grade.create({ data: input });
  }

  async listSubjects(filter: AcademicQueryFilter): Promise<PaginatedResult<SubjectRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    const where: Prisma.SubjectWhereInput = filter.search
      ? { name: { contains: filter.search, mode: 'insensitive' } }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.subject.findMany({ where, skip, take: limit, orderBy: { name: 'asc' } }),
      this.prisma.subject.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async findSubjectById(id: string): Promise<SubjectRecord | null> {
    return this.prisma.subject.findUnique({ where: { id } });
  }

  async createSubject(input: Omit<SubjectRecord, 'id'>): Promise<SubjectRecord> {
    return this.prisma.subject.create({ data: input });
  }

  async createSubjectMapping(
    input: Omit<SubjectMappingRecord, 'id'>,
  ): Promise<SubjectMappingRecord> {
    return this.prisma.academicSubjectMapping.create({ data: input });
  }

  async listSubjectMappings(filter: AcademicQueryFilter): Promise<SubjectMappingRecord[]> {
    return this.prisma.academicSubjectMapping.findMany({
      where: {
        ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
        ...(filter.educationLevelId ? { educationLevelId: filter.educationLevelId } : {}),
      },
      orderBy: { sequenceOrder: 'asc' },
    });
  }

  async listCourses(filter: AcademicQueryFilter): Promise<PaginatedResult<CourseRecord>> {
    const { page, limit, skip } = this.paginate(filter);
    // This list serves the public endpoint, so only published courses. Staff read other statuses at /admin/courses.
    const where: Prisma.CourseWhereInput = {
      status: 'PUBLISHED',
      ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
      ...(filter.educationLevelId ? { educationLevelId: filter.educationLevelId } : {}),
      ...(filter.search ? { title: { contains: filter.search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.course.findMany({ where, skip, take: limit, orderBy: { title: 'asc' } }),
      this.prisma.course.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async findCourseById(id: string): Promise<CourseRecord | null> {
    return this.prisma.course.findUnique({ where: { id } });
  }

  async createCourse(input: Omit<CourseRecord, 'id'>): Promise<CourseRecord> {
    return this.prisma.course.create({ data: input });
  }

  async createAcademicUnit(
    input: Omit<AcademicUnitRecord, 'id'>,
  ): Promise<AcademicUnitRecord> {
    return (await this.prisma.academicUnit.create({ data: input })) as AcademicUnitRecord;
  }

  async listAcademicUnits(courseId: string): Promise<AcademicUnitRecord[]> {
    return (await this.prisma.academicUnit.findMany({
      where: { courseId },
      orderBy: { sequenceOrder: 'asc' },
    })) as AcademicUnitRecord[];
  }

  async createLearningObjective(
    input: Omit<LearningObjectiveRecord, 'id'>,
  ): Promise<LearningObjectiveRecord> {
    return this.prisma.learningObjective.create({
      data: {
        ...input,
        assessmentCriteria: (input.assessmentCriteria ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  async listPrerequisites(entityType: string): Promise<AcademicPrerequisiteRecord[]> {
    return this.prisma.academicPrerequisite.findMany({
      where: { sourceEntityType: entityType },
    });
  }

  async createPrerequisite(
    input: Omit<AcademicPrerequisiteRecord, 'id'>,
  ): Promise<AcademicPrerequisiteRecord> {
    return this.prisma.academicPrerequisite.create({ data: input });
  }
}
