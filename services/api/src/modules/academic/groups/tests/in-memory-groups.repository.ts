import { randomUUID } from 'crypto';
import {
  AcademicGroupRecord,
  AcademicGroupStatus,
  GroupInstructorRecord,
  GroupMembershipRecord,
  GroupQueryFilter,
  GroupSubjectRecord,
  GroupTransferRecord,
  IGroupsRepository,
} from '../groups.interfaces';

export class InMemoryGroupsRepository implements IGroupsRepository {
  public groups: AcademicGroupRecord[] = [];
  public memberships: GroupMembershipRecord[] = [];
  public instructors: GroupInstructorRecord[] = [];
  public subjects: GroupSubjectRecord[] = [];
  public transfers: GroupTransferRecord[] = [];

  async listGroups(filter: GroupQueryFilter) {
    const items = this.groups.filter(
      (g) =>
        (!filter.groupType || g.groupType === filter.groupType) &&
        (!filter.institutionId || g.institutionId === filter.institutionId) &&
        (!filter.academicYearId || g.academicYearId === filter.academicYearId) &&
        (!filter.status || g.status === filter.status) &&
        (!filter.search ||
          g.groupName.toLowerCase().includes(filter.search.toLowerCase())),
    );
    return { items, total: items.length };
  }

  async findGroupById(id: string) {
    return this.groups.find((g) => g.id === id) ?? null;
  }

  async createGroup(input: Omit<AcademicGroupRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.groups.push(rec);
    return rec;
  }

  async updateGroup(
    id: string,
    input: Partial<Omit<AcademicGroupRecord, 'id' | 'groupCode'>>,
  ) {
    const g = this.groups.find((x) => x.id === id)!;
    Object.assign(g, input);
    return g;
  }

  async countActiveMembers(groupId: string) {
    return this.memberships.filter((m) => m.groupId === groupId && m.status === 'ACTIVE').length;
  }

  async findActiveMembership(groupId: string, studentId: string) {
    return (
      this.memberships.find(
        (m) => m.groupId === groupId && m.studentId === studentId && m.status === 'ACTIVE',
      ) ?? null
    );
  }

  async listMembershipsByGroup(groupId: string) {
    return this.memberships.filter((m) => m.groupId === groupId);
  }

  async listGroupsForStudent(studentId: string) {
    const ids = new Set(
      this.memberships
        .filter((m) => m.studentId === studentId && m.status === 'ACTIVE')
        .map((m) => m.groupId),
    );
    return this.groups.filter((g) => ids.has(g.id));
  }

  async listGroupsForInstructor(instructorId: string) {
    const ids = new Set(
      this.instructors
        .filter((i) => i.instructorId === instructorId && i.status === 'ACTIVE')
        .map((i) => i.groupId),
    );
    return this.groups.filter((g) => ids.has(g.id));
  }

  async allocateStudent(input: {
    groupId: string;
    studentId: string;
    enrolmentId: string | null;
    membershipRole: 'STUDENT' | 'LEADER';
  }): Promise<GroupMembershipRecord> {
    const g = this.groups.find((x) => x.id === input.groupId)!;
    const count = await this.countActiveMembers(input.groupId);
    if (count >= g.capacity) throw new Error('GROUP_CAPACITY_EXCEEDED');

    const rec: GroupMembershipRecord = {
      id: randomUUID(),
      groupId: input.groupId,
      studentId: input.studentId,
      enrolmentId: input.enrolmentId,
      membershipRole: input.membershipRole,
      joinedAt: new Date(),
      leftAt: null,
      status: 'ACTIVE',
    };
    this.memberships.push(rec);
    if (count + 1 >= g.capacity) {
      g.status = 'FULL' as AcademicGroupStatus;
    }
    return rec;
  }

  async removeStudent(groupId: string, studentId: string) {
    const m = this.memberships.find(
      (x) => x.groupId === groupId && x.studentId === studentId && x.status === 'ACTIVE',
    );
    if (!m) return false;
    m.status = 'REMOVED';
    m.leftAt = new Date();
    return true;
  }

  async transferStudent(input: {
    fromGroupId: string;
    toGroupId: string;
    studentId: string;
    enrolmentId: string | null;
    reason: string | null;
    approvedBy: string;
  }): Promise<GroupTransferRecord> {
    const prev = this.memberships.find(
      (x) =>
        x.groupId === input.fromGroupId &&
        x.studentId === input.studentId &&
        x.status === 'ACTIVE',
    );
    if (prev) {
      prev.status = 'TRANSFERRED';
      prev.leftAt = new Date();
    }

    await this.allocateStudent({
      groupId: input.toGroupId,
      studentId: input.studentId,
      enrolmentId: input.enrolmentId,
      membershipRole: 'STUDENT',
    });

    const transfer: GroupTransferRecord = {
      id: randomUUID(),
      studentId: input.studentId,
      fromGroupId: input.fromGroupId,
      toGroupId: input.toGroupId,
      transferDate: new Date(),
      reason: input.reason,
      approvedBy: input.approvedBy,
    };
    this.transfers.push(transfer);
    return transfer;
  }

  async assignInstructor(input: Omit<GroupInstructorRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.instructors.push(rec);
    return rec;
  }

  async removeInstructor(groupId: string, instructorId: string) {
    const i = this.instructors.find(
      (x) => x.groupId === groupId && x.instructorId === instructorId && x.status === 'ACTIVE',
    );
    if (!i) return false;
    i.status = 'INACTIVE';
    return true;
  }

  async listInstructors(groupId: string) {
    return this.instructors.filter((i) => i.groupId === groupId && i.status === 'ACTIVE');
  }

  async mapSubject(input: Omit<GroupSubjectRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.subjects.push(rec);
    return rec;
  }

  async listSubjects(groupId: string) {
    return this.subjects.filter((s) => s.groupId === groupId && s.status === 'ACTIVE');
  }
}
