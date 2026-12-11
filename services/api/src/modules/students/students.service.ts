import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { CALENDAR_REPOSITORY, ICalendarRepository } from '../academic/calendar/calendar.interfaces';
import { GROUPS_REPOSITORY, IGroupsRepository } from '../academic/groups/groups.interfaces';
import { ACADEMIC_REPOSITORY, IAcademicRepository } from '../academic/interfaces/academic.interfaces';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../authorization/interfaces/authorization.interfaces';
import { ENROLMENT_REPOSITORY, IEnrolmentRepository } from '../enrolments/interfaces/enrolment.interfaces';
import {
  IDENTITY_REPOSITORY,
  IIdentityRepository,
} from '../identity/interfaces/identity.interfaces';
import { IUsersRepository, USERS_REPOSITORY } from '../users/interfaces/users.interfaces';
import { ProfileCompletionService } from '../users/profile-completion.service';
import {
  SaveOnboardingDto,
  SetActiveContextDto,
  UpdateLearningPreferencesDto,
  UpdateStudentSelfProfileDto,
} from './dto/students.dto';
import {
  AcademicContextItem,
  IStudentsRepository,
  ONBOARDING_STEP_CODES,
  STUDENTS_REPOSITORY,
} from './interfaces/students.interfaces';

@Injectable()
export class StudentsService {
  constructor(
    @Inject(STUDENTS_REPOSITORY) private readonly repo: IStudentsRepository,
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    @Inject(USERS_REPOSITORY) private readonly usersRepo: IUsersRepository,
    @Inject(ENROLMENT_REPOSITORY) private readonly enrolmentRepo: IEnrolmentRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    @Inject(GROUPS_REPOSITORY) private readonly groupsRepo: IGroupsRepository,
    @Inject(CALENDAR_REPOSITORY) private readonly calendarRepo: ICalendarRepository,
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly authzRepo: IAuthorizationRepository,
    private readonly completionService: ProfileCompletionService,
  ) {}

  async getOnboardingState(userId: string) {
    const profile = await this.repo.getOrCreateStudentProfile(userId);
    const steps = await this.repo.listOnboardingSteps(userId);
    return {
      onboardingStatus: profile.onboardingStatus,
      onboardingCompletedAt: profile.onboardingCompletedAt,
      steps: ONBOARDING_STEP_CODES.map((code) => {
        const saved = steps.find((s) => s.stepCode === code);
        return (
          saved ?? {
            stepCode: code,
            stepStatus: 'PENDING',
            stepPayload: {},
            completedAt: null,
          }
        );
      }),
    };
  }

  async saveOnboardingProgress(userId: string, dto: SaveOnboardingDto) {
    await this.repo.getOrCreateStudentProfile(userId);

    if (dto.completeOnboarding) {
      const common = await this.usersRepo.getProfileByUserId(userId);
      if (!common?.firstName || !common?.lastName) {
        throw new BadRequestException(
          'Basic profile (firstName and lastName) is required to complete onboarding',
        );
      }
    }

    const step = await this.repo.upsertOnboardingStep({
      studentId: userId,
      stepCode: dto.stepCode,
      stepStatus: dto.stepStatus,
      stepPayload: dto.stepPayload ?? {},
      completedAt: dto.stepStatus === 'COMPLETED' ? new Date() : null,
    });

    const nextStatus = dto.completeOnboarding ? 'COMPLETED' : 'IN_PROGRESS';
    await this.repo.updateStudentProfile(userId, {
      onboardingStatus: nextStatus,
      ...(dto.completeOnboarding ? { onboardingCompletedAt: new Date() } : {}),
    });

    return {
      onboardingStatus: nextStatus,
      step,
    };
  }

  async getStudentProfile(userId: string) {
    const [user, commonProfile, studentProfile, prefs, completion] = await Promise.all([
      this.identityRepo.findUserById(userId),
      this.usersRepo.getProfileByUserId(userId),
      this.repo.getOrCreateStudentProfile(userId),
      this.repo.getOrCreateLearningPreferences(userId),
      this.getProfileCompletion(userId),
    ]);

    return {
      userId,
      email: user?.email ?? null,
      mobileNumber: user?.mobileNumber ?? null,
      emailVerified: Boolean(user?.emailVerifiedAt),
      mobileVerified: Boolean(user?.mobileVerifiedAt),
      commonProfile,
      studentProfile,
      learningPreferences: prefs,
      profileCompletion: completion,
    };
  }

