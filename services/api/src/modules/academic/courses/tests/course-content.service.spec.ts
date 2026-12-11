import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { AcademicService } from '../../academic.service';
import { InMemoryAcademicRepository } from '../../tests/in-memory-academic.repository';
import { CourseContentService } from '../course-content.service';
import { InMemoryCourseContentRepository } from './in-memory-course-content.repository';

describe('CourseContentService (EDU-014 Unit & Business Logic Tests)', () => {
  let academicRepo: InMemoryAcademicRepository;
  let contentRepo: InMemoryCourseContentRepository;
  let academicService: AcademicService;
  let service: CourseContentService;
  const actorId = 'acad-mgr-1';

  beforeEach(() => {
    academicRepo = new InMemoryAcademicRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    contentRepo = new InMemoryCourseContentRepository(academicRepo);
    academicService = new AcademicService(academicRepo, authzRepo);
    service = new CourseContentService(contentRepo, authzRepo);
  });

  it('builds hierarchical School Math & Veterinary courses with objectives, competencies, and versioning', async () => {
    const pathway = await academicService.createPathway(actorId, {
      pathwayCode: 'SCHOOL',
      pathwayName: 'School Education',
      pathwayType: 'SCHOOL',
      progressionModel: 'GRADE',
    });
    const level = await academicService.createLevel(actorId, {
      pathwayId: pathway.id,
      code: 'CLASS_10',
      name: 'Class 10',
    });
    const math = await academicService.createSubject(actorId, {
      code: 'MATH',
      name: 'Mathematics',
    });
    const course = await academicService.createCourse(actorId, {
      courseCode: 'MATH_10',
      title: 'Mathematics — Class 10',
      subjectId: math.id,
      educationLevelId: level.id,
    });

    const ch4 = await service.addChapter(actorId, course.id, {
      chapterCode: 'CH_04',
      chapterName: 'Quadratic Equations',
      sequenceOrder: 4,
    });
    const topic = await service.addTopic(actorId, ch4.id, {
      topicCode: 'TOP_QUAD',
      topicName: 'Quadratic Formula',
      sequenceOrder: 1,
    });
    const subtopic = await service.addTopic(actorId, ch4.id, {
      parentTopicId: topic.id,
      topicCode: 'SUB_ROOTS',
      topicName: 'Nature of Roots',
      sequenceOrder: 2,
    });

    const comp = await service.createCompetency(actorId, {
      competencyCode: 'COMP_ALG',
      competencyName: 'Algebraic Problem Solving',
      competencyCategory: 'KNOWLEDGE',
    });

    await service.createObjective(actorId, {
      chapterTopicId: subtopic.id,
      code: 'LO_QUAD_01',
      objectiveName: 'Solve quadratic equations using appropriate methods',
      learningDomain: 'APPLICATION',
      proficiencyLevel: 'INTERMEDIATE',
      competencyIds: [comp.id],
    });

    // Draft structure hidden from public view
    await expect(service.getCourseStructure(course.id, false)).rejects.toThrow(
      ForbiddenException,
    );

    // Publish course -> public structure accessible & published version immutable
    await service.publishCourse(actorId, course.id, { changeSummary: 'v1 release' });
    const publicTree = await service.getCourseStructure(course.id, false);
    expect(publicTree.chapters).toHaveLength(1);
    expect(publicTree.chapters[0].topics).toHaveLength(2);

    await expect(
      service.updateCourse(actorId, course.id, { title: 'Silent Overwrite' }),
    ).rejects.toThrow(ForbiddenException);

    // Creating a new version transitions to v2 DRAFT
    const v2 = await service.createNewCourseVersion(actorId, course.id, 'v2 edits');
    expect(v2.versionNumber).toBe(2);
    expect(v2.status).toBe('DRAFT');
  });

  it('prevents circular topic hierarchies, circular course prerequisites, and publishing empty courses', async () => {
    const pathway = await academicService.createPathway(actorId, {
      pathwayCode: 'VET',
      pathwayName: 'Veterinary',
      pathwayType: 'PROFESSIONAL',
      progressionModel: 'PREREQUISITE',
    });
    const level = await academicService.createLevel(actorId, {
      pathwayId: pathway.id,
      code: 'FOUND',
      name: 'Foundation',
    });
    const subj = await academicService.createSubject(actorId, {
      code: 'ANAT',
      name: 'Animal Anatomy',
    });

    const c1 = await academicService.createCourse(actorId, {
      courseCode: 'VET_1',
      title: 'Animal Fundamentals',
      subjectId: subj.id,
      educationLevelId: level.id,
    });
    const c2 = await academicService.createCourse(actorId, {
      courseCode: 'VET_2',
      title: 'Ruminant Digestive System',
      subjectId: subj.id,
      educationLevelId: level.id,
    });

    // Empty course cannot be published
    await expect(service.publishCourse(actorId, c1.id, {})).rejects.toThrow(
      BadRequestException,
    );

    // Circular course prerequisites rejected
    await service.addCoursePrerequisite(actorId, c2.id, {
      prerequisiteCourseId: c1.id,
      requirementType: 'REQUIRED',
    });
    await expect(
      service.addCoursePrerequisite(actorId, c1.id, {
        prerequisiteCourseId: c2.id,
        requirementType: 'REQUIRED',
      }),
    ).rejects.toThrow(BadRequestException);

    // Circular topic hierarchy rejected
    const ch = await service.addChapter(actorId, c1.id, {
      chapterCode: 'M1',
      chapterName: 'Digestive System',
    });
    const t1 = await service.addTopic(actorId, ch.id, {
      topicCode: 'T1',
      topicName: 'Digestive Organs',
    });
    const t2 = await service.addTopic(actorId, ch.id, {
      parentTopicId: t1.id,
      topicCode: 'T2',
      topicName: 'Rumen Structure',
    });
    await expect(
      service.updateTopic(actorId, t1.id, { parentTopicId: t2.id }),
    ).rejects.toThrow(BadRequestException);
  });
});
