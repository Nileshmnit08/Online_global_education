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
} from '../authorization/interfaces/authorization.interfaces';
import {
  AcademicQueryDto,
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
import {
  ACADEMIC_REPOSITORY,
  IAcademicRepository,
} from './interfaces/academic.interfaces';

@Injectable()
export class AcademicService {
  constructor(
    @Inject(ACADEMIC_REPOSITORY) private readonly repo: IAcademicRepository,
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

  listCountries(query: AcademicQueryDto) {
    return this.repo.listCountries(query);
  }

  async createCountry(actorId: string, dto: CreateCountryDto) {
    const created = await this.repo.createCountry({
      isoCode2: dto.isoCode2.toUpperCase(),
      isoCode3: dto.isoCode3.toUpperCase(),
      name: dto.name,
      phoneCode: dto.phoneCode,
      isActive: dto.isActive ?? true,
    });
    await this.audit(actorId, 'ACADEMIC_COUNTRY_CREATED', 'COUNTRY', created.id, created);
    return created;
  }

  listEducationSystems(query: AcademicQueryDto) {
    return this.repo.listEducationSystems(query);
  }

  async createEducationSystem(actorId: string, dto: CreateEducationSystemDto) {
    const created = await this.repo.createEducationSystem({
      countryId: dto.countryId ?? null,
      code: dto.code.toUpperCase(),
      name: dto.name,
      description: dto.description ?? null,
      isActive: true,
    });
    await this.audit(actorId, 'ACADEMIC_SYSTEM_CREATED', 'EDUCATION_SYSTEM', created.id, created);
    return created;
  }

  listCurricula(query: AcademicQueryDto) {
    return this.repo.listCurricula(query);
  }

  async createCurriculum(actorId: string, dto: CreateCurriculumDto) {
    const created = await this.repo.createCurriculum({
      educationSystemId: dto.educationSystemId ?? null,
      code: dto.code.toUpperCase(),
      name: dto.name,
      version: dto.version ?? '1.0',
      effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : null,
      effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
      status: 'DRAFT',
    });
    await this.audit(actorId, 'CURRICULUM_CREATED', 'CURRICULUM', created.id, created);
    return created;
  }

  async publishCurriculum(actorId: string, curriculumId: string) {
    const existing = await this.repo.findCurriculumById(curriculumId);
    if (!existing) throw new NotFoundException('Curriculum not found');
    if (existing.status === 'PUBLISHED') {
      throw new ForbiddenException('Published curriculum versions cannot be silently overwritten; create a new version');
    }
    const updated = await this.repo.updateCurriculumStatus(curriculumId, 'PUBLISHED');
    await this.audit(actorId, 'CURRICULUM_PUBLISHED', 'CURRICULUM', curriculumId, updated);
    return updated;
  }

  listPathways(query: AcademicQueryDto) {
    return this.repo.listPathways(query);
  }

  async createPathway(actorId: string, dto: CreatePathwayDto) {
    const created = await this.repo.createPathway({
      pathwayCode: dto.pathwayCode.toUpperCase(),
      pathwayName: dto.pathwayName,
      pathwayType: dto.pathwayType,
      description: dto.description ?? null,
      progressionModel: dto.progressionModel,
      isActive: true,
    });
    await this.audit(actorId, 'PATHWAY_CREATED', 'PATHWAY', created.id, created);
    return created;
  }

  listLevels(query: AcademicQueryDto) {
    return this.repo.listLevels(query);
  }

  async createLevel(actorId: string, dto: CreateLevelDto) {
    const pathway = await this.repo.findPathwayById(dto.pathwayId);
    if (!pathway) throw new NotFoundException('Education pathway not found');

    const created = await this.repo.createLevel({
      pathwayId: dto.pathwayId,
      parentLevelId: dto.parentLevelId ?? null,
      code: dto.code.toUpperCase(),
      name: dto.name,
      sequenceOrder: dto.sequenceOrder ?? 0,
      description: dto.description ?? null,
      status: 'PUBLISHED',
    });
    await this.audit(actorId, 'LEVEL_CREATED', 'EDUCATION_LEVEL', created.id, created);
    return created;
  }

  listGrades(query: AcademicQueryDto) {
    return this.repo.listGrades(query);
  }

  async createGrade(actorId: string, dto: CreateGradeDto) {
    const curriculum = await this.repo.findCurriculumById(dto.curriculumId);
    if (!curriculum) throw new NotFoundException('Curriculum not found');
    const level = await this.repo.findLevelById(dto.educationLevelId);
    if (!level) throw new NotFoundException('Education level not found');

    const created = await this.repo.createGrade({
      curriculumId: dto.curriculumId,
      educationLevelId: dto.educationLevelId,
      gradeCode: dto.gradeCode.toUpperCase(),
      gradeName: dto.gradeName,
      label: dto.gradeName,
      sequenceOrder: dto.sequenceOrder ?? 0,
      isActive: true,
    });
    await this.audit(actorId, 'GRADE_CREATED', 'GRADE', created.id, created);
    return created;
  }

  listSubjects(query: AcademicQueryDto) {
    return this.repo.listSubjects(query);
  }

  async createSubject(actorId: string, dto: CreateSubjectDto) {
    const created = await this.repo.createSubject({
      code: dto.code.toUpperCase(),
      name: dto.name,
      subjectCategory: dto.subjectCategory ?? null,
      description: dto.description ?? null,
      isActive: true,
    });
    await this.audit(actorId, 'SUBJECT_CREATED', 'SUBJECT', created.id, created);
    return created;
  }

  async mapSubject(actorId: string, dto: CreateSubjectMappingDto) {
    if (!dto.curriculumId && !dto.pathwayId) {
      throw new BadRequestException('Either curriculumId or pathwayId must be provided');
    }
    const subject = await this.repo.findSubjectById(dto.subjectId);
    if (!subject) throw new NotFoundException('Subject not found');
    const level = await this.repo.findLevelById(dto.educationLevelId);
    if (!level) throw new NotFoundException('Education level not found');

    const mapping = await this.repo.createSubjectMapping({
      subjectId: dto.subjectId,
      curriculumId: dto.curriculumId ?? null,
      pathwayId: dto.pathwayId ?? null,
      educationLevelId: dto.educationLevelId,
      gradeId: dto.gradeId ?? null,
      isMandatory: dto.isMandatory ?? true,
      sequenceOrder: dto.sequenceOrder ?? 0,
      status: 'ACTIVE',
    });
    await this.audit(actorId, 'SUBJECT_MAPPED', 'SUBJECT_MAPPING', mapping.id, mapping);
    return mapping;
  }

  listCourses(query: AcademicQueryDto) {
    return this.repo.listCourses(query);
  }

  async createCourse(actorId: string, dto: CreateCourseDto) {
    const subject = await this.repo.findSubjectById(dto.subjectId);
    if (!subject) throw new NotFoundException('Subject not found');
    const level = await this.repo.findLevelById(dto.educationLevelId);
    if (!level) throw new NotFoundException('Education level not found');

    const slug = `${dto.courseCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`;
    const created = await this.repo.createCourse({
      courseCode: dto.courseCode.toUpperCase(),
      title: dto.title,
      slug,
      subjectId: dto.subjectId,
      educationLevelId: dto.educationLevelId,
      description: dto.description ?? null,
      difficultyLevel: dto.difficultyLevel ?? 'BEGINNER',
      status: 'DRAFT',
    });
    await this.audit(actorId, 'COURSE_CREATED', 'COURSE', created.id, created);
    return created;
  }

  async createAcademicUnit(actorId: string, dto: CreateAcademicUnitDto) {
    const course = await this.repo.findCourseById(dto.courseId);
    if (!course) throw new NotFoundException('Course not found');

    const created = await this.repo.createAcademicUnit({
      courseId: dto.courseId,
      parentUnitId: dto.parentUnitId ?? null,
      unitType: dto.unitType,
      unitName: dto.unitName,
      description: dto.description ?? null,
      sequenceOrder: dto.sequenceOrder ?? 0,
      status: 'PUBLISHED',
    });
    await this.audit(actorId, 'ACADEMIC_UNIT_CREATED', 'ACADEMIC_UNIT', created.id, created);
    return created;
  }

  async createLearningObjective(actorId: string, dto: CreateLearningObjectiveDto) {
    const created = await this.repo.createLearningObjective({
      academicUnitId: dto.academicUnitId,
      code: dto.code.toUpperCase(),
      objectiveName: dto.objectiveName,
      statement: dto.objectiveName,
      description: dto.description ?? null,
      assessmentCriteria: dto.assessmentCriteria ?? {},
      status: 'ACTIVE',
    });
    await this.audit(actorId, 'LEARNING_OBJECTIVE_CREATED', 'LEARNING_OBJECTIVE', created.id, created);
    return created;
  }

  async configurePrerequisite(actorId: string, dto: CreatePrerequisiteDto) {
    if (
      dto.sourceEntityType === dto.targetEntityType &&
      dto.sourceEntityId === dto.targetEntityId
    ) {
      throw new BadRequestException('An entity cannot be a prerequisite of itself');
    }

    // Prevent circular prerequisite dependencies via BFS
    if (dto.sourceEntityType === dto.targetEntityType) {
      const existing = await this.repo.listPrerequisites(dto.sourceEntityType);
      const adjacency = new Map<string, string[]>();
      for (const edge of existing) {
        if (!edge.sourceEntityId || !edge.targetEntityId) continue;
        const list = adjacency.get(edge.sourceEntityId) ?? [];
        list.push(edge.targetEntityId);
        adjacency.set(edge.sourceEntityId, list);
      }

      // Check if targetEntityId can already reach sourceEntityId
      const visited = new Set<string>();
      const queue: string[] = [dto.targetEntityId];
      while (queue.length > 0) {
        const current = queue.shift()!;
        if (current === dto.sourceEntityId) {
          throw new BadRequestException(
            'Circular prerequisite dependency detected and rejected',
          );
        }
        if (visited.has(current)) continue;
        visited.add(current);
        for (const next of adjacency.get(current) ?? []) {
          queue.push(next);
        }
      }
    }

    const created = await this.repo.createPrerequisite({
      sourceEntityType: dto.sourceEntityType,
      sourceEntityId: dto.sourceEntityId,
      targetEntityType: dto.targetEntityType,
      targetEntityId: dto.targetEntityId,
      prerequisiteType: dto.prerequisiteType ?? 'REQUIRED',
    });
    await this.audit(actorId, 'PREREQUISITE_CREATED', 'PREREQUISITE', created.id, created);
    return created;
  }
}