  async updateStudentProfile(userId: string, dto: UpdateStudentSelfProfileDto) {
    await this.usersRepo.upsertProfile(userId, {
      ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
      ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
      ...(dto.dateOfBirth !== undefined ? { dateOfBirth: new Date(dto.dateOfBirth) } : {}),
      ...(dto.countryCode !== undefined ? { countryCode: dto.countryCode } : {}),
      ...(dto.city !== undefined ? { city: dto.city } : {}),
      ...(dto.preferredLanguage !== undefined
        ? { preferredLanguage: dto.preferredLanguage }
        : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
    });

    const completion = await this.getProfileCompletion(userId);
    const updated = await this.repo.updateStudentProfile(userId, {
      ...(dto.preferredLanguage !== undefined
        ? { preferredLanguage: dto.preferredLanguage }
        : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      profileCompletionPercentage: completion.percentage,
    });

    await this.authzRepo.recordAuditLog({
      actorUserId: userId,
      targetUserId: userId,
      action: 'STUDENT_PROFILE_UPDATED',
      resourceType: 'STUDENT_PROFILE',
      resourceId: updated.id,
      oldValue: null,
      newValue: dto,
    });

    return this.getStudentProfile(userId);
  }

  async getProfileCompletion(userId: string) {
    const [user, common, student] = await Promise.all([
      this.identityRepo.findUserById(userId),
      this.usersRepo.getProfileByUserId(userId),
      this.repo.getOrCreateStudentProfile(userId),
    ]);

    return this.completionService.calculate(
      {
        roles: user?.roles ?? ['STUDENT'],
        firstName: common?.firstName,
        lastName: common?.lastName,
        profilePhotoId: common?.profilePhotoId,
        emailVerified: Boolean(user?.emailVerifiedAt),
        mobileVerified: Boolean(user?.mobileVerifiedAt),
        countryCode: common?.countryCode,
        city: common?.city,
        preferredLanguage: student.preferredLanguage ?? common?.preferredLanguage,
        timezone: student.timezone ?? common?.timezone,
        hasRoleSpecificDetails: Boolean(student.studentCode),
      },
      'STUDENT',
    );
  }

  async getAcademicContexts(userId: string): Promise<AcademicContextItem[]> {
    const enrolments = await this.enrolmentRepo.listEnrolmentsByStudent(userId);
    const activeEnrolments = enrolments.filter((e) => e.status === 'ACTIVE');

    const contexts: AcademicContextItem[] = [];
    for (const enr of activeEnrolments) {
      const [pathway, level] = await Promise.all([
        this.academicRepo.findPathwayById(enr.pathwayId),
        this.academicRepo.findLevelById(enr.educationLevelId),
      ]);
      contexts.push({
        enrolmentId: enr.id,
        enrolmentNumber: enr.enrolmentNumber,
        enrolmentType: enr.enrolmentType,
        pathwayId: enr.pathwayId,
        pathwayName: pathway?.pathwayName ?? 'Learning Pathway',
        pathwayType: pathway?.pathwayType ?? 'SCHOOL',
        educationLevelId: enr.educationLevelId,
        educationLevelName: level?.name ?? 'Level',
        curriculumId: enr.curriculumId,
        academicYearId: enr.academicYearId,
        institutionId: enr.institutionId,
        status: enr.status,
      });
    }
    return contexts;
  }

  async setActiveContext(userId: string, dto: SetActiveContextDto) {
    const enrolment = await this.enrolmentRepo.findEnrolmentById(dto.enrolmentId);
    if (!enrolment || enrolment.studentId !== userId) {
      throw new ForbiddenException(
        'Cannot select an academic context that does not belong to you',
      );
    }
    if (enrolment.status !== 'ACTIVE') {
      throw new BadRequestException(
        `Cannot activate context with status ${enrolment.status}`,
      );
    }

    await this.repo.updateStudentProfile(userId, {
      activeEnrolmentId: enrolment.id,
    });
    return { activeEnrolmentId: enrolment.id };
  }

  async getLearningPreferences(userId: string) {
    return this.repo.getOrCreateLearningPreferences(userId);
  }

  async updateLearningPreferences(
    userId: string,
    dto: UpdateLearningPreferencesDto,
  ) {
    return this.repo.updateLearningPreferences(userId, dto);
  }

  async getDashboard(userId: string) {
    const [
      user,
      common,
      studentProfile,
      completion,
      availableContexts,
      allCourses,
      groups,
      eventsResult,
    ] = await Promise.all([
      this.identityRepo.findUserById(userId),
      this.usersRepo.getProfileByUserId(userId),
      this.repo.getOrCreateStudentProfile(userId),
      this.getProfileCompletion(userId),
      this.getAcademicContexts(userId),
      this.enrolmentRepo.listCourseEnrolmentsByStudent(userId),
      this.groupsRepo.listGroupsForStudent(userId),
      this.calendarRepo.listEvents({ page: 1, limit: 10, includePrivate: false }),
    ]);

    const activeContext =
      availableContexts.find((c) => c.enrolmentId === studentProfile.activeEnrolmentId) ??
      availableContexts[0] ??
      null;

    const enrolledSubjects = activeContext
      ? await this.enrolmentRepo.listSubjectEnrolments(activeContext.enrolmentId)
      : [];

    const activeCourses = allCourses.filter(
      (c) =>
        c.status === 'ACTIVE' &&
        (!activeContext ||
          !c.studentEnrolmentId ||
          c.studentEnrolmentId === activeContext.enrolmentId),
    );

    const contextGroups = activeContext
      ? groups.filter(
          (g) => !g.pathwayId || g.pathwayId === activeContext.pathwayId,
        )
      : groups;

    return {
      welcome: {
        userId,
        firstName: common?.firstName ?? null,
        lastName: common?.lastName ?? null,
        email: user?.email ?? null,
        onboardingStatus: studentProfile.onboardingStatus,
        profileCompletionPercentage: completion.percentage,
      },
      activeContext,
      availableContexts,
      activeCourses,
      currentGroups: contextGroups,
      enrolledSubjects,
      upcomingEvents: eventsResult.items,
      announcements: [],
      // Honest empty/placeholder states — never fabricated metrics
      learningProgress: {
        status: 'NOT_INTEGRATED',
        percentage: null,
        message: 'Learning progress will appear once lessons are started.',
      },
      attendance: {
        status: 'NOT_INTEGRATED',
        percentage: null,
        message: 'Attendance tracking will appear once live classes are integrated.',
      },
    };
  }
}
