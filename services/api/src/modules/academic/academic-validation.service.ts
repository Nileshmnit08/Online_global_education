import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IDENTITY_REPOSITORY,
  IIdentityRepository,
} from '../identity/interfaces/identity.interfaces';
import { CALENDAR_REPOSITORY, ICalendarRepository } from './calendar/calendar.interfaces';
import {
  COURSE_CONTENT_REPOSITORY,
  ICourseContentRepository,
} from './courses/course-content.interfaces';
import { GROUPS_REPOSITORY, IGroupsRepository } from './groups/groups.interfaces';
import { ACADEMIC_REPOSITORY, IAcademicRepository } from './interfaces/academic.interfaces';

@Injectable()
export class AcademicValidationService {
  constructor(
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    @Inject(COURSE_CONTENT_REPOSITORY)
    private readonly courseContentRepo: ICourseContentRepository,
    @Inject(CALENDAR_REPOSITORY) private readonly calendarRepo: ICalendarRepository,
    @Inject(GROUPS_REPOSITORY) private readonly groupsRepo: IGroupsRepository,
  ) {}

  async validateAcademicContext(input: {
    pathwayId: string;
    educationLevelId: string;
    curriculumId?: string | null;
    academicYearId?: string | null;
  }) {
    const pathway = await this.academicRepo.findPathwayById(input.pathwayId);
    if (!pathway || !pathway.isActive) {
      throw new NotFoundException('Active education pathway not found');
    }

    const level = await this.academicRepo.findLevelById(input.educationLevelId);
    if (!level) {
      throw new NotFoundException('Education level not found');
    }
    if (level.pathwayId && level.pathwayId !== input.pathwayId) {
      throw new BadRequestException('Education level does not belong to selected pathway');
    }

    if (input.curriculumId) {
      const curr = await this.academicRepo.findCurriculumById(input.curriculumId);
      if (!curr || curr.status === 'ARCHIVED') {
        throw new BadRequestException('Curriculum is invalid or archived');
      }
    }

    if (input.academicYearId) {
      const year = await this.calendarRepo.findYearById(input.academicYearId);
      if (!year) throw new NotFoundException('Academic year not found');
      if (year.status === 'COMPLETED') {
        throw new BadRequestException('Academic year is already completed');
      }
    }

    return { pathway, level };
  }

  async validateSubjectAndCourse(input: {
    subjectId: string;
    educationLevelId: string;
    courseId: string;
  }) {
    const mappings = await this.academicRepo.listSubjectMappings({
      educationLevelId: input.educationLevelId,
      subjectId: input.subjectId,
    });
    if (mappings.length === 0) {
      throw new BadRequestException('Subject is not mapped to the selected education level');
    }

    const course = await this.courseContentRepo.getCourseMeta(input.courseId);
    if (!course) throw new NotFoundException('Course not found');
    if (course.status !== 'PUBLISHED') {
      throw new BadRequestException('Course must be PUBLISHED for student access');
    }
    return course;
  }

  async validateGroupAllocation(input: {
    groupId: string;
    studentId: string;
    expectedInstitutionId?: string | null;
  }) {
    const user = await this.identityRepo.findUserById(input.studentId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new ForbiddenException('Student account is not ACTIVE');
    }

    const group = await this.groupsRepo.findGroupById(input.groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    if (group.status !== 'ACTIVE') {
      throw new BadRequestException(`Group is ${group.status} and not accepting members`);
    }

    if (
      input.expectedInstitutionId &&
      group.institutionId &&
      group.institutionId !== input.expectedInstitutionId
    ) {
      throw new ForbiddenException('Group belongs to a different institution');
    }

    const activeCount = await this.groupsRepo.countActiveMembers(input.groupId);
    if (activeCount >= group.capacity) {
      throw new BadRequestException('Group capacity is full');
    }

    const existing = await this.groupsRepo.findActiveMembership(input.groupId, input.studentId);
    if (existing) {
      throw new ConflictException('Student is already an active member of this group');
    }

    return group;
  }
}
