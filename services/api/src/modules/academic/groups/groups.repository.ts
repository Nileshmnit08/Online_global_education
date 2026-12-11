import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  AcademicGroupRecord,
  AcademicGroupStatus,
  GroupInstructorRecord,
  GroupMembershipRecord,
  GroupQueryFilter,
  GroupSubjectRecord,
  GroupTransferRecord,
  IGroupsRepository,
} from './groups.interfaces';

@Injectable()
export class GroupsRepository implements IGroupsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listGroups(filter: GroupQueryFilter) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const where: Prisma.AcademicGroupWhereInput = {
      ...(filter.groupType ? { groupType: filter.groupType } : {}),
      ...(filter.institutionId ? { institutionId: filter.institutionId } : {}),
      ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.search ? { groupName: { contains: filter.search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.academicGroup.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.academicGroup.count({ where }),
    ]);
    return { items: items as AcademicGroupRecord[], total };
  }

  async findGroupById(id: string) {
    return (await this.prisma.academicGroup.findUnique({
      where: { id },
    })) as AcademicGroupRecord | null;
  }

  async createGroup(
    input: Omit<AcademicGroupRecord, 'id'>,
    settings?: { allowSelfJoin?: boolean; requireApproval?: boolean; visibility?: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.academicGroup.create({ data: input });
      await tx.groupSetting.create({
        data: {
          groupId: group.id,
          allowSelfJoin: settings?.allowSelfJoin ?? false,
          requireApproval: settings?.requireApproval ?? true,
          visibility: settings?.visibility ?? 'INSTITUTION',
        },
      });
      return group as AcademicGroupRecord;
    });
  }

  async updateGroup(
    id: string,
    input: Partial<Omit<AcademicGroupRecord, 'id' | 'groupCode'>>,
  ) {
    return (await this.prisma.academicGroup.update({
      where: { id },
      data: input,
    })) as AcademicGroupRecord;
  }

  countActiveMembers(groupId: string) {
    return this.prisma.academicGroupMembership.count({
      where: { groupId, status: 'ACTIVE' },
    });
  }

  async findActiveMembership(groupId: string, studentId: string) {
    return (await this.prisma.academicGroupMembership.findFirst({
      where: { groupId, studentId, status: 'ACTIVE' },
    })) as GroupMembershipRecord | null;
  }

  async listMembershipsByGroup(groupId: string) {
    return (await this.prisma.academicGroupMembership.findMany({
      where: { groupId },
      orderBy: { joinedAt: 'desc' },
    })) as GroupMembershipRecord[];
  }

  async listGroupsForStudent(studentId: string) {
    const rows = await this.prisma.academicGroupMembership.findMany({
      where: { studentId, status: 'ACTIVE' },
      include: { group: true },
    });
    return rows.map((r) => r.group) as AcademicGroupRecord[];
  }

  async listGroupsForInstructor(instructorId: string) {
    const rows = await this.prisma.groupInstructor.findMany({
      where: { instructorId, status: 'ACTIVE' },
      include: { group: true },
    });
    return rows.map((r) => r.group) as AcademicGroupRecord[];
  }

  async allocateStudent(input: {
    groupId: string;
    studentId: string;
    enrolmentId: string | null;
    membershipRole: 'STUDENT' | 'LEADER';
  }): Promise<GroupMembershipRecord> {
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.academicGroup.findUniqueOrThrow({ where: { id: input.groupId } });
      const activeCount = await tx.academicGroupMembership.count({
        where: { groupId: input.groupId, status: 'ACTIVE' },
      });
      if (activeCount >= group.capacity) {
        throw new Error('GROUP_CAPACITY_EXCEEDED');
      }

      const membership = await tx.academicGroupMembership.create({
        data: {
          groupId: input.groupId,
          studentId: input.studentId,
          enrolmentId: input.enrolmentId,
          membershipRole: input.membershipRole,
          status: 'ACTIVE',
        },
      });

      if (activeCount + 1 >= group.capacity) {
        await tx.academicGroup.update({
          where: { id: input.groupId },
          data: { status: 'FULL' as AcademicGroupStatus },
        });
      }

      return membership as GroupMembershipRecord;
    });
  }

  async removeStudent(groupId: string, studentId: string) {
    const res = await this.prisma.academicGroupMembership.updateMany({
      where: { groupId, studentId, status: 'ACTIVE' },
      data: { status: 'REMOVED', leftAt: new Date() },
    });
    return res.count > 0;
  }

  async transferStudent(input: {
    fromGroupId: string;
    toGroupId: string;
    studentId: string;
    enrolmentId: string | null;
    reason: string | null;
    approvedBy: string;
  }): Promise<GroupTransferRecord> {
    return this.prisma.$transaction(async (tx) => {
      await tx.academicGroupMembership.updateMany({
        where: { groupId: input.fromGroupId, studentId: input.studentId, status: 'ACTIVE' },
        data: { status: 'TRANSFERRED', leftAt: new Date() },
      });

      const targetGroup = await tx.academicGroup.findUniqueOrThrow({
        where: { id: input.toGroupId },
      });
      const activeCount = await tx.academicGroupMembership.count({
        where: { groupId: input.toGroupId, status: 'ACTIVE' },
      });
      if (activeCount >= targetGroup.capacity) {
        throw new Error('GROUP_CAPACITY_EXCEEDED');
      }

      await tx.academicGroupMembership.create({
        data: {
          groupId: input.toGroupId,
          studentId: input.studentId,
          enrolmentId: input.enrolmentId,
          membershipRole: 'STUDENT',
          status: 'ACTIVE',
        },
      });

      return tx.groupTransfer.create({
        data: {
          studentId: input.studentId,
          fromGroupId: input.fromGroupId,
          toGroupId: input.toGroupId,
          reason: input.reason,
          approvedBy: input.approvedBy,
        },
      });
    });
  }

  async assignInstructor(input: Omit<GroupInstructorRecord, 'id'>) {
    return (await this.prisma.groupInstructor.create({
      data: input,
    })) as GroupInstructorRecord;
  }

  async removeInstructor(groupId: string, instructorId: string) {
    const res = await this.prisma.groupInstructor.updateMany({
      where: { groupId, instructorId, status: 'ACTIVE' },
      data: { status: 'INACTIVE' },
    });
    return res.count > 0;
  }

  async listInstructors(groupId: string) {
    return (await this.prisma.groupInstructor.findMany({
      where: { groupId, status: 'ACTIVE' },
    })) as GroupInstructorRecord[];
  }

  async mapSubject(input: Omit<GroupSubjectRecord, 'id'>) {
    return (await this.prisma.groupSubject.create({
      data: input,
    })) as GroupSubjectRecord;
  }

  async listSubjects(groupId: string) {
    return (await this.prisma.groupSubject.findMany({
      where: { groupId, status: 'ACTIVE' },
    })) as GroupSubjectRecord[];
  }
}
