import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import {
  ACADEMIC_REPOSITORY,
  IAcademicRepository,
} from '../academic/interfaces/academic.interfaces';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../authorization/interfaces/authorization.interfaces';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminCreateEnrolmentDto,
  AvailableSubjectsQueryDto,
  CreateEnrolmentDto,
  EnrolmentSearchQueryDto,
  RegisterCourseDto,
  RejectEnrolmentDto,
  SelectSubjectsDto,
  TransferStudentDto,
} from './dto/enrolment.dto';
import { EnrolmentValidationService } from './enrolment-validation.service';
import {
  ENROLMENT_REPOSITORY,
  IEnrolmentRepository,
} from './interfaces/enrolment.interfaces';

@Injectable()
export class EnrolmentService {
  constructor(
    @Inject(ENROLMENT_REPOSITORY) private readonly repo: IEnrolmentRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly authzRepo: IAuthorizationRepository,
    private readonly validator: EnrolmentValidationService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  /**
   * EDU-TUTOR-E2E-004: Learn Mode lets a tutor learn on their own account, but not on a course they teach: they would
   * appear as their own student (roster, report card, register), which the class rules already refuse.
   */
  private async assertNotTeachingCourse(authUser: AuthenticatedUser, courseId: string) {
    if (!this.prisma || !(authUser.roles.includes('TUTOR') || authUser.roles.includes('TEACHER'))) return;
    if ((await tutorCourseIds(this.prisma, authUser.userId)).includes(courseId)) {
      throw new ForbiddenException('You teach this course, so you cannot enrol in it as a learner');
    }
  }

  private isPlatformAdmin(user: AuthenticatedUser): boolean {
    return user.roles.includes('SUPER_ADMIN') || user.roles.includes('PLATFORM_ADMIN');
  }

  private assertInstitutionAccess(
    resourceInstitutionId: string | null,
    actorInstitutionId?: string | null,
    isPlatformAdmin = false,
  ) {
    if (isPlatformAdmin) return;
    if (resourceInstitutionId && resourceInstitutionId !== actorInstitutionId) {
      throw new ForbiddenException('Cross-institution enrolment access is prohibited');
    }
  }

  private async audit(
    actorUserId: string,
    targetUserId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    newValue: unknown,
  ) {
    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId,
      action,
      resourceType,
      resourceId,
      oldValue: null,
      newValue,
    });
  }

  async createStudentEnrolmentRequest(
    authUser: AuthenticatedUser,
    dto: CreateEnrolmentDto,
  ) {
    await this.validator.validateStudentEnrolment({
      studentId: authUser.userId,
      pathwayId: dto.pathwayId,
      educationLevelId: dto.educationLevelId,
      curriculumId: dto.curriculumId ?? null,
      academicYearId: dto.academicYearId ?? null,
      gradeId: dto.gradeId ?? null,
    });

    const isDirect = !dto.institutionId;
    const enrolment = await this.repo.createEnrolment({
      studentId: authUser.userId,
      institutionId: dto.institutionId ?? null,
      academicYearId: dto.academicYearId ?? null,
      curriculumId: dto.curriculumId ?? null,
      pathwayId: dto.pathwayId,
      educationLevelId: dto.educationLevelId,
      gradeId: dto.gradeId ?? null,
      enrolmentNumber: `ENR-${randomUUID().slice(0, 8).toUpperCase()}`,
      enrolmentType: isDirect ? 'DIRECT' : 'INSTITUTION',
      status: isDirect ? 'ACTIVE' : 'PENDING',
      approvedBy: null,
      approvedAt: isDirect ? new Date() : null,
    });

    await this.audit(
      authUser.userId,
      authUser.userId,
      'ENROLMENT_CREATED',
      'STUDENT_ENROLMENT',
      enrolment.id,
      enrolment,
    );
    return enrolment;
  }

  async adminCreateEnrolment(
    actor: AuthenticatedUser,
    dto: AdminCreateEnrolmentDto,
    actorInstitutionId?: string | null,
  ) {
    this.assertInstitutionAccess(
      dto.institutionId ?? null,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    await this.validator.validateStudentEnrolment({
      studentId: dto.studentId,
      pathwayId: dto.pathwayId,
      educationLevelId: dto.educationLevelId,
      curriculumId: dto.curriculumId ?? null,
      academicYearId: dto.academicYearId ?? null,
      gradeId: dto.gradeId ?? null,
    });

    const autoApprove = dto.autoApprove ?? true;
    const enrolment = await this.repo.createEnrolment({
      studentId: dto.studentId,
      institutionId: dto.institutionId ?? null,
      academicYearId: dto.academicYearId ?? null,
      curriculumId: dto.curriculumId ?? null,
      pathwayId: dto.pathwayId,
      educationLevelId: dto.educationLevelId,
      gradeId: dto.gradeId ?? null,
      enrolmentNumber: `ENR-${randomUUID().slice(0, 8).toUpperCase()}`,
      enrolmentType: dto.institutionId ? 'INSTITUTION' : 'DIRECT',
      status: autoApprove ? 'ACTIVE' : 'PENDING',
      approvedBy: autoApprove ? actor.userId : null,
      approvedAt: autoApprove ? new Date() : null,
      classId: dto.classId ?? null,
    });

    await this.audit(
      actor.userId,
      dto.studentId,
      'ADMIN_ENROLMENT_CREATED',
      'STUDENT_ENROLMENT',
      enrolment.id,
      enrolment,
    );
    return enrolment;
  }

  async getMyEnrolments(studentId: string) {
    return this.repo.listEnrolmentsByStudent(studentId);
  }

  async getEnrolmentDetails(
    authUser: AuthenticatedUser,
    enrolmentId: string,
    actorInstitutionId?: string | null,
  ) {
    const enrolment = await this.repo.findEnrolmentById(enrolmentId);
    if (!enrolment) throw new NotFoundException('Enrolment not found');

    const isSelf = enrolment.studentId === authUser.userId;
    const isAdmin =
      this.isPlatformAdmin(authUser) ||
      (authUser.roles.includes('INSTITUTION_ADMIN') &&
        enrolment.institutionId === actorInstitutionId);
    const isParent = authUser.roles.includes('PARENT')
      ? await this.repo.isVerifiedParentOf(authUser.userId, enrolment.studentId)
      : false;

    if (!isSelf && !isAdmin && !isParent) {
      throw new ForbiddenException('Access denied: not authorised for this enrolment');
    }

    const subjects = await this.repo.listSubjectEnrolments(enrolment.id);
    return { ...enrolment, subjects };
  }

  async approveEnrolment(
    actor: AuthenticatedUser,
    enrolmentId: string,
    actorInstitutionId?: string | null,
  ) {
    const enrolment = await this.repo.findEnrolmentById(enrolmentId);
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    this.assertInstitutionAccess(
      enrolment.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    const updated = await this.repo.updateEnrolmentStatus(
      enrolmentId,
      'ACTIVE',
      actor.userId,
    );
    await this.audit(
      actor.userId,
      enrolment.studentId,
      'ENROLMENT_APPROVED',
      'STUDENT_ENROLMENT',
      enrolmentId,
      { status: 'ACTIVE' },
    );
    return updated;
  }

  async rejectEnrolment(
    actor: AuthenticatedUser,
    enrolmentId: string,
    dto: RejectEnrolmentDto,
    actorInstitutionId?: string | null,
  ) {
    const enrolment = await this.repo.findEnrolmentById(enrolmentId);
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    this.assertInstitutionAccess(
      enrolment.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    const updated = await this.repo.updateEnrolmentStatus(
      enrolmentId,
      'WITHDRAWN',
      actor.userId,
    );
    await this.audit(
      actor.userId,
      enrolment.studentId,
      'ENROLMENT_REJECTED',
      'STUDENT_ENROLMENT',
      enrolmentId,
      { status: 'WITHDRAWN', reason: dto.reason ?? null },
    );
    return updated;
  }

  async getAvailableSubjects(query: AvailableSubjectsQueryDto) {
    return this.academicRepo.listSubjectMappings({
      educationLevelId: query.educationLevelId,
      curriculumId: query.curriculumId,
    });
  }

  async selectSubjects(
    authUser: AuthenticatedUser,
    enrolmentId: string,
    dto: SelectSubjectsDto,
  ) {
    const enrolment = await this.repo.findEnrolmentById(enrolmentId);
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    if (enrolment.studentId !== authUser.userId && !this.isPlatformAdmin(authUser)) {
      throw new ForbiddenException('Cannot modify another student subjects');
    }

    await this.validator.validateSubjectSelection(
      enrolment.educationLevelId,
      dto.subjects.map((s) => s.subjectId),
    );

    return this.repo.addSubjectEnrolments(
      enrolmentId,
      dto.subjects.map((s) => ({
        subjectId: s.subjectId,
        isMandatory: s.isMandatory ?? true,
      })),
    );
  }

  async registerForCourse(authUser: AuthenticatedUser, dto: RegisterCourseDto) {
    const canOverride =
      Boolean(dto.prerequisiteOverride) &&
      (this.isPlatformAdmin(authUser) || authUser.roles.includes('ACADEMIC_MANAGER'));

    await this.assertNotTeachingCourse(authUser, dto.courseId);
    const validated = await this.validator.validateCourseRegistration({
      studentId: authUser.userId,
      courseId: dto.courseId,
      prerequisiteOverride: canOverride,
    });

    const created = await this.repo.createCourseEnrolment({
      studentId: authUser.userId,
      studentEnrolmentId: dto.studentEnrolmentId ?? null,
      courseId: validated.courseId,
      courseVersionId: null,
      enrolmentSource: 'DIRECT',
      status: 'ACTIVE',
    });

    if (!created) throw new ConflictException('Student is already enrolled in this course');

    await this.audit(
      authUser.userId,
      authUser.userId,
      'COURSE_REGISTERED',
      'STUDENT_COURSE_ENROLMENT',
      created.id,
      { courseId: validated.courseId, versionNumber: validated.versionNumber },
    );
    return created;
  }

  /** The caller's whole course enrolment history, newest first, including cancelled ones. */
  async getMyCourses(studentId: string) {
    const enrolments = await this.repo.listCourseEnrolmentsByStudent(studentId);
    const courses = new Map(
      (await this.repo.describeCourses([...new Set(enrolments.map((e) => e.courseId))])).map((c) => [c.id, c]),
    );
    return enrolments.map((e) => ({
      ...e,
      course: courses.get(e.courseId) ?? null,
      canCancel: e.enrolmentSource === 'DIRECT' && (e.status === 'PENDING' || e.status === 'ACTIVE'),
    }));
  }

  /**
   * Students may withdraw from a course they enrolled in themselves and have not completed.
   * The record and any progress are kept. Enrolments arranged by an institution or administrator are not.
   */
  async cancelCourseRegistration(authUser: AuthenticatedUser, enrolmentId: string) {
    const enrolment = await this.repo.findCourseEnrolment(enrolmentId);
    // Someone else's enrolment is reported exactly like one that does not exist.
    if (!enrolment || enrolment.studentId !== authUser.userId) {
      throw new NotFoundException('Enrolment not found');
    }
    if (enrolment.enrolmentSource !== 'DIRECT') {
      throw new ForbiddenException('This enrolment was arranged for you and cannot be cancelled here');
    }
    const dropped = await this.repo.dropCourseEnrolment(enrolmentId, authUser.userId);
    if (!dropped) {
      throw new ConflictException(`An enrolment that is ${enrolment.status.toLowerCase()} cannot be cancelled`);
    }
    await this.audit(
      authUser.userId,
      authUser.userId,
      'COURSE_REGISTRATION_CANCELLED',
      'STUDENT_COURSE_ENROLMENT',
      enrolmentId,
      { courseId: dropped.courseId, previousStatus: enrolment.status },
    );
    return dropped;
  }

  async transferStudent(
    actor: AuthenticatedUser,
    enrolmentId: string,
    dto: TransferStudentDto,
    actorInstitutionId?: string | null,
  ) {
    const enrolment = await this.repo.findEnrolmentById(enrolmentId);
    if (!enrolment) throw new NotFoundException('Enrolment not found');
    this.assertInstitutionAccess(
      enrolment.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    const transfer = await this.repo.transferStudentClass({
      studentEnrolmentId: enrolmentId,
      toClassId: dto.toClassId,
      academicYearId: dto.academicYearId,
      transferReason: dto.transferReason ?? null,
      approvedBy: actor.userId,
    });

    await this.audit(
      actor.userId,
      enrolment.studentId,
      'STUDENT_TRANSFERRED',
      'ACADEMIC_TRANSFER',
      transfer.id,
      transfer,
    );
    return transfer;
  }

  async searchEnrolments(
    actor: AuthenticatedUser,
    query: EnrolmentSearchQueryDto,
    actorInstitutionId?: string | null,
  ) {
    const scopedInstitutionId = this.isPlatformAdmin(actor)
      ? query.institutionId
      : (actorInstitutionId ?? query.institutionId);

    return this.repo.searchEnrolments({
      ...query,
      institutionId: scopedInstitutionId,
    });
  }
}
