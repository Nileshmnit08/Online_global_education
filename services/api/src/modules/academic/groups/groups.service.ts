import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../../authorization/interfaces/authorization.interfaces';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AllocateStudentsDto,
  AssignInstructorDto,
  CreateGroupDto,
  GroupQueryDto,
  MapGroupSubjectDto,
  TransferGroupStudentDto,
  UpdateGroupDto,
} from './dto/groups.dto';
import {
  GROUPS_REPOSITORY,
  IGroupsRepository,
} from './groups.interfaces';

@Injectable()
export class GroupsService {
  constructor(
    @Inject(GROUPS_REPOSITORY) private readonly repo: IGroupsRepository,
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly authzRepo: IAuthorizationRepository,
  ) {}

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
      throw new ForbiddenException('Cross-institution group access is prohibited');
    }
  }

  private async audit(
    actorUserId: string,
    targetUserId: string | null,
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

  listGroups(
    user: AuthenticatedUser,
    query: GroupQueryDto,
    actorInstitutionId?: string | null,
  ) {
    const scopedInstitutionId = this.isPlatformAdmin(user)
      ? query.institutionId
      : (actorInstitutionId ?? query.institutionId);
    return this.repo.listGroups({ ...query, institutionId: scopedInstitutionId });
  }

  async createGroup(
    actor: AuthenticatedUser,
    dto: CreateGroupDto,
    actorInstitutionId?: string | null,
  ) {
    this.assertInstitutionAccess(
      dto.institutionId ?? null,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    const startDate = dto.startDate ? new Date(dto.startDate) : null;
    const endDate = dto.endDate ? new Date(dto.endDate) : null;
    if (startDate && endDate && startDate > endDate) {
      throw new BadRequestException('Group startDate must be before or equal to endDate');
    }

    const capacity =
      dto.groupType === 'ONE_TO_ONE' ? 1 : (dto.capacity ?? 40);

    const created = await this.repo.createGroup(
      {
        groupCode: dto.groupCode.toUpperCase(),
        groupName: dto.groupName,
        groupType: dto.groupType,
        institutionId: dto.institutionId ?? null,
        academicYearId: dto.academicYearId ?? null,
        educationLevelId: dto.educationLevelId ?? null,
        gradeId: dto.gradeId ?? null,
        pathwayId: dto.pathwayId ?? null,
        courseId: dto.courseId ?? null,
        subjectId: dto.subjectId ?? null,
        parentGroupId: dto.parentGroupId ?? null,
        description: dto.description ?? null,
        capacity,
        status: 'DRAFT',
        startDate,
        endDate,
      },
      { allowSelfJoin: dto.allowSelfJoin ?? false },
    );
    await this.audit(actor.userId, null, 'GROUP_CREATED', 'ACADEMIC_GROUP', created.id, created);
    return created;
  }

  async updateGroup(
    actor: AuthenticatedUser,
    groupId: string,
    dto: UpdateGroupDto,
    actorInstitutionId?: string | null,
  ) {
    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    this.assertInstitutionAccess(
      group.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    if (dto.parentGroupId) {
      if (dto.parentGroupId === groupId) {
        throw new BadRequestException('Group cannot be its own parent');
      }
      let cursor: string | null = dto.parentGroupId;
      const visited = new Set<string>();
      while (cursor) {
        if (cursor === groupId) {
          throw new BadRequestException('Circular parent-group relationship detected');
        }
        if (visited.has(cursor)) break;
        visited.add(cursor);
        const parent = await this.repo.findGroupById(cursor);
        cursor = parent?.parentGroupId ?? null;
      }
    }

    if (dto.capacity !== undefined) {
      const activeCount = await this.repo.countActiveMembers(groupId);
      if (dto.capacity < activeCount) {
        throw new BadRequestException(
          `Capacity (${dto.capacity}) cannot be less than active members (${activeCount})`,
        );
      }
    }

    const updated = await this.repo.updateGroup(groupId, dto);
    await this.audit(actor.userId, null, 'GROUP_UPDATED', 'ACADEMIC_GROUP', groupId, dto);
    return updated;
  }

  async activateGroup(
    actor: AuthenticatedUser,
    groupId: string,
    actorInstitutionId?: string | null,
  ) {
    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    this.assertInstitutionAccess(
      group.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );
    const updated = await this.repo.updateGroup(groupId, { status: 'ACTIVE' });
    await this.audit(actor.userId, null, 'GROUP_ACTIVATED', 'ACADEMIC_GROUP', groupId, updated);
    return updated;
  }

  async allocateStudents(
    actor: AuthenticatedUser,
    groupId: string,
    dto: AllocateStudentsDto,
    actorInstitutionId?: string | null,
  ) {
    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    this.assertInstitutionAccess(
      group.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    if (group.status !== 'ACTIVE') {
      throw new BadRequestException(`Group is ${group.status} and not accepting members`);
    }

    const activeCount = await this.repo.countActiveMembers(groupId);
    if (activeCount + dto.students.length > group.capacity) {
      throw new BadRequestException('Group capacity exceeded');
    }

    const results = [];
    for (const item of dto.students) {
      const dup = await this.repo.findActiveMembership(groupId, item.studentId);
      if (dup) {
        throw new ConflictException(
          `Student ${item.studentId} already has an active membership in this group`,
        );
      }
      const created = await this.repo.allocateStudent({
        groupId,
        studentId: item.studentId,
        enrolmentId: item.enrolmentId ?? null,
        membershipRole: item.membershipRole ?? 'STUDENT',
      });
      results.push(created);
      await this.audit(
        actor.userId,
        item.studentId,
        'GROUP_STUDENT_ALLOCATED',
        'ACADEMIC_GROUP',
        groupId,
        created,
      );
    }

    return results;
  }

  async removeStudent(
    actor: AuthenticatedUser,
    groupId: string,
    studentId: string,
    actorInstitutionId?: string | null,
  ) {
    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    this.assertInstitutionAccess(
      group.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );
    const removed = await this.repo.removeStudent(groupId, studentId);
    if (!removed) throw new NotFoundException('Active membership not found');
    await this.audit(actor.userId, studentId, 'GROUP_STUDENT_REMOVED', 'ACADEMIC_GROUP', groupId, {});
    return { removed: true };
  }

  async transferStudent(
    actor: AuthenticatedUser,
    fromGroupId: string,
    dto: TransferGroupStudentDto,
    actorInstitutionId?: string | null,
  ) {
    if (fromGroupId === dto.toGroupId) {
      throw new BadRequestException('Source and destination groups must be different');
    }
    const fromGroup = await this.repo.findGroupById(fromGroupId);
    const toGroup = await this.repo.findGroupById(dto.toGroupId);
    if (!fromGroup || !toGroup) throw new NotFoundException('Group not found');

    this.assertInstitutionAccess(
      fromGroup.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );
    this.assertInstitutionAccess(
      toGroup.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    const existing = await this.repo.findActiveMembership(fromGroupId, dto.studentId);
    if (!existing) {
      throw new NotFoundException('Student does not have an active membership in source group');
    }

    const toCount = await this.repo.countActiveMembers(dto.toGroupId);
    if (toCount >= toGroup.capacity) {
      throw new BadRequestException('Destination group is at full capacity');
    }

    const transfer = await this.repo.transferStudent({
      fromGroupId,
      toGroupId: dto.toGroupId,
      studentId: dto.studentId,
      enrolmentId: existing.enrolmentId,
      reason: dto.reason ?? null,
      approvedBy: actor.userId,
    });

    await this.audit(
      actor.userId,
      dto.studentId,
      'GROUP_STUDENT_TRANSFERRED',
      'GROUP_TRANSFER',
      transfer.id,
      transfer,
    );
    return transfer;
  }

  async assignInstructor(
    actor: AuthenticatedUser,
    groupId: string,
    dto: AssignInstructorDto,
    actorInstitutionId?: string | null,
  ) {
    if (dto.instructorId === actor.userId && !this.isPlatformAdmin(actor)) {
      throw new ForbiddenException('Users cannot assign themselves as group instructors');
    }

    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    this.assertInstitutionAccess(
      group.institutionId,
      actorInstitutionId,
      this.isPlatformAdmin(actor),
    );

    const assignedFrom = dto.assignedFrom ? new Date(dto.assignedFrom) : new Date();
    const assignedTo = dto.assignedTo ? new Date(dto.assignedTo) : null;
    if (assignedTo && assignedFrom > assignedTo) {
      throw new BadRequestException('assignedFrom must be before or equal to assignedTo');
    }

    const assigned = await this.repo.assignInstructor({
      groupId,
      instructorId: dto.instructorId,
      instructorRole: dto.instructorRole,
      assignedFrom,
      assignedTo,
      status: 'ACTIVE',
      assignedBy: actor.userId,
    });
    await this.audit(
      actor.userId,
      dto.instructorId,
      'GROUP_INSTRUCTOR_ASSIGNED',
      'ACADEMIC_GROUP',
      groupId,
      assigned,
    );
    return assigned;
  }

  async removeInstructor(
    actor: AuthenticatedUser,
    groupId: string,
    instructorId: string,
  ) {
    const removed = await this.repo.removeInstructor(groupId, instructorId);
    if (!removed) throw new NotFoundException('Active instructor assignment not found');
    await this.audit(
      actor.userId,
      instructorId,
      'GROUP_INSTRUCTOR_REMOVED',
      'ACADEMIC_GROUP',
      groupId,
      {},
    );
    return { removed: true };
  }

  async mapSubject(actor: AuthenticatedUser, groupId: string, dto: MapGroupSubjectDto) {
    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    const mapped = await this.repo.mapSubject({
      groupId,
      subjectId: dto.subjectId,
      courseId: dto.courseId ?? null,
      instructorId: dto.instructorId ?? null,
      status: 'ACTIVE',
    });
    await this.audit(actor.userId, null, 'GROUP_SUBJECT_MAPPED', 'ACADEMIC_GROUP', groupId, mapped);
    return mapped;
  }

  async getMyGroups(user: AuthenticatedUser) {
    const [asStudent, asInstructor] = await Promise.all([
      this.repo.listGroupsForStudent(user.userId),
      this.repo.listGroupsForInstructor(user.userId),
    ]);
    return { asStudent, asInstructor };
  }

  private async assertCanViewGroup(
    user: AuthenticatedUser,
    groupId: string,
    actorInstitutionId?: string | null,
  ) {
    const group = await this.repo.findGroupById(groupId);
    if (!group) throw new NotFoundException('Academic group not found');
    if (this.isPlatformAdmin(user)) return group;

    if (
      (user.roles.includes('INSTITUTION_ADMIN') || user.roles.includes('ACADEMIC_MANAGER')) &&
      group.institutionId === actorInstitutionId
    ) {
      return group;
    }

    const isMember = await this.repo.findActiveMembership(groupId, user.userId);
    if (isMember) return group;

    const instructors = await this.repo.listInstructors(groupId);
    if (instructors.some((i) => i.instructorId === user.userId)) return group;

    throw new ForbiddenException('Access denied: not authorised to view this group');
  }

  async getGroupDetails(
    user: AuthenticatedUser,
    groupId: string,
    actorInstitutionId?: string | null,
  ) {
    const group = await this.assertCanViewGroup(user, groupId, actorInstitutionId);
    const [instructors, subjects, activeMembers] = await Promise.all([
      this.repo.listInstructors(groupId),
      this.repo.listSubjects(groupId),
      this.repo.countActiveMembers(groupId),
    ]);
    return { ...group, activeMembers, instructors, subjects };
  }

  async getGroupMembership(
    user: AuthenticatedUser,
    groupId: string,
    actorInstitutionId?: string | null,
  ) {
    await this.assertCanViewGroup(user, groupId, actorInstitutionId);
    return this.repo.listMembershipsByGroup(groupId);
  }

  async getGroupOverview(
    user: AuthenticatedUser,
    groupId: string,
    actorInstitutionId?: string | null,
  ) {
    return this.getGroupDetails(user, groupId, actorInstitutionId);
  }
}
