import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ACADEMIC_REPOSITORY,
  IAcademicRepository,
} from '../academic/interfaces/academic.interfaces';
import {
  CALENDAR_REPOSITORY,
  ICalendarRepository,
} from '../academic/calendar/calendar.interfaces';
import {
  COURSE_CONTENT_REPOSITORY,
  ICourseContentRepository,
} from '../academic/courses/course-content.interfaces';
import {
  IDENTITY_REPOSITORY,
  IIdentityRepository,
} from '../identity/interfaces/identity.interfaces';
import {
  ENROLMENT_REPOSITORY,
  IEnrolmentRepository,
} from './interfaces/enrolment.interfaces';

@Injectable()
export class EnrolmentValidationService {
  constructor(
    @Inject(ENROLMENT_REPOSITORY) private readonly enrolmentRepo: IEnrolmentRepository,
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    @Inject(COURSE_CONTENT_REPOSITORY)
    private readonly courseContentRepo: ICourseContentRepository,
    @Inject(CALENDAR_REPOSITORY) private readonly calendarRepo: ICalendarRepository,
  ) {}

  async validateStudentEnrolment(input: {
    studentId: string;
    pathwayId: string;
    educationLevelId: string;
    curriculumId: string | null;
    academicYearId: string | null;
    gradeId: string | null;
  }): Promise<void> {
    const user = await this.identityRepo.findUserById(input.studentId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new ForbiddenException('Student account must be ACTIVE to enrol');
    }

    const pathway = await this.academicRepo.findPathwayById(input.pathwayId);
    if (!pathway || !pathway.isActive) {
      throw new NotFoundException('Active education pathway not found');
    }

    const level = await this.academicRepo.findLevelById(input.educationLevelId);
    if (!level) {
      throw new NotFoundException('Education level not found');
    }
    if (level.pathwayId && level.pathwayId !== input.pathwayId) {
      throw new BadRequestException(
        'Selected education level does not belong to the chosen pathway',
      );
    }

    if (input.curriculumId) {
      const curriculum = await this.academicRepo.findCurriculumById(input.curriculumId);
      if (!curriculum || curriculum.status === 'ARCHIVED') {
        throw new BadRequestException('Selected curriculum is invalid or archived');
      }
    }

    if (input.academicYearId) {
      const year = await this.calendarRepo.findYearById(input.academicYearId);
      if (!year) {
        throw new NotFoundException('Academic year not found');
      }
      if (year.status === 'COMPLETED') {
        throw new BadRequestException('Cannot enrol into a COMPLETED academic year');
      }
    }

    const conflict = await this.enrolmentRepo.findActiveEnrolmentConflict({
      studentId: input.studentId,
      pathwayId: input.pathwayId,
      educationLevelId: input.educationLevelId,
      academicYearId: input.academicYearId,
    });
    if (conflict) {
      throw new ConflictException(
        'Student already has an active or pending enrolment for this academic context',
      );
    }
  }

  async validateSubjectSelection(
    educationLevelId: string,
    subjectIds: string[],
  ): Promise<void> {
    const mappings = await this.academicRepo.listSubjectMappings({ educationLevelId });
    const allowedSubjectIds = new Set(mappings.map((m) => m.subjectId));
    for (const sid of subjectIds) {
      if (!allowedSubjectIds.has(sid)) {
        throw new BadRequestException(
          `Subject ${sid} is not mapped to the enrolment education level`,
        );
      }
    }
  }

  async validateCourseRegistration(input: {
    studentId: string;
    courseId: string;
    prerequisiteOverride?: boolean;
  }): Promise<{ courseId: string; versionNumber: number }> {
    const user = await this.identityRepo.findUserById(input.studentId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new ForbiddenException('Student account must be ACTIVE');
    }

    const course = await this.courseContentRepo.getCourseMeta(input.courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }
    if (course.status !== 'PUBLISHED') {
      throw new BadRequestException(
        'Cannot enrol in an unpublished or archived course',
      );
    }

    // Without a published version there is nothing to learn, and the course would not appear in My Courses.
    if (!(await this.enrolmentRepo.hasPublishedVersion(input.courseId))) {
      throw new BadRequestException('This course has no published lessons yet');
    }

    const existing = await this.enrolmentRepo.findActiveCourseEnrolment(
      input.studentId,
      input.courseId,
    );
    if (existing) {
      throw new ConflictException('Student is already enrolled in this course');
    }

    if (!input.prerequisiteOverride) {
      const allPrereqs = await this.courseContentRepo.listAllCoursePrerequisites();
      const requiredPrereqs = allPrereqs.filter(
        (p) => p.courseId === input.courseId && p.requirementType === 'REQUIRED',
      );
      if (requiredPrereqs.length > 0) {
        const studentCourses = await this.enrolmentRepo.listCourseEnrolmentsByStudent(
          input.studentId,
        );
        const completedIds = new Set(
          studentCourses
            .filter((c) => c.status === 'COMPLETED' || c.status === 'ACTIVE')
            .map((c) => c.courseId),
        );
        for (const req of requiredPrereqs) {
          if (!completedIds.has(req.prerequisiteCourseId)) {
            throw new BadRequestException(
              `Missing required prerequisite course: ${req.prerequisiteCourseId}`,
            );
          }
        }
      }
    }

    return { courseId: course.id, versionNumber: course.version };
  }
}
