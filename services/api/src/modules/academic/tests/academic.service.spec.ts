import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { AcademicService } from '../academic.service';
import { InMemoryAcademicRepository } from './in-memory-academic.repository';

describe('AcademicService (Unit & Business Logic Tests)', () => {
  let repo: InMemoryAcademicRepository;
  let authzRepo: InMemoryAuthorizationRepository;
  let service: AcademicService;
  const actorId = 'admin-1';

  beforeEach(() => {
    repo = new InMemoryAcademicRepository();
    authzRepo = new InMemoryAuthorizationRepository();
    service = new AcademicService(repo, authzRepo);
  });

  it('builds School and Professional (Veterinary/Dairy) hierarchies with reusable subjects', async () => {
    const india = await service.createCountry(actorId, {
      isoCode2: 'IN',
      isoCode3: 'IND',
      name: 'India',
      phoneCode: '+91',
    });
    const sys = await service.createEducationSystem(actorId, {
      countryId: india.id,
      code: 'IN_SCHOOL',
      name: 'Indian School Education',
    });
    const cbse = await service.createCurriculum(actorId, {
      educationSystemId: sys.id,
      code: 'CBSE',
      name: 'CBSE',
      version: '2026.1',
    });

    const schoolPathway = await service.createPathway(actorId, {
      pathwayCode: 'SCHOOL_STD',
      pathwayName: 'School Education',
      pathwayType: 'SCHOOL',
      progressionModel: 'GRADE',
    });
    const vetPathway = await service.createPathway(actorId, {
      pathwayCode: 'VET_PRO',
      pathwayName: 'Veterinary Learning Pathway',
      pathwayType: 'PROFESSIONAL',
      progressionModel: 'COMPETENCY',
    });

    const secondaryLevel = await service.createLevel(actorId, {
      pathwayId: schoolPathway.id,
      code: 'SECONDARY',
      name: 'Secondary Education',
      sequenceOrder: 3,
    });
    const vetFoundation = await service.createLevel(actorId, {
      pathwayId: vetPathway.id,
      code: 'VET_FOUNDATION',
      name: 'Foundation Level',
      sequenceOrder: 1,
    });

    // School uses grades; Professional pathway does not require grades
    const class10 = await service.createGrade(actorId, {
      curriculumId: cbse.id,
      educationLevelId: secondaryLevel.id,
      gradeCode: 'CLASS_10',
      gradeName: 'Class 10',
      sequenceOrder: 10,
    });

    // Reusable subject mapped to both School and Professional pathways
    const biology = await service.createSubject(actorId, {
      code: 'BIO',
      name: 'Biology & Life Sciences',
      subjectCategory: 'Science',
    });

    await service.mapSubject(actorId, {
      subjectId: biology.id,
      curriculumId: cbse.id,
      pathwayId: schoolPathway.id,
      educationLevelId: secondaryLevel.id,
      gradeId: class10.id,
      isMandatory: true,
    });

    await service.mapSubject(actorId, {
      subjectId: biology.id,
      pathwayId: vetPathway.id,
      educationLevelId: vetFoundation.id,
      isMandatory: true,
    });

    expect(repo.subjectMappings).toHaveLength(2);

    const course = await service.createCourse(actorId, {
      courseCode: 'VET_ANATOMY_101',
      title: 'Animal Anatomy Fundamentals',
      subjectId: biology.id,
      educationLevelId: vetFoundation.id,
    });
    const moduleUnit = await service.createAcademicUnit(actorId, {
      courseId: course.id,
      unitType: 'MODULE',
      unitName: 'Digestive System',
      sequenceOrder: 1,
    });
    const lo = await service.createLearningObjective(actorId, {
      academicUnitId: moduleUnit.id,
      code: 'LO_RUMEN_01',
      objectiveName: 'Identify the main parts of the rumen',
    });

    expect(lo.code).toBe('LO_RUMEN_01');
  });

  it('rejects circular prerequisite dependencies and protects published curricula', async () => {
    const pathway = await service.createPathway(actorId, {
      pathwayCode: 'DAIRY_PRO',
      pathwayName: 'Dairy Learning Pathway',
      pathwayType: 'PROFESSIONAL',
      progressionModel: 'PREREQUISITE',
    });
    const level = await service.createLevel(actorId, {
      pathwayId: pathway.id,
      code: 'L1',
      name: 'Foundation',
    });
    const subj = await service.createSubject(actorId, { code: 'DAIRY', name: 'Dairy Science' });
    const c1 = await service.createCourse(actorId, {
      courseCode: 'C1',
      title: 'Course 1',
      subjectId: subj.id,
      educationLevelId: level.id,
    });
    const c2 = await service.createCourse(actorId, {
      courseCode: 'C2',
      title: 'Course 2',
      subjectId: subj.id,
      educationLevelId: level.id,
    });
    const c3 = await service.createCourse(actorId, {
      courseCode: 'C3',
      title: 'Course 3',
      subjectId: subj.id,
      educationLevelId: level.id,
    });

    // C2 requires C1, C3 requires C2
    await service.configurePrerequisite(actorId, {
      sourceEntityType: 'COURSE',
      sourceEntityId: c2.id,
      targetEntityType: 'COURSE',
      targetEntityId: c1.id,
    });
    await service.configurePrerequisite(actorId, {
      sourceEntityType: 'COURSE',
      sourceEntityId: c3.id,
      targetEntityType: 'COURSE',
      targetEntityId: c2.id,
    });

    // Making C1 require C3 forms a cycle C1 -> C3 -> C2 -> C1 and must be rejected
    await expect(
      service.configurePrerequisite(actorId, {
        sourceEntityType: 'COURSE',
        sourceEntityId: c1.id,
        targetEntityType: 'COURSE',
        targetEntityId: c3.id,
      }),
    ).rejects.toThrow(BadRequestException);

    // Published curriculum cannot be re-published/overwritten
    const curr = await service.createCurriculum(actorId, { code: 'ICSE', name: 'ICSE' });
    await service.publishCurriculum(actorId, curr.id);
    await expect(service.publishCurriculum(actorId, curr.id)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
